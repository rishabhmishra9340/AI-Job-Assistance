// Real Claude check: 3 small calls through the app's own functions, with made-up sample data (no database).
// Run from backend/: npm run smoke:claude   (needs ANTHROPIC_API_KEY in .env, or `ant auth login`)
import { analyzeResume, scoreJobMatch, generateCoverLetterAndAnswers, toClientError, MODEL } from '../src/services/claude.service.js';

const RESUME = `Alex Sample — alex@example.com — Pune, India
Full Stack Developer with 4 years of experience.
Acme Corp — Full Stack Developer — Jan 2022 to Present
- Built REST APIs with Node.js and Express backed by MongoDB.
- Built React dashboards used by the support team.
Beta Labs — Junior Developer — Jan 2021 to Dec 2021
- Maintained a JavaScript front end and wrote unit tests with Jest.
Skills: JavaScript, TypeScript, Node.js, Express, React, MongoDB, Jest, Git
Education: B.E. Computer Engineering, Pune University, 2020`;

const JOB = {
  title: 'Full Stack Engineer',
  company: 'Example Payments',
  location: 'Remote (India)',
  workMode: 'remote',
  description: `We are looking for a Full Stack Engineer with 3-5 years of experience.
Requirements: Node.js, React, MongoDB, REST API design. Nice to have: GraphQL, AWS.
You will build customer-facing features end to end, own services in production and review code.`,
};

const step = async (name, fn) => {
  const started = Date.now();
  try {
    const result = await fn();
    console.log(`\n✔ ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    return result;
  } catch (err) {
    const e = toClientError(err);
    console.error(`\n✘ ${name}: [${e.code ?? e.status ?? 'error'}] ${e.message}`);
    process.exit(1);
  }
};

console.log(`Model: ${MODEL}`);
const extracted = await step('Resume analysis', () => analyzeResume(RESUME));
console.log({ name: extracted.fullName, title: extracted.currentTitle, years: extracted.totalExperienceYears, skills: extracted.technicalSkills, companies: extracted.companies.map((c) => c.name) });

const profile = { ...extracted, preferences: { desiredRoles: ['Full Stack Developer'], remote: 'remote', locations: ['India'] }, resume: { text: RESUME } };
const match = await step('Job matching (also returns the job analysis)', () => scoreJobMatch({ job: JOB, profile }));
console.log({ dimensions: Object.fromEntries(['skills', 'experience', 'title', 'location'].map((k) => [k, match[k].score])), matching: match.skills.matching, missing: match.skills.missingRequired, analysis: match.jobAnalysis, explanation: match.explanation });

const materials = await step('Cover letter + answers (one call)', () =>
  generateCoverLetterAndAnswers({ job: JOB, analysis: match.jobAnalysis, profile, questions: ['Why are you interested in this role?', 'Do you have AWS certification?'] }));
console.log({ coverLetterWords: materials.coverLetter.split(/\s+/).length, coverLetterStart: materials.coverLetter.slice(0, 160) + '…', answers: materials.answers, gaps: materials.gaps });
console.log('\nAll 3 real Claude calls succeeded and passed validation.');
