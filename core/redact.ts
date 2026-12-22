import path from 'node:path';

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(sk|pk|rk)[-_](ant|live|test|proj)?[-_]?[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{5,}\b/g,
  /\b[Bb]earer\s+[A-Za-z0-9._~+/=-]{12,}/g,
];
const KEY_VALUE = /(?<![\w-])([\w-]*(?:password|passwd|parola|[sş][iİ]fre|secret|token|api[-_]?key|credential)[\w-]*)(["']?\s*[:=]\s*)(["']?)[^\s"',;]{4,}\3/gi;
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi;

/** Masks secrets in text and caps its length. All free text written to the database passes through here. */
export function redact(text: string, max = 4000): string {
  let out = text;
  for (const p of SECRET_PATTERNS) out = out.replace(p, '[redacted]');
  out = out.replace(URL_CREDENTIALS, '$1[redacted]@').replace(KEY_VALUE, '$1$2[redacted]');
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** Recursively masks every string in an object. */
export function redactDeep<T>(value: T, max = 4000): T {
  if (typeof value === 'string') return redact(value, max) as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, max)) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v, max)])) as T;
  return value;
}

const SENSITIVE_FILE = /(^|[\\/])(\.env[^\\/]*|\.credentials[^\\/]*|id_(rsa|ed25519)[^\\/]*|[^\\/]*\.(env|pem|pfx|key))$/i;

/** Shows a file path relative to the project root; does not expose paths outside it. */
export function displayPath(file: string, root: string): string {
  if (SENSITIVE_FILE.test(file)) return '[sensitive file]';
  const rel = path.relative(root, path.resolve(root, file));
  return rel.startsWith('..') || path.isAbsolute(rel) ? '[outside project]' : rel.replaceAll('\\', '/');
}
