/*
 * Made-up jobs at made-up companies for the public demo. The first group is there from the start; the second
 * is what "Find new jobs" finds. They go through the same filters and scoring as real ones.
 */
const job = (title, company, location, workMode, days, salary, intro, does, needs, nice = []) => ({
  title, company, location, workMode, days, salary,
  description: [
    intro, '',
    "What you'll do", ...does.map((x) => `• ${x}`), '',
    'Requirements', ...needs.map((x) => `• ${x}`),
    ...(nice.length ? ['', 'Nice to have', ...nice.map((x) => `• ${x}`)] : []),
  ].join('\n'),
});

export const START_JOBS = [
  job('Full Stack Developer', 'Lanternfish', 'Remote, India', 'remote', 2, [1800000, 2600000],
    'Lanternfish helps small shops sell online. You would join a team of six that owns the whole product.',
    ['Build new parts of the shop editor in React and TypeScript', 'Design and run REST API services in Node.js', 'Talk to shop owners and turn what they say into features'],
    ['3-5 years of experience building web apps', 'Strong React and TypeScript', 'Node.js with Express', 'PostgreSQL'], ['Redis', 'Docker']),
  job('Node.js Developer', 'Paperkite', 'Pune, India', 'hybrid', 4, [1500000, 2200000],
    'Paperkite sends invoices for freelancers. We are looking for someone who enjoys reliable backends.',
    ['Build the services that create and send invoices', 'Keep our APIs fast and well documented', 'Review code and share what you learn'],
    ['2-4 years of experience with Node.js', 'REST API design', 'MongoDB or PostgreSQL', 'Git'], ['Kafka', 'AWS']),
  job('Senior Full Stack Engineer', 'Marigold Health', 'Bengaluru, India', 'hybrid', 6, [2800000, 3800000],
    'Marigold Health makes booking software for clinics.',
    ['Lead the design of new booking features', 'Mentor two junior developers', 'Improve the speed and safety of our systems'],
    ['6+ years of experience in web development', 'React and Node.js', 'AWS', 'Kubernetes'], ['Terraform', 'GraphQL']),
  job('Frontend Developer', 'Tidewater Maps', 'Remote', 'remote', 1, [1600000, 2400000],
    'Tidewater Maps shows boat owners where it is safe to sail.',
    ['Build map screens that work on phones and laptops', 'Work with a designer on a shared set of components', 'Test your work with real users'],
    ['3+ years of experience with React', 'TypeScript', 'HTML and CSS', 'Jest or Cypress'], ['Next.js', 'Tailwind CSS']),
  job('Full Stack JavaScript Developer', 'Copper & Co', 'Pune, India', 'onsite', 9, [1200000, 1800000],
    'Copper & Co builds websites and tools for local businesses.',
    ['Build client projects from start to finish', 'Plan the work with clients', 'Keep older projects healthy'],
    ['2+ years of experience', 'JavaScript', 'React', 'Node.js', 'MongoDB'], ['PHP']),
  job('Backend Engineer (Node.js)', 'Quillwork', 'Bengaluru, India', 'hybrid', 3, [2000000, 3000000],
    'Quillwork is a writing tool used in schools.',
    ['Build services that save and share documents live', 'Design data models that stay simple as we grow', 'Take part in a calm on-call rota'],
    ['3-6 years of experience', 'Node.js and TypeScript', 'PostgreSQL', 'Redis', 'WebSockets'], ['Kubernetes']),
  job('React Developer', 'Sunbeam Learning', 'Mumbai, India', 'onsite', 12, [1100000, 1600000],
    'Sunbeam Learning makes maths games for children.',
    ['Build playful lessons in React', 'Work with teachers to test ideas', 'Make every lesson work without a mouse'],
    ['2-4 years of experience', 'React and Redux', 'CSS animation', 'Git'], ['Svelte']),
  job('Python Backend Developer', 'Fernway Logistics', 'Pune, India', 'hybrid', 7, [1500000, 2100000],
    'Fernway plans delivery routes for food companies.',
    ['Build route planning services', 'Import data from delivery partners', 'Write clear tests'],
    ['3+ years of experience with Python', 'Django or FastAPI', 'PostgreSQL', 'Docker'], ['Machine Learning']),
  job('Full Stack Engineer', 'Hearthside', 'Remote, Europe', 'remote', 5, [2400000, 3400000],
    'Hearthside helps families share care for older relatives.',
    ['Ship small improvements every week', 'Build our Next.js app and its Node.js API', 'Help decide what we build next'],
    ['3-5 years of experience', 'Next.js', 'Node.js', 'PostgreSQL', 'GitHub Actions'], ['React Native']),
  job('Java Developer', 'Northgate Bank Systems', 'Hyderabad, India', 'onsite', 10, [1400000, 2000000],
    'Northgate builds payment systems for banks.',
    ['Maintain payment services', 'Write technical documents', 'Support releases'],
    ['4-7 years of experience with Java', 'Spring Boot', 'Kafka', 'MySQL'], ['Angular']),
  job('Next.js Developer', 'Orchard Street', 'Remote, India', 'remote', 8, [1400000, 2000000],
    'Orchard Street makes websites for museums and theatres.',
    ['Build fast, accessible websites', 'Set up content editing for our clients', 'Measure and improve loading speed'],
    ['2-4 years of experience', 'Next.js and React', 'Tailwind CSS', 'HTML', 'CSS'], ['GraphQL', 'Figma']),
  job('DevOps Engineer', 'Slate Cloud', 'Bengaluru, India', 'hybrid', 11, [2200000, 3200000],
    'Slate Cloud runs hosting for small teams.',
    ['Run our Kubernetes clusters', 'Automate everything we do twice', 'Improve monitoring'],
    ['5+ years of experience', 'Kubernetes', 'Terraform', 'AWS', 'Linux'], ['Golang']),
];

const NEW_JOBS = [
  job('Full Stack Developer (React / Node.js)', 'Bluebird Post', 'Pune, India', 'hybrid', 0, [1700000, 2500000],
    'Bluebird Post is a newsletter tool for writers.',
    ['Build the editor and the sending service', 'Own features from idea to launch', 'Keep our tests useful and quick'],
    ['3-5 years of experience', 'React', 'Node.js', 'TypeScript', 'MongoDB', 'Jest'], ['AWS']),
  job('Frontend Engineer', 'Kettle & Crumb', 'Remote, India', 'remote', 0, [1500000, 2300000],
    'Kettle & Crumb runs online ordering for cafes.',
    ['Build ordering screens that anyone can use', 'Improve our component library', 'Work closely with cafe owners'],
    ['2-5 years of experience', 'React', 'Redux', 'TypeScript', 'CSS'], ['Playwright']),
  job('Node.js Backend Developer', 'Compass Rides', 'Bengaluru, India', 'onsite', 1, [1800000, 2700000],
    'Compass Rides is a bike sharing service.',
    ['Build services that track bikes in real time', 'Work with PostgreSQL and Redis', 'Plan for busy mornings'],
    ['3+ years of experience', 'Node.js', 'PostgreSQL', 'Redis', 'Docker'], ['Kafka', 'gRPC']),
  job('Junior Frontend Developer', 'Little Lighthouse', 'Pune, India', 'onsite', 1, [600000, 900000],
    'Little Lighthouse makes apps for museums. This is a first or second job.',
    ['Build simple pages with help from the team', 'Fix small bugs', 'Learn how we test'],
    ['0-2 years of experience', 'HTML', 'CSS', 'JavaScript', 'React'], ['Vue']),
  job('Sales Manager', 'Granite Office', 'Pune, India', 'onsite', 1, [900000, 1400000],
    'Granite Office sells office furniture.',
    ['Meet customers', 'Plan sales targets', 'Lead a team of four'],
    ['5+ years of experience in sales', 'Good communication'], []),
];

const toRaw = (j) => ({
  source: 'sample',
  sourceLabel: 'Sample job (made up)',
  title: j.title,
  company: j.company,
  location: j.location,
  workMode: j.workMode,
  jobType: 'full-time',
  salary: { min: j.salary[0], max: j.salary[1], currency: 'INR', period: 'year' },
  description: j.description,
  postedAt: new Date(Date.now() - j.days * 864e5),
  // No real posting to link to; the app never shows links that start with manual://
  url: `manual://${encodeURIComponent(`${j.company}-${j.title}`.toLowerCase())}`,
});

export const startJobs = () => START_JOBS.map(toRaw);

/** Takes the place of the real job sites in the demo. */
export const sampleSource = {
  key: 'sample',
  label: 'Sample jobs',
  minIntervalMs: 0,
  async fetchJobs() {
    return [...NEW_JOBS, ...START_JOBS.slice(0, 3)].map(toRaw);
  },
};
