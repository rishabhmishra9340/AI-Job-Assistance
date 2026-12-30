/*
 * The words of an outreach message. Plain rules, no AI and no cost. Only facts from your profile and the job
 * are used, and a line whose fact is missing is left out (see fillTemplate).
 */
import { fillTemplate, templateValues } from './free-ai.service.js';

const NOTE_MAX = 200; // LinkedIn's limit for a note with a free account

const ASK = {
  recruiter: 'Is the role still open, and what is the best way to be considered for it?',
  manager: 'Would you be open to a short call about what the team needs?',
  employee: 'If my background looks like a fit, would you be willing to refer me, or point me to the right person?',
};
const SHORT_ASK = {
  recruiter: 'Is it still open?',
  manager: 'Could we talk about it briefly?',
  employee: 'Could you refer me or point me to the right person?',
};

const FIRST = `{greeting}

I saw the {jobTitle} opening at {company} and I am interested in it.

I have {experience} of experience, most recently as {recentRole} at {recentCompany}.
The role mentions {matchingSkills}, which I have worked with.

{ask}

I am happy to send my resume.
You can see my work here: {work}

Best regards,
{name}
{phone}`;

const FOLLOW_UP = `{greeting}

I wrote to you on {firstDay} about the {jobTitle} role at {company}. I am still interested and wanted to check whether you saw my message.

{ask}

Best regards,
{name}`;

const LAST = `{greeting}

This is my last note about the {jobTitle} role at {company}. If the timing is not right, no problem at all. If it is still open, I would be glad to hear from you.

Thank you for your time.

Best regards,
{name}`;

const longDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Short enough for a LinkedIn note: the longest version that fits. */
function note(values, kind, step) {
  const versions = step === 0
    ? [
      `{greeting} I saw the {jobTitle} role at {company}. I have {experience} of experience, including {topSkills}. ${SHORT_ASK[kind]}`,
      `{greeting} I saw the {jobTitle} role at {company}. ${SHORT_ASK[kind]}`,
      `{greeting} I saw an opening at {company} that fits my work. ${SHORT_ASK[kind]}`,
    ]
    : [
      '{greeting} I wrote to you about the {jobTitle} role at {company} and am still interested. Did you get a chance to look?',
      '{greeting} I wrote to you about a role at {company} and am still interested. Did you get a chance to look?',
    ];
  const filled = versions.map((v) => fillTemplate(v, values)).filter(Boolean);
  return filled.find((t) => t.length <= NOTE_MAX) ?? filled.at(-1);
}

/** The next message for this person: { channel, subject, message }. `followUps` = how many are planned in all. */
export function writeMessage({ contact, job, profile, followUps }) {
  const { values } = templateValues({ job, analysis: job.analysis, profile });
  const step = contact.sends.length;
  const first = contact.name.trim().split(/\s+/)[0];
  const years = profile.totalExperienceYears;
  const all = {
    ...values,
    greeting: first ? `Hi ${first},` : 'Hello,',
    experience: years ? `${years} ${years === 1 ? 'year' : 'years'}` : '',
    topSkills: values.matchingSkills && values.matchingSkills.split(/, | and /).slice(0, 2).join(' and '),
    work: profile.links?.portfolio || profile.links?.github || profile.links?.linkedin || '',
    ask: ASK[contact.kind],
    firstDay: step ? longDay(contact.sends[0].on) : '',
  };
  if (!contact.email) return { channel: 'linkedin', subject: '', message: note(all, contact.kind, step) };
  const template = step === 0 ? FIRST : step >= 2 && step >= followUps ? LAST : FOLLOW_UP;
  const subject = fillTemplate('{jobTitle} role at {company}', values);
  return { channel: 'email', subject: step ? `Re: ${contact.sends[0].subject || subject}` : subject, message: fillTemplate(template, all) };
}

const EMAIL_RX = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Addresses in a posting that are not for applicants (looks at the part before the @).
const NOT_FOR_YOU = /^[^@]*(no-?reply|do-?not-?reply|privacy|legal|accommodat|accessib|disabilit|security|abuse|press|media|support|billing|sales|fraud|gdpr|dpo)/i;

// The same for the sentence around it: "if you need an accommodation, write to jobs@…" is not where you apply.
const OTHER_PURPOSE = /accommodat|disabilit|accessib|privacy|data protection|impersonat|fraud|scam|phishing/i;

/** Email addresses the employer put in the posting itself, for people who want the job. Never guessed. */
export function emailsIn(description) {
  const found = new Set();
  for (const sentence of String(description ?? '').split(/(?<=[.!?])\s+|\n+/)) {
    for (const [email] of sentence.matchAll(EMAIL_RX)) {
      const around = sentence.replaceAll(email, ' ');
      const applying = /\b(apply|resume|cv|portfolio|application to)\b/i.test(around.split(OTHER_PURPOSE)[0]);
      if (!NOT_FOR_YOU.test(email) && (applying || !OTHER_PURPOSE.test(around))) found.add(email.toLowerCase());
    }
  }
  return [...found].slice(0, 4);
}
