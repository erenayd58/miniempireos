import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { displayPath, redact } from '../core/redact.ts';

export interface FileView { path: string; content: string; size: number; truncated: boolean }
export class FileError extends Error {
  status: 403 | 404 | 415;
  constructor(status: 403 | 404 | 415, message: string) { super(message); this.status = status; }
}

const MAX_BYTES = 512 * 1024;
const OPEN_FOLDERS = /^(projects|company|docs)\//i;
/** In addition to the core/redact.ts list: every dotfile and dot-folder, key stores, databases and files named like credentials. */
const PRIVATE = /(^|\/)\.|(^|\/)node_modules\/|\.(p12|jks|keystore|kdbx|ppk|asc|gpg|db|sqlite3?)(-\w+)?$|(^|\/)[^/]*(credential|secret|service[-_]?account)[^/]*\.(json|ya?ml|toml|ini|txt|env|conf|cfg|xml|properties)$/i;
const denied = () => new FileError(403, 'This file cannot be shown in the UI.');

/** Reads a file only from allowed folders or the deliverables record. The check applies to both the requested path and the real path after links are resolved. */
export function readProjectFile(db: DatabaseSync, root: string, requested: string): FileView {
  // A colon denotes a drive or an alternate data stream on Windows.
  if (!requested || requested.length > 1000 || /[\0:]/.test(requested) || path.isAbsolute(requested)) throw denied();
  const realRoot = fs.realpathSync.native(root);
  const delivered = new Set((db.prepare('SELECT path FROM deliverables').all() as { path: string }[]).map((r) => r.path));
  for (const r of db.prepare('SELECT files FROM tasks').all() as { files: string }[]) for (const f of JSON.parse(r.files) as string[]) delivered.add(f);

  const check = (absolute: string): string => {
    const shown = displayPath(absolute, realRoot);
    if (shown.startsWith('[') || PRIVATE.test(shown) || !(OPEN_FOLDERS.test(shown) || delivered.has(shown))) throw denied();
    return shown;
  };
  const wanted = path.resolve(realRoot, requested);
  const shown = check(wanted);
  let real: string;
  try { real = fs.realpathSync.native(wanted); } catch { throw new FileError(404, 'File not found.'); }
  check(real);

  const fd = fs.openSync(real, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw new FileError(404, 'File not found.');
    const buffer = Buffer.alloc(Math.min(stat.size, MAX_BYTES));
    const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
    const bytes = buffer.subarray(0, read);
    if (bytes.includes(0)) throw new FileError(415, 'Only text files can be shown.');
    const truncated = stat.size > read;
    // Drop a trailing partial character from truncated text.
    const content = new TextDecoder().decode(bytes, { stream: truncated });
    return { path: shown, content: redact(content, Infinity), size: stat.size, truncated };
  } finally {
    fs.closeSync(fd);
  }
}
