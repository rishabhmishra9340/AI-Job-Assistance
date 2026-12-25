import cron from 'node-cron';
import app from './app.js';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { discoverJobs } from './services/job-discovery.service.js';
import { startMatching } from './services/match-runner.service.js';
import { closeBrowser } from './services/browser-session.service.js';

await connectDb();
const server = app.listen(env.port, env.host, () => {
  const shown = env.host.includes(':') ? `[${env.host}]` : env.host;
  console.log(`API listening on http://${shown}:${env.port}${env.host === '127.0.0.1' ? ' (this computer only)' : ''}`);
});
server.on('error', (err) => {
  console.error(`Could not start the API on ${env.host}:${env.port}: ${err.code === 'EADDRINUSE' ? 'that port is already in use' : err.message}`);
  process.exit(1);
});

// Optional scheduled discovery, e.g. DISCOVERY_CRON="0 9,18 * * *". Matching afterwards costs Claude
// tokens, so it only runs when AUTO_MATCH=true.
if (env.discoveryCron) {
  cron.schedule(env.discoveryCron, async () => {
    try {
      console.log('Scheduled discovery:', JSON.stringify(await discoverJobs()));
      if (env.autoMatch) await startMatching();
    } catch (err) {
      console.error('Scheduled discovery failed:', err.message);
    }
  });
  console.log(`Scheduled discovery: ${env.discoveryCron}`);
}

// Close the assistant browser cleanly on Ctrl+C or a restart, so its profile (your logins) is saved properly.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await closeBrowser();
    process.exit(0);
  });
}
