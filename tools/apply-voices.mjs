// Writes tools/voices.json into each template's organization.json (the `voice` of every agent). Idempotent.
// build-templates.mjs regenerates four templates from scratch; run this afterwards. The venture-studio template is maintained by hand.
// Run: node tools/apply-voices.mjs
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const voices = JSON.parse(fs.readFileSync(path.join(here, 'voices.json'), 'utf8'));
for (const [template, byAgent] of Object.entries(voices)) {
  const file = path.join(here, '..', 'templates', template, 'organization.json');
  const org = JSON.parse(fs.readFileSync(file, 'utf8'));
  const missing = org.agents.filter((a) => !byAgent[a.id]).map((a) => a.id);
  if (missing.length) throw new Error(`${template}: no voice for ${missing.join(', ')}`);
  org.agents = org.agents.map((a) => {
    const { voice: _old, ...rest } = a;
    // keep the key order stable: the voice sits right after `authority`
    const out = {};
    for (const [k, v] of Object.entries(rest)) { out[k] = v; if (k === 'authority') out.voice = byAgent[a.id]; }
    return out;
  });
  fs.writeFileSync(file, `${JSON.stringify(org, null, 2)}\n`);
  console.log(template, org.agents.length, 'voices');
}
