// Scans the working tree (or the files git tracks) for personal data and secrets. Exit 1 on any finding.
// Extra project-specific terms go in `.audit-terms.local` (one per line, gitignored) or AUDIT_EXTRA_TERMS (comma separated).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist']);
const SKIP_FILES = new Set(['package-lock.json']);
const BINARY = /\.(bin|png|jpg|jpeg|gif|webp|woff2?|ttf|ico|db|sqlite)$/i;

const extra = [
  ...(process.env.AUDIT_EXTRA_TERMS ?? '').split(','),
  ...(fs.existsSync(path.join(ROOT, '.audit-terms.local')) ? fs.readFileSync(path.join(ROOT, '.audit-terms.local'), 'utf8').split(/\r?\n/) : []),
].map((s) => s.trim()).filter(Boolean);

const rules = [
  ['windows-user-path', /[A-Za-z]:\\{1,2}Users\\{1,2}(?!<|\{|%|Public|Default|example|you\b|user\b)[\w.-]+/g],
  ['posix-home-path', /\/(?:home|Users)\/(?!<|\{|example|you\b|user\b|runner\b)[\w.-]+\//g],
  ['email', /\b[\w.+-]+@(?!example\.(?:com|org)\b|users\.noreply\.github\.com\b)[\w-]+\.[A-Za-z]{2,}\b/g],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g],
  ['anthropic-key', /sk-ant-[\w-]{10,}/g],
  ['openai-key', /\bsk-[A-Za-z0-9]{32,}\b/g],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g],
  ['aws-key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['slack-token', /\bxox[abprs]-[\w-]{10,}\b/g],
  ['credential-blob', /"(?:credentialId|publicKey)"\s*:\s*"[A-Za-z0-9+/=_-]{40,}"/g],
  ...extra.map((t) => [`term:${t}`, new RegExp(`(?<![A-Za-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'g')]),
];

function listFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    return out.split('\0').filter(Boolean);
  } catch {
    const acc = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name)); } else acc.push(path.join(dir, e.name));
      }
    };
    walk('');
    return acc;
  }
}

const findings = [];
const forbiddenNames = [/^\.env(\.|$)/, /\.pem$/, /\.key$/, /^\.credentials/, /settings\.local\.json$/, /\.db(-wal|-shm)?$/];
for (const rel of listFiles()) {
  const base = path.basename(rel);
  if (rel.split(/[\\/]/).some((p) => SKIP_DIRS.has(p)) || SKIP_FILES.has(base)) continue;
  if (forbiddenNames.some((re) => re.test(base))) { findings.push(`${rel}: forbidden file name`); continue; }
  if (BINARY.test(base) || !fs.existsSync(path.join(ROOT, rel))) continue;
  if (base === '.audit-terms.local') continue;
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const lines = text.split('\n');
  for (const [name, re] of rules) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const line = text.slice(0, m.index).split('\n').length;
      if (lines[line - 1]?.includes('audit-ignore')) continue; // deliberate fixture, e.g. a fake key in a redaction test
      findings.push(`${rel}:${line}: ${name}: ${m[0].slice(0, 60)}`);
    }
  }
}
if (findings.length) {
  console.error(`Privacy audit FAILED (${findings.length}):\n${findings.map((f) => '  ' + f).join('\n')}`);
  process.exit(1);
}
console.log(`Privacy audit passed (${listFiles().length} files, ${rules.length} rules${extra.length ? `, ${extra.length} local terms` : ''}).`);
