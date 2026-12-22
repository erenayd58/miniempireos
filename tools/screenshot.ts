/**
 * Takes a screenshot of a page with the installed Chrome (GPU on, no browser download).
 * node tools/screenshot.ts <url> <output.png> [--size 1920x1080] [--wait ms] [--eval "js"] [--log]
 */
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values, positionals: [url, output] } = parseArgs({
  allowPositionals: true,
  options: { size: { type: 'string', default: '1600x1000' }, wait: { type: 'string', default: '1500' }, eval: { type: 'string' }, log: { type: 'boolean' } },
});
if (!url || !output) throw new Error('Usage: node tools/screenshot.ts <url> <output.png>');
const [width = 1600, height = 1000] = values.size.split('x').map(Number);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || values.log) console.log(`[${m.type()}]`, m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(Number(values.wait));
  if (values.eval) {
    console.log('eval:', JSON.stringify(await page.evaluate(values.eval)));
    await page.waitForTimeout(600);
  }
  await page.screenshot({ path: output });
} finally {
  await browser.close();
}
