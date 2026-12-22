/**
 * Records an animated GIF of a page (used for the README, always in demo mode so no real data is shown).
 * node tools/record-gif.mjs <url> <out.gif> [--size 1000x620] [--frames 40] [--every 250] [--wait 8000] [--click "text"]...
 * Needs a locally installed Chrome (like tools/screenshot.ts).
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import gifenc from 'gifenc';
import pngjs from 'pngjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const { PNG } = pngjs;

const { values, positionals: [url, out] } = parseArgs({
  allowPositionals: true,
  options: { size: { type: 'string', default: '1000x620' }, frames: { type: 'string', default: '40' }, every: { type: 'string', default: '250' }, wait: { type: 'string', default: '8000' }, click: { type: 'string', multiple: true } },
});
if (!url || !out) throw new Error('Usage: node tools/record-gif.mjs <url> <out.gif>');
const [width, height] = values.size.split('x').map(Number);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(Number(values.wait));
  for (const label of values.click ?? []) { await page.getByText(label, { exact: true }).first().click(); await page.waitForTimeout(300); }
  const gif = GIFEncoder();
  for (let i = 0; i < Number(values.frames); i++) {
    const png = PNG.sync.read(await page.screenshot());
    const palette = quantize(png.data, 256);
    gif.writeFrame(applyPalette(png.data, palette), width, height, { palette, delay: Number(values.every) });
    await page.waitForTimeout(Number(values.every));
  }
  gif.finish();
  fs.writeFileSync(out, gif.bytes());
  console.log(`${out}: ${(gif.bytes().length / 1e6).toFixed(1)} MB`);
} finally {
  await browser.close();
}
