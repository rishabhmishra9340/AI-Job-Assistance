// Moves your own Job Assistant data online, so this computer and the website use the same data.
//   npm run go-online     (while the app is running, so that your data can be read)
// Your data on this computer is only read, never changed: it stays as a backup.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import mongoose from 'mongoose';

const LOCAL = process.env.LOCAL_MONGODB_URI || 'mongodb://127.0.0.1:27017/ai-job-assistant';
const ENV_FILE = process.env.ENV_FILE || fileURLToPath(new URL('../.env', import.meta.url));
const COLLECTIONS = ['jobs', 'applications', 'queueitems', 'tailoredresumes', 'sourceruns', 'contacts', 'profiles']; // the profile last: it marks a finished copy
const stop = (message) => { console.error(`\n${message}`); process.exit(1); };

/** Asks without showing what is typed or pasted. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
    rl.question(question, (answer) => { rl.close(); console.log(); resolve(answer.trim()); });
    rl._writeToOutput = () => {};
  });
}
const connect = (uri) => mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10_000 }).asPromise();

const local = await connect(LOCAL).catch(() => stop('Your data on this computer could not be read. Start the app with ./start.sh in another window, then run this again.'));
const profile = await local.db.collection('profiles').findOne({}, { projection: { _id: 1 } });
if (!profile) stop('There is no profile on this computer yet, so there is nothing to copy.');

const uri = await askHidden('Paste the address of the online database (it is not shown), then press Enter: ');
if (!/^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri)) stop('That is not a complete address. It starts with mongodb+srv:// and ends with the database name, like …mongodb.net/job-assistant');
if (/[<>]/.test(uri)) stop('Remove the < and > around the password, then run this again.');
const online = await connect(uri).catch((err) => stop(/auth/i.test(err.message)
  ? 'The online database refused the user name or password.'
  : 'The online database could not be reached. Check the address, and Network Access in MongoDB Atlas.'));

if (await online.db.collection('profiles').findOne({ tenant: 'owner' })) {
  console.log('Your data is already online, so nothing was copied.');
} else {
  for (const name of COLLECTIONS) {
    const docs = await local.db.collection(name).find().toArray();
    // Added one by one under the same id, so running this again after a lost connection simply finishes the job.
    for (const { _id, ...doc } of docs) await online.db.collection(name).replaceOne({ _id, tenant: 'owner' }, { ...doc, tenant: 'owner' }, { upsert: true });
    const there = await online.db.collection(name).countDocuments({ tenant: 'owner' });
    if (there < docs.length) stop(`Only ${there} of ${docs.length} ${name} arrived. Nothing was changed on this computer. Run this again.`);
    console.log(`  ${name}: ${docs.length}`);
  }
}

// From now on this computer uses the online data too.
const kept = readFileSync(ENV_FILE, 'utf8').split('\n').filter((l) => !/^(MONGODB_URI|ONLINE_DATA)=/.test(l)).join('\n').trimEnd();
writeFileSync(ENV_FILE, `${kept}\n\n# Your data is online. To go back to the copy on this computer, delete these two lines.\nONLINE_DATA=true\nMONGODB_URI=${uri}\n`, { mode: 0o600 });
console.log('\nDone. Stop the app with Ctrl+C and start it again: this computer now uses the online data.');
process.exit(0);
