import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tr } from '../web/src/i18n/tr.ts';

const root = path.join(import.meta.dirname, '..', 'web', 'src');
const files: string[] = [];
(function walk(dir: string) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'i18n') walk(p); } else if (/\.tsx?$/.test(e.name)) files.push(p);
  }
})(root);

/** Every literal passed to t(...) or tn(n, one, other). */
function used(): Set<string> {
  const out = new Set<string>();
  const lit = String.raw`(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|\x60((?:[^\x60\\$]|\\.)*)\x60)`;
  const single = new RegExp(String.raw`(?<![\w.])t\(\s*${lit}`, 'g');
  const plural = new RegExp(String.raw`(?<![\w.])tn\([^,]+,\s*${lit}\s*,\s*${lit}`, 'g');
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(single)) out.add((m[1] ?? m[2] ?? m[3])!.replace(/\\(['"])/g, '$1'));
    for (const m of text.matchAll(plural)) for (const g of [1, 2, 3, 4, 5, 6]) if (m[g] !== undefined) out.add(m[g]!.replace(/\\(['"])/g, '$1'));
  }
  return out;
}

describe('i18n', () => {
  it('has a Turkish entry for every English source text and no stale entries', () => {
    const keys = used();
    expect([...keys].filter((k) => !(k in tr)).sort()).toEqual([]);
    expect(Object.keys(tr).filter((k) => !keys.has(k)).sort()).toEqual([]);
  });
  it('keeps placeholders identical in both languages', () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    for (const [en, tur] of Object.entries(tr)) expect(ph(tur), en).toBe(ph(en));
  });
});
