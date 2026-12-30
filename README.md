# Job Assistant

Finds jobs that fit your resume, explains how well each one fits, and helps you prepare honest applications. It is free to run: no paid service is needed. You always press the final Submit yourself.

**Built with** React 18, Tailwind CSS 4, Vite, Node.js, Express, MongoDB (Mongoose) and Playwright.

## What it does

1. **Reads your resume** (PDF or Word) and builds a profile you can correct.
2. **Finds jobs** on public job boards and about 60 company career pages. You can also paste a job you found yourself.
3. **Scores each job from 0 to 100** and shows why: which skills you have, which are missing, and how the score adds up.
4. **Prepares the application**: a cover letter, answers to common questions, and a version of your resume with the parts this job asks for placed first.
5. **Shows you everything to check.** Nothing can be approved while a question is unanswered.
6. **Keeps track** of what you sent and what happened next.
7. **Helps you write to people** at the company: four good jobs a day, up to four people at each, a short message made from your profile, and a reminder when it is time to follow up.

## Start it

You need Node.js 20.19 or newer and MongoDB 5 or newer.

```bash
cp backend/.env.example backend/.env
./start.sh
```

This starts the database and the app, and opens http://127.0.0.1:5000. Press Ctrl+C to stop. The first start also installs the packages.

**While changing the code**, run these in two terminals, with MongoDB running, and open http://localhost:5173:

```bash
cd backend && npm run dev
cd frontend && npm run dev
```

## Tests

```bash
cd backend
npm test               # the API, against a temporary database
npm run test:screens   # the real screens, used in Chrome like a person would
```

Both need MongoDB's `mongod` program on this computer, or the address of an empty test database in `TEST_MONGODB_URI`.

## How the score works

| Part | Share | Compares |
|---|---|---|
| Skills | 45% | Your skills with the ones the job requires and would like |
| Experience | 20% | Your years with the years asked for |
| Job title | 20% | The title with the titles you are looking for |
| Place and pay | 15% | Location, work mode, and pay when both sides state it |

80 or more is a great match and 65 or more a good one. The rules are fixed, so the same job and profile always give the same score. If you change something that affects scores, the old ones are marked and can be updated together.

## Rules it keeps

- **Nothing is made up.** Letters and resume versions only use what is in your profile. What the app does not know, it asks you. A missing skill is added to a resume only after you say you have it.
- **It never submits.** On Greenhouse, Lever and Ashby forms it can fill in the empty text boxes and attach your resume in a visible browser window. You check the form and submit it.
- **It never sends a message.** Outreach messages open in Gmail, already filled in, and you press Send. Email addresses are never guessed: they come from the job posting or from you.
- **It never gets around protections.** It does not solve CAPTCHAs, sign in for you, or read LinkedIn, Naukri, Indeed or Glassdoor.
- **Your data stays on your computer.** By default the app only answers to the computer it runs on, and refuses requests from other websites.

## Public demo

`DEMO_MODE=true` makes the app safe to put online:

- Each visitor gets a private copy with a made-up person and made-up jobs. It is deleted after an hour.
- Every database query is limited to the visitor it belongs to. A query without a visitor fails instead of returning somebody else's data.
- Uploading a resume, adding a job by link and filling in real forms are off. Anything that changes data is refused unless it is on a short list of allowed actions.
- The number of visitors, changes and jobs is limited.

To host it, build the pages and start the server:

```bash
npm --prefix backend ci && npm --prefix frontend ci --include=dev && npm --prefix frontend run build
npm --prefix backend run start:hosted
```

Settings: `DEMO_MODE=true`, `HOST=0.0.0.0`, `MONGODB_URI`, and the site's own name in `ALLOWED_HOSTS` (on Render this is filled in for you).

### Your own account on the same site

Set `OWNER_PASSWORD` (at least 12 characters) and a **Sign in** button appears. Your username is `owner`. Behind it is your own data, with resume upload and real job search on. It never expires, and demo visitors cannot reach it. Five wrong passwords from one address pause signing in for 15 minutes, and changing the password signs out every device.

**Accounts for friends:** set `FRIEND_ACCOUNTS` to `name:password` pairs with commas between them, like `amit:long-password,neha:another-long-one` (at least 12 characters each). Each friend signs in with that name, uploads their own resume and sees only their own data. Changing a password or taking a name out signs that person out; their data stays in the database, and comes back if you add the name again. Whoever runs the database can read what is in it, so tell your friends that.

To move the data from your computer to the site, keep the app running and run `npm run go-online` in `backend/`. Your computer and the site then share the same data. Forms are still filled in only from your computer.

## Settings

All settings are explained in [backend/.env.example](backend/.env.example). Two optional ones:

- `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`: a free key that adds the Adzuna job board.
- `AI_MODE=claude` with `ANTHROPIC_API_KEY`: uses the paid Claude API to read and write instead of the built-in rules.

## Where things are

```
backend/src/
  routes/          every address of the API, and the checks on what is sent to it
  services/        resume reading, job search, scoring, applications, form filling
  services/sources/  one file for each job board
  models/          what is stored in MongoDB
  demo/            the public demo: private copies, limits, sample data
backend/test/      API tests, and browser tests in screens/
frontend/src/
  pages/           one file for each screen
  components/      shared parts of the screens
  services/api.js  every call to the backend
```
