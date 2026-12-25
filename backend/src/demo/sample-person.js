import JSZip from 'jszip';
import { extractResumeText } from '../services/resume.service.js';
import { analyzeResume } from '../services/ai.service.js';

/*
 * The demo's made-up candidate. Nobody real: the name says "Demo", the email uses example.com (reserved for
 * examples) and the phone number is from the range reserved for fiction.
 * It is a real Word file, built here and read by the same code as any uploaded resume.
 */
const H = 'heading';
const B = 'bullet';
const RESUME = [
  ['name', 'Riya Demo'],
  ['text', 'Full Stack Developer'],
  ['text', 'riya.demo@example.com | +1 202-555-0142 | Pune, India'],
  [H, 'Summary'],
  ['text', 'Full stack developer with 4 years of experience building web products with React and Node.js.'],
  [H, 'Skills'],
  ['text', 'Languages: JavaScript | TypeScript | Python | SQL'],
  ['text', 'Backend: Node.js | Express | REST API | PostgreSQL | MongoDB | Redis'],
  ['text', 'Frontend: React | Next.js | Redux | HTML | CSS | Tailwind CSS'],
  ['text', 'Tools: Git | Docker | GitHub Actions | Jest | AWS'],
  [H, 'Experience'],
  ['text', 'Full Stack Developer 04/2024 – Present Sample Commerce | Pune, India'],
  [B, 'Built a checkout flow in React and TypeScript used by 40,000 shoppers a month.'],
  [B, 'Designed REST API services in Node.js and Express backed by PostgreSQL.'],
  [B, 'Added Redis caching that cut the product page load time from 2.4 to 0.9 seconds.'],
  [B, 'Set up GitHub Actions to run Jest tests and deploy Docker images to AWS.'],
  ['text', 'Junior Web Developer 06/2022 – 03/2024 Example Studio | Pune, India'],
  [B, 'Created responsive pages in Next.js and Tailwind CSS for 12 client websites.'],
  [B, 'Wrote Python scripts that moved 200,000 customer records into MongoDB.'],
  [B, 'Fixed accessibility problems so client sites could be used with a keyboard.'],
  [H, 'Projects'],
  ['text', 'Trip Splitter | React, Node.js, MongoDB'],
  [B, 'A web app that splits travel costs between friends and shows who owes what.'],
  ['text', 'Reading List | Next.js, PostgreSQL'],
  [B, 'A small site to save articles and get a weekly email with the unread ones.'],
  [H, 'Education'],
  ['text', 'B.Tech in Computer Science, Example Institute of Technology, 2022'],
];

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (text, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`;
const paragraph = ([kind, text]) => {
  if (kind === 'name') return `<w:p>${run(text, '<w:b/><w:sz w:val="40"/>')}</w:p>`;
  if (kind === H) return `<w:p><w:pPr><w:spacing w:before="240" w:after="60"/></w:pPr>${run(text, '<w:b/><w:color w:val="0B5D4E"/><w:sz w:val="26"/>')}</w:p>`;
  if (kind === B) return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${run(text)}</w:p>`;
  return `<w:p>${run(text)}</w:p>`;
};

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

async function buildDocx() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${WORD}.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="${WORD}.numbering+xml"/></Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/numbering" Target="numbering.xml"/></Relationships>`);
  zip.file('word/numbering.xml', `${XML}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
  zip.file('word/document.xml', `${XML}<w:document ${W}><w:body>${RESUME.map(paragraph).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function build() {
  const buffer = await buildDocx();
  const file = { originalname: 'Riya-Demo-Resume.docx', mimetype: `${WORD}.document`, buffer };
  const text = await extractResumeText(file);
  return {
    ...(await analyzeResume(text)),
    workAuthorization: 'Authorized to work in India',
    preferences: {
      desiredRoles: ['Full Stack Developer', 'Node.js Developer', 'Frontend Developer'],
      preferredTechnologies: ['React', 'Node.js', 'TypeScript'],
      locations: ['Pune', 'Bengaluru', 'Remote'],
      remote: 'any',
      minExperience: 2,
      maxExperience: 6,
      expectedSalary: 1800000,
      currency: 'INR',
      jobTypes: ['full-time'],
    },
    resume: { fileName: file.originalname, mimeType: file.mimetype, text, file: buffer },
  };
}

let person; // the same for everyone, so it is only made once
export const samplePerson = () => (person ??= build());
