// One command to run MiniEmpireOS: installs dependencies, creates your team on first run, builds the UI and starts the server.
//   npm start            (or: node tools/start.mjs)
// Options: --no-open (do not open the browser), --build (force a UI rebuild), --template <id> (first run only)
// Environment: AGENT_OFFICE_PORT (default 4317; when unset and the port is taken, the next free one is used), AGENT_OFFICE_DB
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const at = (...p) => path.join(ROOT, ...p);
const args = process.argv.slice(2);
const fail = (message) => { console.error(`Error: ${message}`); process.exit(1); };

if (Number(process.versions.node.split('.')[0]) < 24) fail(`Node.js 24 or newer is required (installed: ${process.versions.node}). Get it from https://nodejs.org`);
const explicitPort = process.env.AGENT_OFFICE_PORT || process.env.STUDIO_PORT;
const basePort = Number(explicitPort || 4317);
if (!Number.isInteger(basePort) || basePort < 1 || basePort > 65535) fail('AGENT_OFFICE_PORT must be a number between 1 and 65535.');
// Same id the server reports at /api/workspace: tells this workspace's server from another MiniEmpireOS on the same machine.
const workspaceId = createHash('sha256').update(path.resolve(process.env.AGENT_OFFICE_ROOT || ROOT)).digest('hex').slice(0, 16);
let port = basePort;
// The page opens on `localhost` (not 127.0.0.1) because the owner-key sign-in (WebAuthn) only works on that name.
let url = `http://localhost:${port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 'app': this workspace's server is running, 'free': nothing listens, 'other': another program or another MiniEmpireOS workspace holds the port. */
async function probe(p = port) {
  try {
    const body = await (await fetch(`http://127.0.0.1:${p}/api/workspace`, { signal: AbortSignal.timeout(3000) })).json();
    return body?.id === workspaceId ? 'app' : 'other';
  } catch (error) {
    return error?.cause?.code === 'ECONNREFUSED' ? 'free' : 'other';
  }
}

async function choosePort() {
  const last = explicitPort ? basePort : Math.min(basePort + 19, 65535);
  for (let p = basePort; p <= last; p++) {
    const state = await probe(p);
    if (state !== 'other') { port = p; return state; }
  }
  if (explicitPort) fail(`Port ${basePort} is used by another program or another MiniEmpireOS. Close it or choose another port: AGENT_OFFICE_PORT=4318 npm start`);
  fail(`Ports ${basePort}-${last} are all in use. Choose a port: AGENT_OFFICE_PORT=5000 npm start`);
}

function openBrowser() {
  console.log(`Open ${url}`);
  if (args.includes('--no-open')) return;
  const [cmd, cmdArgs] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true, windowsVerbatimArguments: true }).on('error', () => {}).unref();
}

const mtime = (file) => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };
function newest(target) {
  let stat;
  try { stat = fs.statSync(target); } catch { return 0; }
  if (!stat.isDirectory()) return stat.mtimeMs;
  return fs.readdirSync(target).reduce((max, name) => Math.max(max, newest(path.join(target, name))), stat.mtimeMs);
}
function run(command, commandArgs, options, help) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, stdio: 'inherit', ...options });
  if (result.status !== 0) fail(help);
}

function ensureDependencies() {
  const stamp = at('node_modules', '.package-lock.json');
  const installed = mtime(stamp);
  if (installed && installed >= Math.max(mtime(at('package.json')), mtime(at('package-lock.json')))) return;
  console.log('Installing dependencies...');
  run('npm', ['ci', '--no-audit', '--no-fund'], { shell: true }, 'Dependency install failed. Check your internet connection and run `npm ci` to see the error.');
  const now = new Date();
  fs.utimesSync(stamp, now, now); // npm leaves the stamp alone when nothing changed
}

function ensureOrganization() {
  if (fs.existsSync(at('company', 'organization.json'))) return;
  console.log('First run: creating your team.');
  const extra = args.includes('--template') ? ['--template', args[args.indexOf('--template') + 1] ?? ''] : [];
  run(process.execPath, [at('tools', 'setup.mjs'), ...extra], { env: { ...process.env, AGENT_OFFICE_STARTING: '1' } }, 'Setup failed. Run `npm run setup -- --list` to see the templates.');
}

const buildIsStale = () => {
  const built = mtime(at('web', 'dist', 'index.html'));
  const sources = ['web/src', 'web/public', 'web/index.html', 'web/office.html', 'web/gallery.html', 'web/vite.config.ts', 'core', 'package-lock.json'];
  return !built || sources.some((s) => newest(at(s)) > built);
};
function ensureBuild() {
  if (!args.includes('--build') && !buildIsStale()) return;
  console.log('Building the interface...');
  run(process.execPath, [at('node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'web/vite.config.ts'], {}, 'The interface failed to build. Fix the vite error above; if it is a dependency problem, delete node_modules and run again.');
}

const state = await choosePort();
process.env.STUDIO_PORT = String(port);
url = `http://localhost:${port}`;
if (port !== basePort) console.log(`Port ${basePort} is taken (another MiniEmpireOS or program); using ${port}.`);
if (state === 'app') {
  console.log('MiniEmpireOS is already running.');
  openBrowser();
} else {
  ensureDependencies();
  ensureOrganization();
  ensureBuild();
  const child = spawn(process.execPath, [at('server', 'index.ts')], { cwd: ROOT, stdio: 'inherit' });
  let exited = false;
  child.on('exit', (code) => { exited = true; process.exitCode = code ?? 0; });
  process.on('SIGINT', () => {}); // Ctrl+C also reaches the server in the same terminal; wait for it to exit
  let ready = false;
  for (let i = 0; i < 120 && !exited && !ready; i++) { await sleep(500); ready = (await probe()) === 'app'; }
  if (ready && !exited) { openBrowser(); console.log('Press Ctrl+C to stop.'); }
  else if (!exited) { child.kill(); fail('The server did not answer within 60 seconds. See the messages above.'); }
  else { console.error('Error: the server stopped before it was ready. See the message above.'); process.exitCode ||= 1; }
}
