// Runs the tests against a throwaway MongoDB: never the one with your data.
// Uses TEST_MONGODB_URI if set (e.g. in CI), otherwise starts its own mongod in a temporary folder.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
function findMongod() {
  if (process.env.MONGOD_BIN) return process.env.MONGOD_BIN;
  if (spawnSync('mongod', ['--version']).status === 0) return 'mongod';
  const cache = path.join(homedir(), '.cache/mongodb-binaries');
  const cached = existsSync(cache) && readdirSync(cache).find((f) => f.startsWith('mongod'));
  if (cached) return path.join(cache, cached);
  throw new Error('No mongod found. Install MongoDB, or set MONGOD_BIN or TEST_MONGODB_URI.');
}

let uri = process.env.TEST_MONGODB_URI;
let mongod;
let dir;
if (!uri) {
  const port = await freePort();
  dir = mkdtempSync(path.join(tmpdir(), 'job-assistant-test-'));
  mongod = spawn(findMongod(), ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'ignore' });
  uri = `mongodb://127.0.0.1:${port}`;
}
const folder = new URL(process.argv[2] === 'screens' ? './screens/' : './', import.meta.url);
const files = readdirSync(folder).filter((f) => f.endsWith('.test.js')).map((f) => fileURLToPath(new URL(f, folder)));
const child = spawn(process.execPath, ['--test', ...files], { stdio: 'inherit', env: { ...process.env, TEST_MONGODB_URI: uri } });
child.on('exit', (code) => {
  mongod?.kill();
  mongod?.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  process.exitCode = code ?? 1;
});
