/**
 * Search settings suggested from the resume profile: plain rules, no AI. They only fill the
 * Settings form; nothing is saved until the user presses Save.
 */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text, word) => (text.match(new RegExp(`(^|[^a-z0-9])${esc(word)}([^a-z0-9]|$)`, 'gi')) ?? []).length;

// Listed on almost every developer resume, so they say nothing about which jobs to look for.
const TOO_COMMON = new Set(['git', 'github', 'gitlab', 'npm', 'html', 'css', 'agile', 'scrum', 'shell', 'jira', 'rest api', 'microservices', 'serverless', 'sql']);
const BACKEND = /\b(node\.?js|nestjs|express|django|flask|fastapi|spring|golang|go|java|\.net|rails|laravel|php)\b/i;
const FRONTEND = /\b(react|angular|vue|next\.?js|svelte)\b/i;

export function suggestSearchSettings(profile) {
  const skills = [...new Set([...(profile.technicalSkills ?? []), ...(profile.frameworks ?? [])])];
  const text = [
    ...(profile.companies ?? []).map((c) => `${c.title} ${c.summary}`),
    ...(profile.projects ?? []).map((p) => `${p.description} ${(p.technologies ?? []).join(' ')}`),
    ...(profile.keyResponsibilities ?? []),
  ].join('\n');

  // Technologies: the ones the experience and projects mention most.
  const preferredTechnologies = skills
    .filter((s) => !TOO_COMMON.has(s.toLowerCase()))
    .map((s, i) => ({ s, n: count(text, s), i }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, 8)
    .map((x) => x.s);

  // Roles: what the skills point to, plus the current title.
  const all = skills.join(' ');
  const backend = BACKEND.test(all);
  const frontend = FRONTEND.test(all);
  const roles = [];
  if (profile.currentTitle) roles.push(profile.currentTitle.replace(/\b(senior|sr\.?|junior|jr\.?|intern|trainee)\b/gi, '').replace(/\s+/g, ' ').trim());
  if (backend) roles.push('Backend Engineer', 'Backend Developer');
  if (/\bnode\.?js\b/i.test(all)) roles.push('Node.js Developer');
  if (backend && frontend) roles.push('Full Stack Developer');
  if (frontend && !backend) roles.push('Frontend Developer');
  roles.push('Software Engineer');
  const desiredRoles = [...new Map(roles.filter(Boolean).map((r) => [r.toLowerCase(), r])).values()].slice(0, 6);

  // Locations: the country from the profile's location, and remote.
  const country = (profile.location ?? '').split(',').map((s) => s.trim()).filter(Boolean).at(-1) ?? '';
  const locations = [country, 'Remote'].filter(Boolean);

  const years = Number(profile.totalExperienceYears);
  const hasYears = Number.isFinite(years) && years > 0;
  return {
    desiredRoles,
    preferredTechnologies,
    locations,
    minExperience: hasYears ? Math.max(0, Math.floor(years - 1)) : null,
    maxExperience: hasYears ? Math.ceil(years + 2) : null,
    currency: /india/i.test(country) ? 'INR' : undefined,
  };
}
