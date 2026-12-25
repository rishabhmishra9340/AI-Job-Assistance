import mammoth from 'mammoth';
// Import the library file directly: pdf-parse's index.js runs a debug self-test on import.
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

export const SUPPORTED_TYPES = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

function kindOf(file) {
  const byMime = SUPPORTED_TYPES[file.mimetype];
  if (byMime) return byMime;
  const ext = file.originalname.toLowerCase().split('.').pop();
  return ext === 'pdf' || ext === 'docx' ? ext : null;
}

export function isSupported(file) {
  return kindOf(file) !== null;
}

/** What the bytes actually are: the browser's file type and the name's extension can both be wrong. */
function contentKind(buffer) {
  if (buffer.subarray(0, 1024).includes('%PDF-')) return 'pdf'; // the PDF header may follow a little junk
  if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return 'docx'; // ZIP container
  return null;
}

/** File name as shown and stored: no folders, control characters or very long names. */
export function safeFileName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'resume').slice(-150);
}

export async function extractResumeText(file) {
  const claimed = kindOf(file);
  const kind = contentKind(file.buffer);
  if (!claimed || !kind) {
    throw Object.assign(new Error('Only PDF and DOCX files are supported. This file does not look like either.'), { status: 400, code: 'UNSUPPORTED_FILE' });
  }

  let text = '';
  let links = [];
  try {
    if (kind === 'pdf') {
      const found = [];
      text = (await pdfParse(file.buffer, { pagerender: (page) => renderPdfPage(page, found) })).text;
      links = found;
    } else {
      text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
      links = await docxLinks(file.buffer);
    }
  } catch {
    throw Object.assign(new Error(`This ${kind.toUpperCase()} file could not be read. It may be damaged or password-protected.`), { status: 400 });
  }

  text = text.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 50) {
    throw Object.assign(
      new Error('Could not read text from this file. If it is a scanned PDF, upload a text-based version.'),
      { status: 422 },
    );
  }
  return withLinks(text, links);
}

/**
 * Resumes often show links as words ("LinkedIn", "GitHub") with the address only in the
 * link itself, so plain text extraction loses it. Such addresses are added under a
 * "Links" heading at the end, once each, skipping any the text already shows.
 */
function withLinks(text, links) {
  const seen = new Set();
  const extra = links
    .map((u) => String(u ?? '').trim())
    .filter((u) => /^https?:\/\//i.test(u) && u.length <= 300)
    .filter((u) => {
      const key = u.toLowerCase().replace(/\/+$/, '');
      if (seen.has(key) || text.toLowerCase().includes(key.replace(/^https?:\/\/(www\.)?/, ''))) return false;
      seen.add(key);
      return true;
    });
  return extra.length ? `${text}\n\nLinks\n${extra.join('\n')}` : text;
}

/** pdf-parse's own page text rendering, plus the page's link addresses collected into `found`. */
async function renderPdfPage(page, found) {
  try {
    for (const a of await page.getAnnotations()) if (a.url) found.push(a.url);
  } catch {
    // Links are optional: the text still counts.
  }
  const content = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
  let lastY;
  let text = '';
  for (const item of content.items) {
    text += lastY === item.transform[5] || !lastY ? item.str : `\n${item.str}`;
    lastY = item.transform[5];
  }
  return text;
}

/** Link addresses in a DOCX (its HTML conversion keeps them; raw text does not). */
async function docxLinks(buffer) {
  try {
    const { value } = await mammoth.convertToHtml({ buffer });
    return [...value.matchAll(/<a\s[^>]*href="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  } catch {
    return [];
  }
}
