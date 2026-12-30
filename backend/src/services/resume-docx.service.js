/**
 * Tailored resume that keeps YOUR file's design.
 *
 * Works on the Word (.docx) resume you uploaded and changes only the ORDER of things inside it:
 * - bullets inside each job / project: the ones this job asks about come first;
 * - projects: the most relevant one first (only when every project block has the same layout);
 * - items inside a "Label: a | b | c" skills line: the ones this job asks about come first.
 * Nothing is reworded or removed. The only thing ever added is a skill the user said they have (`addSkills`), at the
 * end of a skills line that is already there. Fonts, sizes, colours, spacing, headings, section order, job order,
 * dates and links stay exactly as they are: each paragraph keeps its own formatting slot and only its text
 * moves. A final check compares the text of the new file with the original and refuses to produce a file
 * if anything other than the order changed.
 */
import JSZip from 'jszip';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { skillTools } from './free-ai.service.js';
import { httpError } from '../utils/errors.js';
import { env } from '../config/env.js';

const { canon, skillsIn, headingOf, pretty } = skillTools;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const isDocx = (resume) => Boolean(resume?.fileName?.toLowerCase().endsWith('.docx') || resume?.mimeType === DOCX_MIME);

// ---------------------------------------------------------------- document.xml → top-level blocks

/** Splits <w:body> into its top-level elements (paragraphs, tables, section properties), keeping every byte. */
function topLevelBlocks(body) {
  const blocks = [];
  const tag = /<(\/?)w:(p|tbl|sdt)\b[^>]*?(\/?)>/g;
  let depth = 0;
  let start = 0;
  let last = 0;
  let m;
  while ((m = tag.exec(body))) {
    const [, closing, , selfClosing] = m;
    if (!closing && depth === 0) {
      if (m.index > last) blocks.push({ kind: 'other', xml: body.slice(last, m.index) });
      start = m.index;
    }
    if (selfClosing) {
      if (depth === 0) {
        blocks.push({ kind: m[2], xml: body.slice(start, tag.lastIndex) });
        last = tag.lastIndex;
      }
      continue;
    }
    depth += closing ? -1 : 1;
    if (depth === 0) {
      blocks.push({ kind: m[2], xml: body.slice(start, tag.lastIndex) });
      last = tag.lastIndex;
    }
  }
  if (last < body.length) blocks.push({ kind: 'other', xml: body.slice(last) });
  return blocks;
}

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const encode = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textOf = (xml) => decode([...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(''));

/** A paragraph as three parts: opening tag + properties (the formatting "slot"), its content, and the closing tag. */
function splitParagraph(xml) {
  if (/\/>$/.test(xml) && !xml.includes('</w:p>')) return { head: xml, content: '', tail: '' };
  const open = xml.match(/^<w:p\b[^>]*>/)[0];
  let rest = xml.slice(open.length, -'</w:p>'.length);
  let props = '';
  const pPr = rest.match(/^\s*<w:pPr\b[\s\S]*?<\/w:pPr>/) ?? rest.match(/^\s*<w:pPr\b[^>]*\/>/);
  if (pPr) {
    props = pPr[0];
    rest = rest.slice(props.length);
  }
  return { head: open + props, content: rest, tail: '</w:p>' };
}

const pPrOf = (xml) => splitParagraph(xml).head.replace(/^<w:p\b[^>]*>/, '').replace(/\s+w:rsid\w*="[^"]*"/g, '');
const firstRunPr = (xml) => (xml.match(/<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/) ?? [])[1] ?? '';
const looksBullet = (xml, text) => /<w:numPr>/.test(xml) || /^[•●▪◦‣∙*·–—-]\s/.test(text);

function describe(blocks) {
  return blocks.map((b) => {
    if (b.kind !== 'p') return { ...b };
    const text = textOf(b.xml);
    return { ...b, text, bullet: looksBullet(b.xml, text), empty: !text.trim() };
  });
}

/** Headings: lines the resume parser knows, plus any line formatted exactly like one of those (e.g. "Soft Skills"). */
function markHeadings(paras) {
  const signature = (p) => `${pPrOf(p.xml)}|${firstRunPr(p.xml)}`;
  const known = new Set();
  for (const p of paras) if (p.kind === 'p' && !p.bullet && !p.empty && headingOf(p.text)) known.add(signature(p));
  // A look only marks headings when it IS distinctive: if a long body line has it too, the file styles
  // everything alike and only the names the parser knows count as headings.
  for (const p of paras) if (p.kind === 'p' && !p.empty && p.text.trim().length > 60) known.delete(signature(p));
  for (const p of paras) {
    if (p.kind !== 'p' || p.bullet || p.empty) continue;
    p.section = headingOf(p.text) ?? (known.has(signature(p)) && p.text.trim().length <= 40 ? 'other' : null);
  }
  let current = 'header';
  for (const p of paras) {
    if (p.section) current = p.section;
    else p.in = current;
  }
}

// ---------------------------------------------------------------- relevance

function jobKeywords(job, analysis) {
  const weights = new Map();
  const add = (skills, w) => {
    for (const s of skills ?? []) {
      const k = canon(s);
      if (k) weights.set(k, Math.max(weights.get(k) ?? 0, w));
    }
  };
  add(skillsIn(job.description), 1);
  add([...(analysis?.preferredSkills ?? []), ...(job.preferredSkills ?? [])], 1);
  add([...(analysis?.requiredSkills ?? []), ...(job.requiredSkills ?? [])], 2);
  return weights;
}

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Job keywords this text mentions. Besides the usual matcher, the display name is looked for as written
 * ("Go" in "Go-based CLI"): very short names are skipped by the matcher because they collide with words,
 * so here they only count with their exact capitalisation.
 */
function mentions(text, keywords) {
  const found = new Set(skillsIn(text, [...keywords.keys()]));
  for (const k of keywords.keys()) {
    if (found.has(k)) continue;
    const name = pretty(k);
    if (name && new RegExp(`(^|[^A-Za-z0-9])${escapeRx(name)}($|[^A-Za-z0-9+#])`).test(text)) found.add(k);
  }
  return [...found];
}

const scoreText = (text, keywords) => mentions(text, keywords).reduce((sum, k) => sum + (keywords.get(k) ?? 0), 0);

/** Stable sort: higher score first, original order otherwise (so nothing moves without a reason). */
const byScore = (items, score) => items.map((item, i) => ({ item, i, s: score(item) })).sort((a, b) => b.s - a.s || a.i - b.i);

// ---------------------------------------------------------------- the three kinds of reordering

/** Within one run of bullets: move only the CONTENT, each slot keeps its paragraph formatting. */
const ACTION = /^(?:[A-Z][a-z]+ed|Built|Led|Wrote|Ran|Made|Drove|Set|Owned|Took|Won|Grew|Cut|Kept|Shipped|Mentored|Developing|Building|Leading|Working)\b/;

function reorderBulletRun(run, keywords, changes, where) {
  // A first bullet that describes the job/project ("Asset management platform offering…") stays first.
  if (run.length && !ACTION.test(run[0].text.trim().replace(/^[•●▪◦‣∙*·–—-]\s*/, ''))) run = run.slice(1);
  if (run.length < 2) return;
  const ranked = byScore(run, (p) => scoreText(p.text, keywords));
  if (ranked.every((r, i) => r.i === i)) return;
  const parts = run.map((p) => splitParagraph(p.xml));
  ranked.forEach((r, slot) => {
    run[slot].newXml = parts[slot].head + parts[r.i].content + parts[slot].tail;
  });
  const moved = ranked[0];
  if (moved.i !== 0) changes.push(`${where}: moved up "${shorten(moved.item.text)}"`);
  else changes.push(`${where}: bullets re-ordered by relevance`);
}

const shorten = (t) => (t.length > 70 ? `${t.slice(0, 67).trim()}…` : t);

/**
 * "Languages & Frameworks: NodeJS | NestJS | …". Only reordered when the items sit in runs with one
 * formatting (so the line looks identical apart from the order) and use a single separator.
 */
function reorderSkillLine(p, keywords, changes) {
  const m = p.text.match(/^([^:：]{2,40}[:：])(\s*)(.+?)(\s*)$/);
  if (!m || /<w:hyperlink\b/.test(p.xml)) return;
  const sep = [' | ', '|', ', ', ',', ' • ', ' · ', ' / '].find((s) => m[3].includes(s.trim()) && m[3].split(s).length > 2);
  if (!sep) return;
  const items = m[3].split(sep);
  if (items.some((s) => !s.trim() || s !== s.trim())) return; // uneven spacing around separators: leave it
  const ranked = byScore(items, (s) => (keywords.get(canon(s.trim())) ?? scoreText(s, keywords)));
  if (ranked.every((r, i) => r.i === i)) return;

  // Character by character: every item keeps its own formatting and moves with it; every separator
  // ("|", spaces) keeps its place and its formatting. So the line looks the same, only the order differs.
  const { head, content, tail } = splitParagraph(p.xml);
  const runs = [...content.matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)].map((r) => r[0]);
  if (runs.join('') !== content) return; // anything besides runs (bookmarks, fields, links…): leave the line alone
  const RUN = /^<w:r\b[^>]*>(<w:rPr>[\s\S]*?<\/w:rPr>)?((?:<w:t(?:\s[^>]*)?>[^<]*<\/w:t>)*)<\/w:r>$/;
  const chars = [];
  for (const run of runs) {
    const r = run.match(RUN);
    if (!r) return; // tabs, breaks, pictures…: leave the line alone
    for (const ch of textOf(r[2])) chars.push({ ch, rPr: r[1] ?? '' });
  }
  if (chars.map((c) => c.ch).join('') !== p.text) return;

  const from = m[1].length + m[2].length;
  const pieces = []; // [item, sep, item, sep, …, item] as character slices
  let at = from;
  items.forEach((item, i) => {
    pieces.push(chars.slice(at, at + item.length));
    at += item.length;
    if (i < items.length - 1) {
      pieces.push(chars.slice(at, at + sep.length));
      at += sep.length;
    }
  });
  const reordered = [...chars.slice(0, from)];
  ranked.forEach((r, k) => {
    reordered.push(...pieces[r.i * 2]);
    if (k < ranked.length - 1) reordered.push(...pieces[k * 2 + 1]);
  });
  reordered.push(...chars.slice(at));

  const newRuns = [];
  for (const c of reordered) {
    if (newRuns.at(-1)?.rPr === c.rPr) newRuns.at(-1).text += c.ch;
    else newRuns.push({ rPr: c.rPr, text: c.ch });
  }
  p.newXml = head + newRuns.map((r) => `<w:r>${r.rPr}<w:t xml:space="preserve">${encode(r.text)}</w:t></w:r>`).join('') + tail;
  const label = m[1].replace(/[:：]$/, '').trim();
  const top = ranked.filter((r) => r.s > 0).map((r) => r.item.trim()).slice(0, 4);
  changes.push(`Skills (${label}): ${top.join(', ')} moved to the front`);
}

const SEPARATORS = [' | ', '|', ', ', ',', ' • ', ' · ', ' / '];
const separatorOf = (text) => SEPARATORS.find((s) => text.split(s).length > 2);

// Which skills line a skill belongs on, by the line's own label. Anything else goes on the first line.
const LINES = [
  [/database|storage/i, ['mongodb', 'mongoose', 'postgresql', 'mysql', 'sql', 'nosql', 'redis', 'dynamodb', 'elasticsearch', 'opensearch']],
  [/test/i, ['jest', 'vitest', 'cypress', 'playwright', 'selenium']],
  [/devops|tools|cloud/i, ['docker', 'kubernetes', 'terraform', 'ci/cd', 'jenkins', 'github actions', 'linux', 'git', 'github', 'gitlab', 'npm', 'webpack', 'vite', 'figma']],
  [/cloud|aws/i, ['aws', 'gcp', 'azure', 'lambda', 'ec2', 's3', 'serverless']],
  [/api|architecture/i, ['rest api', 'graphql', 'grpc', 'microservices', 'websockets', 'kafka', 'rabbitmq', 'oauth', 'jwt']],
  [/language|framework|programming/i, null],
];

/** Writes each skill at the end of the best skills line, in that line's own look. */
function addToSkillLines(paras, skills, changes) {
  const added = [];
  const lines = paras.filter((p) => p.kind === 'p' && p.in === 'skills' && !p.empty && separatorOf(p.text) && !/<w:hyperlink\b/.test(p.xml));
  if (!lines.length) throw httpError(422, `Your resume has no line with a list of skills, so ${skills.map(pretty).join(', ')} could not be added. Add it in Word, then upload the file here.`, 'NO_SKILLS_LINE');
  for (const skill of skills) {
    const labelOf = (p) => p.text.match(/^([^:：]{2,40})[:：]/)?.[1] ?? '';
    const fits = LINES.filter(([, names]) => !names || names.includes(skill)).flatMap(([label]) => lines.filter((p) => label.test(labelOf(p))));
    const p = fits[0] ?? lines[0];
    const last = [...p.xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].filter((m) => m[1].trim()).at(-1);
    const newText = `${last[1].trimEnd()}${separatorOf(p.text)}${encode(pretty(skill))}`;
    const before = p.text.trimEnd();
    p.xml = `${p.xml.slice(0, last.index)}<w:t xml:space="preserve">${newText}</w:t>${p.xml.slice(last.index + last[0].length)}`;
    p.text = textOf(p.xml);
    if (p.text.trimEnd() !== `${before}${separatorOf(before)}${pretty(skill)}`) throw httpError(500, 'The skill could not be added safely, so nothing was changed. Add it in Word, then upload the file here.', 'TAILOR_CHECK_FAILED');
    changes.push(`Added ${pretty(skill)} to your skills, because you said you have it`);
    added.push({ skill: pretty(skill), line: labelOf(p).trim() });
  }
  return added;
}

/** Project blocks (title line + its bullets). Moved as whole blocks only when all blocks share one layout. */
function reorderProjectBlocks(paras, start, end, keywords, changes) {
  const blocks = [];
  for (let i = start; i < end; i++) {
    const p = paras[i];
    if (p.kind !== 'p') return; // a table inside the section: leave the order alone
    if (!p.bullet && !p.empty) blocks.push([p]);
    else if (blocks.length) blocks.at(-1).push(p);
    else return; // bullets before the first title: unusual layout, leave it
  }
  if (blocks.length < 2) return;
  const shape = (b) => {
    const bullets = b.filter((p) => p.bullet);
    const after = b.slice(b.findLastIndex((p) => !p.empty) + 1);
    return [pPrOf(b[0].xml), b.filter((p) => !p.bullet && !p.empty).length, bullets[0] && pPrOf(bullets[0].xml), bullets.at(-1) && pPrOf(bullets.at(-1).xml), after.map((p) => pPrOf(p.xml)).join()].join('§');
  };
  if (new Set(blocks.map(shape)).size !== 1) return;
  const ranked = byScore(blocks, (b) => scoreText(b.map((p) => p.text).join('\n'), keywords));
  if (ranked.every((r, i) => r.i === i)) return;
  const newOrder = ranked.flatMap((r) => r.item);
  // Write the blocks back in the new order, slot by slot (bullet edits inside them are kept).
  const xmls = newOrder.map((p) => p.newXml ?? p.xml);
  for (let k = 0; k < xmls.length; k++) paras[start + k].newXml = xmls[k];
  changes.push(`Projects: "${shorten(ranked[0].item[0].text)}" moved to the top`);
}

const DATES = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*'?\d{2,4}\b|\b\d{1,2}\/\d{2,4}\b|\b(?:19|20)\d{2}\b|\b(?:present|current|now)\b/gi;
const ROLE = /\b(developer|engineer|intern|manager|lead|analyst|architect|consultant|designer|programmer|trainee|associate|specialist|founder|freelancer|sde)\b/i;

/** The company / project a title line names: "Senior Engineer | Flipkart" → Flipkart, "Infosys, Pune" → Infosys. */
function ownerName(line) {
  // Dates split the line like a separator: "Engineer 08/2024 – Present Acme | Pune" → Engineer | Acme | Pune.
  const t = line.replace(DATES, ' | ').trim();
  if (!/[A-Za-z]{2}/.test(t.replace(/\b(to|till)\b/gi, ''))) return null; // a dates-only line
  const parts = t.split(/\s*[|•·–—@]\s*|\s+-\s+|\s{2,}|\t|\s+at\s+/).map((x) => x.trim()).filter((x) => /[A-Za-z]{2}/.test(x) && !/^(to|till)$/i.test(x));
  const pick = parts.find((x) => !ROLE.test(x)) ?? parts[0];
  return pick?.split(/,\s*/)[0].slice(0, 60) || null;
}

// ---------------------------------------------------------------- main entry

/**
 * `iHave`: skills the user says they have; the ones this job requires and the resume doesn't show are added.
 * `reorder: false` leaves the order alone (for a file the user edited themselves).
 * @returns {{ buffer: Buffer, changes: string[], added: { skill: string, line: string }[], matched: string[], missing: string[] }}
 */
export async function tailorDocx(fileBuffer, { job, analysis, iHave = [], reorder = true }) {
  let zip;
  try {
    zip = await JSZip.loadAsync(fileBuffer);
  } catch {
    throw httpError(422, 'Could not open your resume as a Word file. Upload it again as .docx.');
  }
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw httpError(422, 'This .docx has no document body.');
  const xml = await docFile.async('string');
  const bodyMatch = xml.match(/(<w:body>)([\s\S]*)(<\/w:body>)/);
  if (!bodyMatch) throw httpError(422, 'This .docx has no document body.');

  const paras = describe(topLevelBlocks(bodyMatch[2]));
  markHeadings(paras);
  const keywords = jobKeywords(job, analysis);
  const changes = [];

  const own = new Set(iHave.map(pretty));
  const toAdd = missingFrom(paras.map((p) => p.text ?? textOf(p.xml)).join('\n'), keywords).filter((k) => own.has(pretty(k)));
  const added = toAdd.length ? addToSkillLines(paras, toAdd, changes) : [];

  // Section ranges.
  const ranges = [];
  paras.forEach((p, i) => {
    if (p.section) ranges.push({ section: p.section, title: p.text.trim(), start: i + 1 });
    if (ranges.length > 1 && ranges.at(-2).end === undefined) ranges.at(-2).end = i;
  });
  if (ranges.length) ranges.at(-1).end = paras.length;
  for (const r of ranges) r.end ??= paras.length;

  for (const r of reorder ? ranges : []) {
    if (r.section === 'experience' || r.section === 'projects') {
      let owner = r.section === 'projects' ? 'Projects' : 'Experience';
      let run = [];
      const flush = () => {
        reorderBulletRun(run, keywords, changes, owner);
        run = [];
      };
      for (let i = r.start; i < r.end; i++) {
        const p = paras[i];
        if (p.kind === 'p' && p.bullet) {
          run.push(p);
          continue;
        }
        flush();
        if (p.kind === 'p' && !p.empty) owner = ownerName(p.text) ?? owner;
      }
      flush();
      if (r.section === 'projects') reorderProjectBlocks(paras, r.start, r.end, keywords, changes);
    }
    if (r.section === 'skills') {
      for (let i = r.start; i < r.end; i++) if (paras[i].kind === 'p' && !paras[i].empty) reorderSkillLine(paras[i], keywords, changes);
    }
  }

  const newBody = paras.map((p) => p.newXml ?? p.xml).join('');
  const newXml = xml.replace(bodyMatch[0], () => bodyMatch[1] + newBody + bodyMatch[3]);
  verifySameContent(paras, describe(topLevelBlocks(newBody)));

  zip.file('word/document.xml', newXml, { createFolders: false }); // no extra 'word/' entry
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: DOCX_MIME });

  const resumeText = paras.map((p) => p.text ?? textOf(p.xml)).join('\n');
  return { buffer, changes, added, ...skillGaps(resumeText, keywords) };
}

/** Required skills the text doesn't show. */
function missingFrom(text, keywords) {
  const have = new Set(mentions(text, keywords));
  return [...keywords].filter(([k, w]) => w >= 2 && !have.has(k)).map(([k]) => k);
}

/** True when this job requires `name` (as shown on the screen). */
export const isRequired = (name, { job, analysis }) => [...jobKeywords(job, analysis)].some(([k, w]) => w >= 2 && pretty(k) === name);

/** What this job asks for that the resume text shows, and the required skills it doesn't. */
function skillGaps(resumeText, keywords) {
  const have = new Set(mentions(resumeText, keywords));
  return {
    matched: [...keywords.keys()].filter((k) => have.has(k)).map(pretty),
    missing: missingFrom(resumeText, keywords).map(pretty),
  };
}

/** The same check for a resume the user edited themselves (any text, e.g. from an uploaded PDF). */
export const gapsForText = (resumeText, { job, analysis }) => skillGaps(resumeText, jobKeywords(job, analysis));

/** Same paragraphs, same words (added skills are checked where they are added): only the order may differ. */
function verifySameContent(before, after) {
  const words = (list) =>
    list
      .map((p) => (p.text ?? textOf(p.xml)).split(/[\s|,•·/]+/).filter(Boolean).sort().join(' '))
      .sort();
  const kinds = (list) => list.map((p) => p.kind).join();
  const a = words(before);
  const b = words(after);
  if (kinds(before) !== kinds(after) || a.length !== b.length || a.some((x, i) => x !== b[i])) {
    throw httpError(500, 'The tailored file did not match your resume word for word, so it was not created. Your original file is unchanged.', 'TAILOR_CHECK_FAILED');
  }
}

// ---------------------------------------------------------------- optional PDF (free, only if LibreOffice is installed)

const SOFFICE = ['/Applications/LibreOffice.app/Contents/MacOS/soffice', '/opt/homebrew/bin/soffice', '/usr/local/bin/soffice', '/usr/bin/soffice', '/usr/bin/libreoffice'];
// Never in the demo: it would let visitors start programs on the server.
export const pdfConverter = () => (env.demo ? undefined : SOFFICE.find((p) => existsSync(p))) ?? null;

/** The .docx turned into a PDF by LibreOffice (same layout). Temporary files are always removed. */
export async function docxToPdf(buffer) {
  const soffice = pdfConverter();
  if (!soffice) return null;
  const dir = await mkdtemp(path.join(tmpdir(), 'resume-'));
  try {
    const input = path.join(dir, 'resume.docx');
    await writeFile(input, buffer);
    await promisify(execFile)(soffice, ['--headless', `-env:UserInstallation=file://${dir}/profile`, '--convert-to', 'pdf', '--outdir', dir, input], { timeout: 60000 });
    return await readFile(path.join(dir, 'resume.pdf'));
  } catch {
    return null; // the .docx is still there; the PDF is a convenience
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
