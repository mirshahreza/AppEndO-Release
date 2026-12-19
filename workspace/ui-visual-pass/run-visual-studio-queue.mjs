/**
 * Full studio visual capture queue (capture-only; critic is agent-driven).
 * Usage: node workspace/ui-visual-pass/run-visual-studio-queue.mjs
 * Env: CAPTURE_PACKAGES=1 to include installed package routes
 */
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  appendLog,
  assertClean,
  collect,
  launchOptions,
  loadProgress,
  loginViaApi,
  resetHits,
  saveProgress,
  DEFAULT_BASE,
  DEFAULT_CULTURE,
} from '../qa-runners/lib.mjs';
import { studioRoutesForCapture } from '../qa-runners/studio-routes.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(__dirname, 'screenshots');
const PROGRESS = join(__dirname, 'progress.json');
const LOG = join(__dirname, 'run.log');
const BASE = process.env.APPENDO_URL ?? DEFAULT_BASE;
const CULTURE = process.env.VISUAL_CULTURE ?? DEFAULT_CULTURE;
const routes = studioRoutesForCapture({ packages: process.env.CAPTURE_PACKAGES === '1' });

if (!existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });

const progress = loadProgress(PROGRESS);
const browser = await chromium.launch(launchOptions());
const context = await browser.newContext();
await loginViaApi(context, BASE);
const page = await context.newPage();
const hits = collect(page);

for (const route of routes) {
  const slug = route.replace(/\//g, '-').replace(/^-/, '') || 'root';
  const key = `visual:${slug}:desktop`;
  if (progress.done[key]?.status === 'PASS') continue;
  resetHits(hits);
  const res = await page.goto(`${BASE}/${CULTURE}${route}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(2500);
  if (res && res.status() === 404) {
    progress.done[key] = { status: 'skip', reason: '404' };
    saveProgress(PROGRESS, progress);
    appendLog(LOG, `skip ${key} 404`);
    continue;
  }
  try {
    assertClean(hits, await page.locator('body').innerText());
    const file = join(SHOTS, `visual-${slug}-desktop.png`);
    await page.screenshot({ path: file, fullPage: true });
    progress.done[key] = { status: 'PASS', file };
    appendLog(LOG, `PASS ${key}`);
  } catch (err) {
    progress.done[key] = { status: 'FAIL', error: String(err.message) };
    progress.fails.push({ key, error: String(err.message) });
    appendLog(LOG, `FAIL ${key} ${err.message}`);
  }
  saveProgress(PROGRESS, progress);
}

await browser.close();
appendLog(LOG, `Done studio visual queue. fails=${progress.fails.length}`);
