import { extractSkills, extractExperience, detectWorkMode, titleRelevance, offTrackTitle, titleYears } from '../utils/jobText.js';
import { normalizeText } from '../utils/url.js';

/*
 * Free mode: the same six jobs as claude.service.js, done with plain rules. No API, no network, no cost.
 * Every function returns exactly the shape its Claude twin returns, so the rest of the app is unchanged.
 * Rules only ever COPY facts from the resume, the profile and the job text: nothing is invented.
 */

export const MODEL = 'free-rules-v1';

const clean = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
const cleanList = (items, max = 40) => [...new Set((items ?? []).map(clean).filter(Boolean))].slice(0, max);
const BULLET_RX = /^[•●▪◦‣∙*·–—-]\s*/;
const isBullet = (l) => BULLET_RX.test(l);
const unbullet = (l) => clean(l.replace(BULLET_RX, ''));
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// ================================================================ skills: one name per skill

const ALIASES = {
  node: 'node.js', nodejs: 'node.js', 'node js': 'node.js', postgres: 'postgresql', reactjs: 'react', 'react.js': 'react',
  vuejs: 'vue', 'vue.js': 'vue', nextjs: 'next.js', js: 'javascript', ts: 'typescript', go: 'golang', k8s: 'kubernetes',
  mongo: 'mongodb', expressjs: 'express', 'express.js': 'express', restful: 'rest api', 'rest apis': 'rest api', rest: 'rest api',
  'amazon web services': 'aws', 'google cloud': 'gcp', 'nest.js': 'nestjs', 'angularjs': 'angular', 'tailwindcss': 'tailwind',
  'tailwind css': 'tailwind', html5: 'html', css3: 'css', 'ci cd': 'ci/cd', 'spring-boot': 'spring boot', 'c sharp': 'c#',
  'aws lambda': 'lambda', llms: 'llm',
};
const canon = (s) => {
  const k = String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  return ALIASES[k] ?? k;
};

const DISPLAY = {
  javascript: 'JavaScript', typescript: 'TypeScript', 'node.js': 'Node.js', react: 'React', 'react native': 'React Native',
  'next.js': 'Next.js', vue: 'Vue', angular: 'Angular', svelte: 'Svelte', redux: 'Redux', express: 'Express', nestjs: 'NestJS',
  mongodb: 'MongoDB', mongoose: 'Mongoose', postgresql: 'PostgreSQL', mysql: 'MySQL', sql: 'SQL', redis: 'Redis', graphql: 'GraphQL',
  'rest api': 'REST API', grpc: 'gRPC', html: 'HTML', css: 'CSS', tailwind: 'Tailwind CSS', sass: 'Sass', aws: 'AWS', gcp: 'GCP',
  azure: 'Azure', docker: 'Docker', kubernetes: 'Kubernetes', terraform: 'Terraform', 'ci/cd': 'CI/CD', git: 'Git',
  'github actions': 'GitHub Actions', linux: 'Linux', jest: 'Jest', vitest: 'Vitest', cypress: 'Cypress', playwright: 'Playwright',
  python: 'Python', java: 'Java', kotlin: 'Kotlin', swift: 'Swift', golang: 'Go', rust: 'Rust', 'c++': 'C++', 'c#': 'C#', '.net': '.NET',
  php: 'PHP', ruby: 'Ruby', scala: 'Scala', django: 'Django', flask: 'Flask', fastapi: 'FastAPI', spring: 'Spring',
  'spring boot': 'Spring Boot', rails: 'Rails', laravel: 'Laravel', dynamodb: 'DynamoDB', elasticsearch: 'Elasticsearch',
  opensearch: 'OpenSearch', kafka: 'Kafka', rabbitmq: 'RabbitMQ', lambda: 'AWS Lambda', 'socket.io': 'Socket.IO',
  websockets: 'WebSockets', 'machine learning': 'Machine Learning', pytorch: 'PyTorch', tensorflow: 'TensorFlow', llm: 'LLMs',
  figma: 'Figma', agile: 'Agile', scrum: 'Scrum', microservices: 'Microservices', serverless: 'Serverless', webpack: 'Webpack',
  vite: 'Vite', jenkins: 'Jenkins', selenium: 'Selenium', github: 'GitHub', gitlab: 'GitLab', npm: 'npm', jwt: 'JWT',
  rbac: 'RBAC', ec2: 'EC2', s3: 'S3', appsync: 'AppSync', 'aws cdk': 'AWS CDK', 'api gateway': 'API Gateway',
  'dynamodb streams': 'DynamoDB Streams', oauth: 'OAuth', nosql: 'NoSQL',
};
const pretty = (skill) => DISPLAY[canon(skill)] ?? clean(skill).replace(/\b[a-z]/g, (c) => c.toUpperCase());

const FRAMEWORKS = new Set([
  'react', 'react native', 'next.js', 'vue', 'angular', 'svelte', 'redux', 'express', 'nestjs', 'django', 'flask', 'fastapi', 'spring',
  'spring boot', 'rails', 'laravel', 'tailwind', 'jest', 'vitest', 'cypress', 'playwright', 'selenium', 'pytorch', 'tensorflow',
  'mongoose', 'socket.io',
]);

// Other spellings ("NodeJS", "REST APIs", "k8s") count too, except ones that are also ordinary words.
const SPELLINGS = Object.keys(ALIASES).filter((k) => !['node', 'js', 'ts', 'go', 'rest'].includes(k));

/** Skills named in `text`: the common-technology list plus any `extra` names (e.g. the candidate's own skills). */
function skillsIn(text, extra = []) {
  // Very short names ("R", "Go", "UI") would match ordinary words, so only longer ones (or C#, C++) are searched.
  const terms = extra.map(canon).filter((k) => k.length >= 3 || /[^a-z]/.test(k));
  const found = extractSkills(String(text ?? ''), [...terms, ...SPELLINGS]);
  if (/\bREST\b/.test(text ?? '')) found.push('rest'); // in capitals it is the technology, not the word
  return [...new Set(found.map(canon))];
}

/** Every skill the candidate shows, as canonical names (their lists, projects, and roles). */
function candidateSkills(profile) {
  const own = [...(profile.technicalSkills ?? []), ...(profile.frameworks ?? []), ...(profile.projects ?? []).flatMap((p) => p.technologies ?? [])];
  const prose = [
    ...(profile.keyResponsibilities ?? []),
    ...(profile.companies ?? []).map((c) => c.summary),
    ...(profile.projects ?? []).map((p) => p.description),
  ].join('\n');
  return new Set([...own.map(canon), ...skillsIn(prose)]);
}

// ================================================================ 1. resume → profile

const ROLE_RX = /\b(developer|engineer|programmer|architect|manager|lead|analyst|designer|consultant|intern|specialist|administrator|scientist|tester|qa|devops|sde|head|director|officer|associate|executive|trainee|founder|freelancer)\b/i;

const HEADINGS = [
  ['summary', /^(professional\s+|career\s+)?(summary|profile|objective|about( me)?|overview)$/i],
  ['experience', /^(work\s+|professional\s+|relevant\s+|industry\s+)?(experience|employment( history)?|work history|career history)$/i],
  ['projects', /^(personal\s+|academic\s+|key\s+|selected\s+|notable\s+)?projects?$/i],
  ['education', /^(education(al)?( background| qualifications?)?|academics?|academic (background|qualifications?)|qualifications)$/i],
  ['skills', /^(technical\s+|key\s+|core\s+|professional\s+)?(skills|competencies|technologies|tech(nical)? stack|skills (&|and) tools|tools (&|and) technologies|skill set)$/i],
  ['other', /^(certifications?|courses|achievements|awards|languages|interests|hobbies|references|declaration|personal (details|information)|links|online profiles)$/i],
];

function headingOf(line) {
  const t = line.replace(/^[#*•\s]+/, '').replace(/[\s:–—|-]+$/, '').trim();
  if (!t || t.length > 40) return null;
  return HEADINGS.find(([, rx]) => rx.test(t))?.[0] ?? null;
}

/** Splits resume text into its sections. "Skills: React, Node" style lines also count as their section. */
function splitSections(text) {
  const sections = { header: [] };
  let current = 'header';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = headingOf(line);
    if (heading) {
      current = heading;
      sections[current] ??= [];
      continue;
    }
    const inline = line.match(/^([A-Za-z][A-Za-z &/]{1,35}?)\s*[:：]\s*(.+)$/);
    const inlineHeading = inline && headingOf(inline[1]);
    if (inlineHeading) {
      (sections[inlineHeading] ??= []).push(inline[2]);
      continue;
    }
    (sections[current] ??= []).push(line);
  }
  return sections;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const POINT = `(?:${MONTH}\\s*'?\\s*,?\\s*\\d{4}|\\d{1,2}\\s*[/.-]\\s*\\d{4}|\\d{4})`;
const END = `(?:${POINT}|present|current|now|till date|to date|ongoing|today)`;
const RANGE_RX = new RegExp(`(${POINT})\\s*(?:-|–|—|to|until|till)\\s*(${END})`, 'i');

/** "Mar 2021", "03/2021", "2021", "Present" → months since year 0 (start of that month). */
function monthIndex(point) {
  const p = point.toLowerCase();
  if (/present|current|now|date|ongoing|today/.test(p)) {
    const d = new Date();
    return d.getFullYear() * 12 + d.getMonth();
  }
  const year = Number(p.match(/\d{4}/)?.[0]);
  const name = MONTHS.findIndex((m) => p.includes(m));
  const numeric = p.match(/^(\d{1,2})\s*[/.-]/);
  const month = name >= 0 ? name : numeric ? Math.min(11, Number(numeric[1]) - 1) : 0;
  return year * 12 + month;
}

/** Total months covered by the ranges, counting overlapping roles once. */
function mergedMonths(ranges) {
  const sorted = ranges.filter(([a, b]) => b >= a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let [start, end] = [null, null];
  for (const [a, b] of sorted) {
    if (start === null || a > end) {
      if (start !== null) total += end - start;
      [start, end] = [a, b];
    } else end = Math.max(end, b);
  }
  if (start !== null) total += end - start;
  return total;
}

const SEPARATORS = /\s*(?:\||•|·|–|—|,|@|\bat\b|\s-\s)\s*/i;

/** Work history: each date range starts a role; the short lines just above (or on) it name the title and company. */
function parseExperience(lines) {
  const dated = lines.map((l, i) => (RANGE_RX.test(l) ? i : -1)).filter((i) => i >= 0);
  // Each role starts at up to two short, non-bullet lines just above its dates (title / company).
  const starts = dated.map((at, n) => {
    const previousEnd = n ? dated[n - 1] : -1;
    let first = at;
    for (let i = at - 1; i > previousEnd && at - i <= 2; i--) {
      // A wrapped sentence from the role above ("…bug fixes.", "and more") is not a title or company.
      if (isBullet(lines[i]) || lines[i].length > 90 || /[.!?;]$/.test(lines[i]) || /^[a-z]/.test(lines[i])) break;
      first = i;
    }
    return first;
  });
  return dated.map((at, n) => {
    const range = lines[at].match(RANGE_RX);
    // "Software Engineer 08/2024 – Present Acme | Pune, India": title, dates, then company | place.
    const before = clean(lines[at].slice(0, range.index).replace(/[\s(|,–—-]+$/, ''));
    const after = clean(lines[at].slice(range.index + range[0].length).replace(/^[\s)|,–—-]+/, ''));
    if (before && after && ROLE_RX.test(before) && !isBullet(lines[at])) {
      const [company, ...rest] = after.split(/\s*[|•·]\s*/).map(clean);
      if (company && !ROLE_RX.test(company)) {
        const end = n + 1 < dated.length ? starts[n + 1] : lines.length;
        const body = lines.slice(at + 1, end).map(unbullet);
        const place = rest.join(', ');
        return {
          name: company,
          title: before,
          startDate: clean(range[1]),
          endDate: /present|current|now|date|ongoing|today/i.test(range[2]) ? 'Present' : clean(range[2]),
          summary: clean(body.join(' ')).slice(0, 1500),
          place: /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(place) ? place : '',
          bullets: body.filter((b) => b.length > 15),
          months: [monthIndex(range[1]), monthIndex(range[2])],
        };
      }
    }
    const onLine = clean(lines[at].replace(RANGE_RX, '').replace(/[()|,–—-]+\s*$/, ''));
    const above = lines.slice(starts[n], at);
    const parts = [...above, onLine].flatMap((l) => l.split(SEPARATORS)).map(clean).filter((p) => p && !RANGE_RX.test(p));
    let title = parts.find((p) => ROLE_RX.test(p)) ?? '';
    let company = parts.find((p) => p !== title && !/^\d/.test(p)) ?? '';
    const end = n + 1 < dated.length ? starts[n + 1] : lines.length;
    let bodyStart = at + 1;
    let place = '';
    // "Title  Jan 2021 – Present" with the company on the next line.
    const next = lines[at + 1];
    if (!company && bodyStart < end && !isBullet(next) && next.length <= 60) {
      const [first, ...rest] = next.split(/\s*[|•·]\s*/);
      company = clean(first);
      place = clean(rest.join(', '));
      bodyStart++;
    }
    if (!title && company && ROLE_RX.test(company)) [title, company] = [company, ''];
    const body = lines.slice(bodyStart, end).map(unbullet);
    return {
      name: company,
      title,
      startDate: clean(range[1]),
      endDate: /present|current|now|date|ongoing|today/i.test(range[2]) ? 'Present' : clean(range[2]),
      summary: clean(body.join(' ')).slice(0, 1500),
      place: /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(place) ? place : '',
      bullets: body.filter((b) => b.length > 15),
      months: [monthIndex(range[1]), monthIndex(range[2])],
    };
  });
}

function parseProjects(lines) {
  const projects = [];
  for (const line of lines) {
    const tech = line.match(/^(?:tech(?:nologies)?(?: used)?|stack|tools|built with)\s*[:\-–]\s*(.+)$/i);
    if (tech && projects.length) {
      projects.at(-1).tech += ` ${tech[1]}`;
      continue;
    }
    if (!isBullet(line) && line.length <= 80 && !/[.!?]$/.test(line)) {
      const [name, ...rest] = line.split(/\s*(?:\||–|—|:|\s-\s)\s*/);
      projects.push({ name: clean(name), description: '', tech: rest.join(' ') });
    } else if (projects.length) {
      const p = projects.at(-1);
      p.description = clean(`${p.description} ${unbullet(line)}`);
    }
  }
  return projects
    .filter((p) => p.name)
    .map((p) => ({ name: p.name, description: p.description.slice(0, 1500), technologies: skillsIn(`${p.tech} ${p.description}`).map(pretty) }));
}

const DEGREE_RX = /\b(b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|bca|mca|mba|bba|b\.?\s?com|m\.?\s?com|ph\.?\s?d|bachelor[a-z']*|master[a-z']*|diploma|associate degree|high school|hsc|ssc|12th|10th)\b/i;
const INSTITUTION_RX = /\b(university|college|institute|school|academy|iit|nit|iiit|polytechnic|vidyalaya)\b/i;

function parseEducation(lines) {
  const fragments = (l) => l.split(/\s*[|,–—]\s*/).map(clean).filter(Boolean);
  const out = [];
  lines.forEach((line, i) => {
    if (!DEGREE_RX.test(line)) return;
    const near = lines.slice(Math.max(0, i - 1), i + 3);
    const degree = fragments(line).find((f) => DEGREE_RX.test(f)) ?? clean(line);
    const institution = [line, ...near.filter((l) => l !== line)].flatMap(fragments).find((f) => INSTITUTION_RX.test(f) && f !== degree) ?? '';
    // "Bachelor of Engineering — Electrical Engineering 2017 – 2021": the part after the degree is the field.
    const frags = fragments(line);
    const after = clean((frags[frags.indexOf(degree) + 1] ?? '').replace(new RegExp(`\\s*${POINT}.*$`, 'i'), ''));
    const field = (after && !INSTITUTION_RX.test(after) && /^[A-Za-z &().'-]{3,60}$/.test(after) ? after : '') ||
      (degree.match(/\b(?:in|of)\s+([A-Za-z &]{3,60})/)?.[1] ?? '');
    const years = near.join(' ').match(/\b(?:19|20)\d{2}\b/g) ?? [];
    out.push({ institution, degree, field: clean(field), year: years.at(-1) ?? '' });
  });
  return out;
}

const EMAIL_RX = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE_RX = /(?:\+?\d[\d\s().-]{8,}\d)/;
const URL_RX = /\b(?:https?:\/\/|www\.)[^\s|,)]+|\b(?:linkedin\.com|github\.com)\/[^\s|,)]+/gi;

/** Resume text → profile fields (same shape as Claude's analyzeResume). */
export async function analyzeResume(resumeText) {
  const text = String(resumeText ?? '');
  const sections = splitSections(text);
  const header = sections.header.slice(0, 12);

  const email = text.match(EMAIL_RX)?.[0] ?? '';
  const phone = (text.match(new RegExp(PHONE_RX, 'g')) ?? []).map(clean).find((p) => {
    const digits = p.replace(/\D/g, '').length;
    return digits >= 10 && digits <= 15 && !RANGE_RX.test(p);
  }) ?? '';
  const urls = [...text.matchAll(URL_RX)].map((m) => m[0].replace(/[.;]+$/, ''));
  const links = {
    linkedin: urls.find((u) => /linkedin\.com/i.test(u)) ?? '',
    github: urls.find((u) => /github\.com/i.test(u)) ?? '',
    portfolio: urls.find((u) => !/linkedin\.com|github\.com/i.test(u) && (/^https?:\/\//i.test(u) || !u.includes('@'))) ?? '',
  };

  const fullName = header.find((l) => /^[A-Za-z][A-Za-z.' -]{2,40}$/.test(l) && l.split(/\s+/).every((w) => /^[A-Z]/.test(w)) && l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 4 && !ROLE_RX.test(l) && !headingOf(l)) ?? '';
  const headerParts = header.flatMap((l) => l.split(/\s*[|•·]\s*/)).map(clean).filter(Boolean);
  const isContact = (p) => EMAIL_RX.test(p) || PHONE_RX.test(p) || /linkedin|github|https?:|www\./i.test(p);
  const location = headerParts.find((p) => p !== fullName && !isContact(p) && !ROLE_RX.test(p) && /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(p) && p.length <= 50) ?? '';

  const roles = parseExperience(sections.experience ?? (Object.keys(sections).length === 1 ? sections.header : []));
  const currentPlace = roles.find((r) => r.endDate === 'Present' && r.place)?.place ?? '';
  const headerTitle = headerParts.find((p) => p !== fullName && ROLE_RX.test(p) && p.length <= 60 && !isContact(p));
  const currentTitle = headerTitle ?? roles[0]?.title ?? '';

  const summaryText = (sections.summary ?? header).join(' ');
  const stated = summaryText.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:professional\s+|industry\s+|total\s+|hands-on\s+)?experience/i);
  const fromDates = Math.round((mergedMonths(roles.map((r) => r.months)) / 12) * 10) / 10;
  const totalExperienceYears = Math.max(0, Math.min(60, stated ? Number(stated[1]) : fromDates));

  // Skills: anything named in the Skills section (even uncommon tools), plus common technologies anywhere.
  const listed = (sections.skills ?? [])
    .flatMap((l) => l.replace(/^[^:]{1,30}:\s*/, '').split(/\s*[,;|•·/]\s*|\s{2,}/))
    .map((s) => clean(unbullet(s)).replace(/\.$/, ''))
    .filter((s) => s.length >= 1 && s.length <= 30 && s.split(' ').length <= 4);
  const all = [...new Set([...listed.map(canon), ...skillsIn(text)])];
  const written = new Map(listed.map((s) => [canon(s), s]).reverse());
  const show = (s) => DISPLAY[s] ?? written.get(s) ?? pretty(s);

  const projects = parseProjects(sections.projects ?? []);
  const bullets = roles.flatMap((r) => r.bullets);
  return {
    fullName: clean(fullName),
    email,
    phone,
    location: clean(location || currentPlace),
    links,
    currentTitle: clean(currentTitle),
    totalExperienceYears,
    technicalSkills: cleanList(all.filter((s) => !FRAMEWORKS.has(s)).map(show), 80),
    frameworks: cleanList(all.filter((s) => FRAMEWORKS.has(s)).map(show), 80),
    companies: roles.filter((r) => r.name || r.title).map(({ name, title, startDate, endDate, summary }) => ({ name, title, startDate, endDate, summary })),
    projects,
    education: parseEducation(sections.education ?? []),
    keyResponsibilities: cleanList(bullets.map((b) => b.split(/[.;](?=\s|$)/)[0]).filter((b) => b.length >= 15 && b.length <= 120), 10),
  };
}

// ================================================================ 2. job description → requirements

const JOB_HEADINGS = [
  ['preferred', /\b(nice[- ]to[- ]have|preferred|bonus|good[- ]to[- ]have|would be (a )?(plus|great)|desirable|pluses)\b/i],
  ['requirements', /\b(requirements?|qualifications?|what you('|’)ll need|what we('|’)re looking for|who we('|’)re looking for|what we look for|must[- ]haves?|you have|skills required|who you are|desired candidate profile|key skills|required skills|about you|your profile)\b/i],
  ['responsibilities', /\b(responsibilities|what you('|’)ll do|your role|the role|duties|day[- ]to[- ]day|what you will do|key result areas|job description)\b/i],
  ['other', /\b(benefits|perks|about (us|the company)|why join|compensation|what we offer|how to apply|equal opportunity|not your (tech )?stack|other (open )?(roles|positions|openings)|we('|’)re also hiring|more open roles)\b/i],
];

function jobSections(description) {
  const out = { intro: [] };
  let current = 'intro';
  for (const raw of String(description ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bare = line.replace(/^[#*\s]+/, '').replace(/[:\s]+$/, '');
    const heading = bare.length <= 60 && !/[.!]$/.test(bare) ? JOB_HEADINGS.find(([, rx]) => rx.test(bare))?.[0] : null;
    if (heading) {
      current = heading;
      out[current] ??= [];
      continue;
    }
    (out[current] ??= []).push(line);
  }
  return out;
}

const phrases = (lines, max = 8) => cleanList((lines ?? []).map(unbullet).filter((l) => l.length >= 10).map((l) => (l.length > 160 ? `${l.slice(0, 157)}…` : l)), max);

/** Job posting → requirements and responsibilities (same shape as Claude's analyzeJobDescription). */
export async function analyzeJobDescription(job) {
  const s = jobSections(job.description);
  const fromSource = (job.requiredSkills ?? []).map(canon); // tags the job board gave, if any
  const isPreferredLine = (l) => JOB_HEADINGS[0][1].test(l); // "React is a plus", "Nice to have: AWS"
  const preferredLines = [...(s.preferred ?? []), ...(s.requirements ?? []).filter(isPreferredLine)];
  // Required: the Requirements section when the posting has one; otherwise everything except benefits/about-us.
  const requiredLines = s.requirements?.length
    ? s.requirements.filter((l) => !isPreferredLine(l))
    : [job.title, ...(s.intro ?? []), ...(s.responsibilities ?? [])].filter((l) => !isPreferredLine(l));
  const required = [...new Set([...skillsIn(requiredLines.join('\n'), fromSource), ...(s.requirements?.length ? [] : fromSource)])];
  const preferred = skillsIn(preferredLines.join('\n'), fromSource).filter((k) => !required.includes(k));
  return {
    requiredSkills: cleanList(required.map(pretty)),
    preferredSkills: cleanList(preferred.map(pretty)),
    experienceRequirement: clean(extractExperience(job.description ?? '').text || job.experience?.text || ''),
    keyRequirements: phrases(s.requirements),
    responsibilities: phrases(s.responsibilities),
  };
}

// ================================================================ 3. job matching

/** Exactly the profile data matching uses. Same function and key order as the Claude version, so the fingerprint is stable. */
export function matchingCandidate(profile) {
  const p = profile.preferences ?? {};
  return {
    currentTitle: profile.currentTitle,
    totalExperienceYears: profile.totalExperienceYears,
    technicalSkills: profile.technicalSkills,
    frameworks: profile.frameworks,
    keyResponsibilities: profile.keyResponsibilities,
    experience: (profile.companies ?? []).map((c) => ({ company: c.name, title: c.title, from: c.startDate, to: c.endDate, summary: c.summary })),
    projects: (profile.projects ?? []).map((x) => ({ name: x.name, description: x.description, technologies: x.technologies })),
    education: (profile.education ?? []).map((e) => ({ degree: e.degree, field: e.field, institution: e.institution, year: e.year })),
    preferences: {
      targetTitles: p.desiredRoles,
      locations: p.locations,
      workMode: p.remote,
      jobTypes: p.jobTypes,
      experienceRangeYears: [p.minExperience ?? null, p.maxExperience ?? null],
      expectedSalaryYearly: p.expectedSalary ? `${p.expectedSalary} ${p.currency || ''}`.trim() : null,
      preferredTechnologies: p.preferredTechnologies,
      noticePeriod: p.noticePeriod,
    },
  };
}

// "Python, Java or Go", "one of: React, Vue", "a language such as Java / Kotlin": the job wants one of them.
const ALTERNATIVES = /\b(one of|any of|at least one|one or more|either|such as|e\.g\.|for example|or similar|or equivalent|or other|or any)\b/i;

/** Groups of skills in the posting where any one of them is enough. */
function anyOfGroups(text) {
  const groups = [];
  for (const line of String(text ?? '').split(/\n|(?<=[.;])\s+/)) {
    const all = skillsIn(line);
    if (all.length < 2) continue;
    if (ALTERNATIVES.test(line) || /,\s*(and\/)?or\b/i.test(line)) {
      groups.push(all);
      continue;
    }
    // Plain "X or Y" / "X/Y" inside one part of a list.
    for (const part of line.split(/[,;]|\band\b/i)) {
      const found = skillsIn(part);
      if (found.length >= 2 && /\bor\b|\//i.test(part)) groups.push(found);
    }
  }
  return groups;
}

/** Skills → requirements to meet: a single skill, or a group where one is enough. */
function requirementUnits(skills, groups, have) {
  const units = [];
  const used = new Set();
  for (const g of groups) {
    const inList = g.filter((k) => skills.includes(k) && !used.has(k));
    if (inList.length < 2) continue;
    inList.forEach((k) => used.add(k));
    units.push({ skills: inList, met: inList.filter((k) => have.has(k)) });
  }
  for (const k of skills) if (!used.has(k)) units.push({ skills: [k], met: have.has(k) ? [k] : [] });
  return units;
}

const unitLabel = (u) => (u.skills.length > 1 ? `one of ${u.skills.map(pretty).join(' / ')}` : pretty(u.skills[0]));

function scoreSkills(analysis, job, have) {
  // Skills the candidate lists that the posting mentions also count as asked for, even if uncommon.
  const text = `${job.title}\n${job.description}`;
  const common = new Set(skillsIn(text));
  const extraMentioned = skillsIn(text, [...have]).filter((k) => have.has(k) && !common.has(k));
  const required = [...new Set([...analysis.requiredSkills.map(canon), ...extraMentioned.filter((k) => !analysis.preferredSkills.map(canon).includes(k))])];
  const preferred = analysis.preferredSkills.map(canon).filter((k) => !required.includes(k));
  const groups = anyOfGroups(job.description);
  const req = requirementUnits(required, groups, have);
  const pref = requirementUnits(preferred, groups, have);
  const metReq = req.filter((u) => u.met.length);
  const metPref = pref.filter((u) => u.met.length);
  const result = {
    matching: [...metReq, ...metPref].flatMap((u) => u.met).map(pretty),
    missingRequired: req.filter((u) => !u.met.length).map(unitLabel),
    missingPreferred: pref.filter((u) => !u.met.length).map(unitLabel),
  };
  if (!req.length && !pref.length) return { score: 60, ...result, reason: 'The posting names no specific technologies to compare.' };
  const reqShare = req.length ? metReq.length / req.length : metPref.length / pref.length;
  const prefShare = pref.length ? metPref.length / pref.length : reqShare;
  const score = Math.round(100 * (0.85 * reqShare + 0.15 * prefShare));
  const reason = req.length
    ? `You have ${metReq.length} of ${req.length} required skills${pref.length ? ` and ${metPref.length} of ${pref.length} nice-to-haves` : ''}.`
    : `The posting lists only nice-to-haves; you have ${metPref.length} of ${pref.length}.`;
  return { score, ...result, reason };
}

const SENIORITY = [
  [/\b(intern|internship|trainee|fresher|graduate|entry[- ]level|junior|jr)\b/i, 0, 2, 'junior'],
  [/\b(lead|staff|principal|architect|head|director)\b/i, 7, null, 'lead-level'],
  [/\b(senior|sr)\b/i, 5, null, 'senior'],
  [/\b(mid[- ]level|intermediate)\b/i, 2, 5, 'mid-level'],
];

function scoreExperience(analysis, job, profile) {
  const years = Number(profile.totalExperienceYears) || 0;
  const parsed = extractExperience(analysis.experienceRequirement || '');
  const inTitle = titleYears(job.title); // "…_7 to 8 yrs" in the title is the most specific statement
  let min = inTitle?.min ?? job.experience?.min ?? parsed.min;
  let max = inTitle ? inTitle.max : job.experience?.max ?? parsed.max;
  let fit;
  let requirement = inTitle?.text || analysis.experienceRequirement || job.experience?.text || '';
  let inferred = false;
  if (min === undefined || min === null) {
    const level = SENIORITY.find(([rx]) => rx.test(job.title));
    if (!level) return { score: 70, jobRequirement: '', fit: 'not_stated', reason: 'The posting does not say how much experience it wants.' };
    [, min, max] = level;
    inferred = true;
    requirement = '';
  }
  let score;
  if (years < min) {
    const gap = min - years;
    score = gap <= 1 ? 62 : gap <= 2 ? 42 : 20;
    fit = 'below';
  } else if (max !== undefined && max !== null && years > max) {
    score = years - max <= 3 ? 80 : 60;
    fit = 'above';
  } else {
    score = 92;
    fit = 'within';
  }
  const asked = max !== undefined && max !== null ? `${min}–${max} years` : `${min}+ years`;
  const reason = inferred
    ? `No years stated; the title suggests about ${asked}, and you have ${years}.`
    : `The job asks ${asked}; you have ${years}.`;
  return { score, jobRequirement: requirement, fit: inferred ? 'not_stated' : fit, reason };
}

function scoreTitle(job, profile) {
  const targets = cleanList([...(profile.preferences?.desiredRoles ?? []), profile.currentTitle]);
  if (!targets.length) return { score: 60, reason: 'Add target job titles in Settings to compare titles.' };
  const off = offTrackTitle(job.title, targets);
  if (off) return { score: 15, reason: `A different kind of role ("${off}") from your target titles.` };
  let best = { rel: 0, target: targets[0] };
  for (const target of targets) {
    const rel = titleRelevance(job.title, [target]);
    if (rel > best.rel) best = { rel, target };
  }
  if (best.rel === 1) return { score: 92, reason: `Same role as your target "${best.target}".` };
  if (best.rel >= 0.5) return { score: 72, reason: `Close to your target "${best.target}".` };
  if (best.rel > 0) return { score: 52, reason: `Partly related to "${best.target}".` };
  return { score: 20, reason: 'A different role from your target titles.' };
}

function scoreLocation(job, profile) {
  const p = profile.preferences ?? {};
  const want = p.remote ?? 'any';
  const mode = job.workMode ?? 'unknown';
  const places = (p.locations ?? []).map(normalizeText).filter(Boolean);
  const where = normalizeText(job.location ?? '');
  const inList = where && places.some((l) => where.includes(l) || l.includes(where));
  let result;

  if (mode === 'unknown' && !where) result = { score: 70, fit: 'unknown', reason: 'The posting does not say where or how you would work.' };
  else if (mode === 'remote') {
    result = want === 'onsite'
      ? { score: 75, fit: 'partial', reason: 'Remote role; you prefer on-site.' }
      : { score: 95, fit: 'compatible', reason: 'Remote role, which suits your preference.' };
  } else if (want === 'remote') {
    result = mode === 'hybrid'
      ? { score: inList ? 75 : 60, fit: 'partial', reason: `Hybrid role${inList ? ' in one of your locations' : ''}; you prefer remote.` }
      : { score: inList ? 40 : 15, fit: inList ? 'partial' : 'incompatible', reason: `On-site role${job.location ? ` in ${job.location}` : ''}; you want remote.` };
  } else if (!places.length) result = { score: 80, fit: 'compatible', reason: `${mode === 'unknown' ? 'Role' : `${mode === 'onsite' ? 'On-site' : 'Hybrid'} role`} in ${job.location || 'an unstated place'}; you set no preferred locations.` };
  else if (inList) result = { score: 95, fit: 'compatible', reason: `In ${job.location}, one of your preferred locations.` };
  else if (!where) result = { score: 70, fit: 'unknown', reason: 'The posting does not say where the job is.' };
  else result = { score: 35, fit: 'partial', reason: `In ${job.location}, which is not in your preferred locations.` };

  // Salary only counts when both sides are known, in the same currency, per year.
  const pay = job.salary?.max ?? job.salary?.min;
  const sameCurrency = !job.salary?.currency || !p.currency || job.salary.currency.toUpperCase() === p.currency.toUpperCase();
  const yearly = !job.salary?.period || /year|annum|annual/i.test(job.salary.period);
  if (pay && p.expectedSalary && sameCurrency && yearly && pay < p.expectedSalary * 0.8) {
    result.score = Math.max(0, result.score - 25);
    result.reason += ` The salary (${pay.toLocaleString()}) is well below your expectation.`;
  }
  return result;
}

/** Scores one job against the candidate (same shape as Claude's scoreJobMatch). */
export async function scoreJobMatch({ job, profile, analysis }) {
  const jobAnalysis = analysis ?? (await analyzeJobDescription(job));
  const have = candidateSkills(profile);
  const skills = scoreSkills(jobAnalysis, job, have);
  const experience = scoreExperience(jobAnalysis, job, profile);
  const title = scoreTitle(job, profile);
  const location = scoreLocation(job, profile);

  // Hard blockers are never guessed in free mode; things worth checking go into the explanation instead.
  const checks = [];
  if (/security clearance/i.test(job.description ?? '')) checks.push('it mentions a security clearance');
  if (/\b(citizenship|citizens? only|must be a citizen)\b/i.test(job.description ?? '')) checks.push('it mentions citizenship');
  if (/\b(visa sponsorship is not|no visa sponsorship|unable to sponsor|cannot sponsor)\b/i.test(job.description ?? '')) checks.push('it offers no visa sponsorship');

  const parts = [
    skills.matching.length ? `Your matching skills: ${list(skills.matching.slice(0, 6))}.` : 'None of your listed skills appear in the posting.',
    skills.missingRequired.length ? `Missing: ${list(skills.missingRequired.slice(0, 5))}.` : '',
    experience.reason,
    location.reason,
    checks.length ? `Check the posting: ${list(checks)}.` : '',
  ];
  return {
    ...(analysis ? {} : { jobAnalysis }),
    skills,
    experience,
    title,
    location,
    hardBlockers: [],
    explanation: parts.filter(Boolean).join(' '),
  };
}

// ================================================================ templates (cover letter and answers)

export const DEFAULT_COVER_LETTER = `Dear Hiring Team,

I am applying for the {jobTitle} position at {company}.

I am a {currentTitle} with {years} years of professional experience.
My skills that match this role include {matchingSkills}.

Most recently I worked as {recentRole} at {recentCompany}.

One project I am proud of is {topProject}.

I would welcome the chance to discuss how I can contribute to your team. Thank you for your time and consideration.

Best regards,
{name}`;

export const PLACEHOLDERS = ['name', 'email', 'phone', 'location', 'jobTitle', 'company', 'currentTitle', 'years', 'matchingSkills', 'recentRole', 'recentCompany', 'topProject'];

/** The facts a template may use, for one job. Every value comes from the profile or the job. */
export function templateValues({ job, analysis, profile }) {
  const have = candidateSkills(profile);
  const jobSkills = new Set([...(analysis?.requiredSkills ?? []), ...(analysis?.preferredSkills ?? []), ...skillsIn(job.description)].map(canon));
  const matching = [...jobSkills].filter((k) => have.has(k)).map(pretty);
  const recent = profile.companies?.[0];
  const rank = (p) => (p.technologies ?? []).filter((t) => jobSkills.has(canon(t))).length;
  const project = [...(profile.projects ?? [])].sort((a, b) => rank(b) - rank(a))[0];
  const techs = (project?.technologies ?? []).filter((t) => jobSkills.has(canon(t)));
  return {
    values: {
      name: profile.fullName ?? '',
      email: profile.email ?? '',
      phone: profile.phone ?? '',
      location: profile.location ?? '',
      jobTitle: job.title ?? '',
      company: job.company || 'your company',
      currentTitle: profile.currentTitle ?? '',
      years: profile.totalExperienceYears ? String(profile.totalExperienceYears) : '',
      matchingSkills: list(matching.slice(0, 5)),
      recentRole: recent?.title ?? '',
      recentCompany: recent?.name ?? '',
      topProject: project ? `${project.name}${techs.length ? `, built with ${list(techs.slice(0, 3))}` : ''}` : '',
    },
    matching,
    project,
  };
}

/**
 * Fills {placeholders}. A line whose placeholder has no value is dropped, so missing facts never leave a
 * gap like "at ." in the letter. Unknown {words} are left as typed.
 */
export function fillTemplate(template, values) {
  const out = [];
  for (const line of String(template ?? '').split('\n')) {
    let missing = false;
    const filled = line.replace(/\{(\w+)\}/g, (whole, key) => {
      if (!(key in values)) return whole;
      if (!values[key]) missing = true;
      return values[key];
    });
    if (!missing) out.push(filled);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Questions are compared by their meaningful words: "Why would you like to work at Acme?" finds a saved
// "Why do you want to work at {company}?". Filler words don't count; the company's name counts as "company".
const FILLER = new Set(['you', 'your', 'yours', 'the', 'and', 'are', 'for', 'with', 'this', 'that', 'have', 'has', 'did', 'does', 'what', 'would', 'like', 'want', 'can', 'will', 'please', 'any', 'our', 'us']);
const words = (q, company) => {
  let text = String(q ?? '');
  if (company) text = text.split(company).join(' company ');
  return new Set(normalizeText(text.replace(/\{company\}/gi, ' company ')).split(' ').filter((w) => w.length > 2 && !FILLER.has(w)));
};

function fromAnswerBank(question, bank, values, company) {
  const asked = words(question, company);
  let best = null;
  for (const entry of bank ?? []) {
    const saved = words(entry.question, company);
    const shared = [...asked].filter((w) => saved.has(w)).length;
    const smaller = Math.min(asked.size, saved.size);
    const score = smaller ? shared / smaller : 0;
    if (shared >= Math.min(2, smaller) && score >= 0.75 && (!best || score > best.score)) best = { score, entry };
  }
  return best && clean(best.entry.answer) ? fillTemplate(best.entry.answer, values) : '';
}

/** A saved answer-bank answer for `question`, with {company}/{jobTitle} filled in; '' if none fits. */
export function answerFromBank(question, bank, values, company) {
  return fromAnswerBank(question, bank, values, company);
}

/** Built-in drafts for common questions, made only from profile facts. */
function builtInAnswer(question, { values, matching, project }, profile) {
  const q = question.toLowerCase();
  const summary = fillTemplate('I am a {currentTitle} with {years} years of professional experience.\nMost recently I worked as {recentRole} at {recentCompany}.', values).replace(/\n/g, ' ');
  if (/tell (us|me) about yourself|introduce yourself|about yourself/.test(q)) {
    const skills = (profile.technicalSkills ?? []).concat(profile.frameworks ?? []).slice(0, 6);
    return clean(`${summary} ${skills.length ? `I work mainly with ${list(skills)}.` : ''}`);
  }
  if (/why .*(this|the) (role|position|job)|why .*apply/.test(q)) {
    return matching.length ? clean(`The ${values.jobTitle} role centres on ${list(matching.slice(0, 4))}, which is the work I do every day. ${summary}`) : '';
  }
  if (/project|achievement|accomplishment/.test(q) && project?.description) return clean(`${project.name}: ${project.description}`);
  return ''; // e.g. "why our company": only you can answer that honestly
}

function answer(questions, ctx, profile, job) {
  const bank = profile.writing?.answers ?? [];
  return questions.map((question) => {
    const saved = fromAnswerBank(question, bank, ctx.values, job.company);
    if (saved) return { question, answer: saved, basedOn: 'Your answer bank', needsUserInput: false };
    const drafted = builtInAnswer(question, ctx, profile);
    if (drafted) return { question, answer: drafted, basedOn: 'Template from your profile; personalise before sending', needsUserInput: false };
    return { question, answer: '', basedOn: '', needsUserInput: true };
  });
}

// ================================================================ 4 + 5. cover letter and answers

/** Summary, cover letter and answers (same shape as Claude's generateCoverLetterAndAnswers). */
export async function generateCoverLetterAndAnswers({ job, analysis, profile, questions }) {
  const ctx = templateValues({ job, analysis, profile });
  const template = clean(profile.writing?.coverLetterTemplate) ? profile.writing.coverLetterTemplate : DEFAULT_COVER_LETTER;
  const professionalSummary = fillTemplate(
    '{currentTitle} with {years} years of professional experience.\nSkills relevant to this role: {matchingSkills}.\nMost recently {recentRole} at {recentCompany}.',
    ctx.values,
  ).replace(/\n/g, ' ');
  const have = candidateSkills(profile);
  return {
    professionalSummary,
    coverLetter: fillTemplate(template, ctx.values),
    answers: answer(questions, ctx, profile, job),
    gaps: cleanList((analysis?.requiredSkills ?? []).filter((s) => !have.has(canon(s))), 15),
  };
}

/** Answers extra form questions (same shape as Claude's answerApplicationQuestions). */
export async function answerApplicationQuestions({ job, analysis, profile, questions }) {
  return answer(questions, templateValues({ job, analysis, profile }), profile, job);
}

// ================================================================ 6. tailored resume: your own content, reordered

/** Your real resume content, re-ordered so what this job asks for comes first. Nothing is reworded. */
export async function tailorResume({ job, analysis, profile }) {
  const jobSkills = new Set([...(analysis?.requiredSkills ?? []), ...(analysis?.preferredSkills ?? []), ...skillsIn(job.description)].map(canon));
  const relevance = (text) => skillsIn(text, [...jobSkills]).filter((k) => jobSkills.has(k)).length;
  const own = cleanList([...(profile.technicalSkills ?? []), ...(profile.frameworks ?? [])], 80);
  const matching = own.filter((s) => jobSkills.has(canon(s)));
  const sentences = (text) => String(text ?? '').split(/(?<=[.;])\s+|\n/).map(unbullet).filter((s) => s.length > 15);
  const byRelevance = (items) => items.map((t, i) => ({ t, i, r: relevance(t) })).sort((a, b) => b.r - a.r || a.i - b.i).map((x) => x.t);
  const projects = [...(profile.projects ?? [])].sort((a, b) => relevance(`${b.description} ${(b.technologies ?? []).join(' ')}`) - relevance(`${a.description} ${(a.technologies ?? []).join(' ')}`));
  return {
    headline: clean(`${profile.currentTitle ?? ''}${matching.length ? ` — ${matching.slice(0, 3).join(', ')}` : ''}`),
    highlightedSkills: cleanList([...matching, ...own], 25),
    experience: (profile.companies ?? []).filter((c) => clean(c.name)).map((c) => ({ company: clean(c.name), bullets: byRelevance(sentences(c.summary)).slice(0, 5) })),
    projects: projects.filter((p) => clean(p.name)).map((p) => ({ name: clean(p.name), bullets: sentences(p.description).slice(0, 3) })),
  };
}

// ================================================================ pasted / fetched job text → job fields

const LABEL = (lines, rx) => {
  for (const l of lines.slice(0, 80)) {
    const m = l.match(rx);
    if (m) return clean(m[1]);
  }
  return '';
};

/** One job posting from copied text (same fields Claude's page extraction gives). Throws 422 if it can't find one. */
export async function extractJobPosting(text) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const looksLikeJob = text.length >= 100 && /(responsibilit|requirement|qualification|experience|skills|apply|role|job description)/i.test(text);
  let title = LABEL(lines, /^(?:job\s*title|position|role|designation|opening)\s*[:\-–]\s*(.{3,100})$/i);
  let company = LABEL(lines, /^(?:company(?:\s*name)?|employer|organi[sz]ation|hiring company)\s*[:\-–]\s*(.{2,80})$/i);
  if (!title) {
    const line = lines.slice(0, 15).find((l) => l.length <= 100 && ROLE_RX.test(l) && !/[.!?]$/.test(l) && !headingOf(l));
    if (line) {
      // "Senior Developer at Acme" / "Senior Developer - Acme" / "Senior Developer | Acme"
      const m = line.match(/^(.+?)\s+(?:at|@|\||–|—|-)\s+(.+)$/i);
      if (m && ROLE_RX.test(m[1]) && !ROLE_RX.test(m[2])) [title, company] = [clean(m[1]), company || clean(m[2])];
      else title = clean(line);
    }
  }
  company ||= text.match(/^(.{2,60}?)\s+is (?:hiring|looking for|seeking)\b/im)?.[1]?.trim() ?? '';
  company ||= LABEL(lines, /^about\s+(?!the\b|this\b|us\b|you\b|the role|the job|the team)(.{2,60})$/i);
  if (!looksLikeJob || !title) {
    const err = new Error(
      title ? 'That does not look like a single job posting.' : 'Could not find the job title. Put the job title on the first line of the pasted text (or a line like "Job title: …") and try again.',
    );
    throw Object.assign(err, { status: 422 });
  }

  const location = LABEL(lines, /^(?:location|job location|based in|work location|city)\s*[:\-–]\s*(.{2,80})$/i);
  const jobType = LABEL(lines, /^(?:employment type|job type|type)\s*[:\-–]\s*(.{3,40})$/i) || (text.match(/\b(full[- ]time|part[- ]time|contract|internship|freelance|temporary)\b/i)?.[1] ?? '');
  const salaryText = LABEL(lines, /^(?:salary|ctc|compensation|pay|package)\s*[:\-–]\s*(.{2,80})$/i);
  const experienceText = extractExperience(text).text || LABEL(lines, /^(?:experience|exp|work experience required)\s*[:\-–]\s*(.{1,40})$/i);
  return {
    title,
    company: clean(company),
    location,
    workMode: detectWorkMode(location, text.slice(0, 4000)),
    jobType,
    salary: salaryText ? { text: salaryText } : undefined,
    experience: experienceText ? { text: experienceText } : undefined,
    requiredSkills: skillsIn(text).map(pretty),
    description: text.trim(),
    postedAt: undefined,
  };
}

// ================================================================ shared with the tailored-resume file editor

/** Skill-name helpers for resume-docx.service.js (same rules as matching, so "tailored" agrees with the match score). */
export const skillTools = { canon, skillsIn, headingOf, pretty };
