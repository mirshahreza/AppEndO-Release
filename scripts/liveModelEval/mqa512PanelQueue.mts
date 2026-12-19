/**
 * MQA-15 prompt #9 — panel chat queue (immediate echo + second message while agent busy).
 * Requires dev server on PORT (default 1000) and admin login (default password admin123).
 *
 *   npx tsx scripts/liveModelEval/mqa512PanelQueue.mts
 */
import { chromium, type Page, type Route } from 'playwright';

const BASE = process.env.APP_URL ?? `http://127.0.0.1:${process.env.PORT ?? '1000'}`;
const ADMIN_PASSWORD = process.env.DEV_ADMIN_PASSWORD ?? 'admin123';

const loginCookies = async (): Promise<{ name: string; value: string }[]> => {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: 'admin', password: ADMIN_PASSWORD }),
  });
  const text = await response.text();
  if (!response.ok || !/success/i.test(text)) {
    throw new Error(`Login failed (${response.status}): ${text.slice(0, 200)}`);
  }
  const raw = response.headers.getSetCookie?.() ?? [];
  const header = raw.length > 0 ? raw.join(',') : response.headers.get('set-cookie') ?? '';
  const pairs = header.split(/,(?=\s*\w)/);
  const cookies: { name: string; value: string }[] = [];
  for (const part of pairs) {
    const segment = part.trim().split(';')[0];
    const eq = segment.indexOf('=');
    if (eq <= 0) continue;
    cookies.push({ name: segment.slice(0, eq), value: segment.slice(eq + 1) });
  }
  if (cookies.length === 0) throw new Error('No auth cookies from login');
  return cookies;
};

const installAgentMock = async (page: Page) => {
  let runCount = 0;
  await page.route('**/api/ai/agent/run', async (route: Route) => {
    runCount += 1;
    if (runCount === 1) {
      await new Promise((resolve) => { setTimeout(resolve, 12_000); });
    }
    const body = [
      'data: {"type":"thinking","status":"MQA mock agent"}\n\n',
      `data: {"type":"done","text":"mock turn ${runCount}","modelId":"mqa-mock","iterationCount":1}\n\n`,
    ].join('');
    await route.fulfill({
      status: 200,
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
      },
      body,
    });
  });
  return () => runCount;
};

const main = async () => {
  console.log(`[mqa512-panel-queue] Base URL: ${BASE}`);
  const authCookies = await loginCookies();

  const browser = await chromium.launch({
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    headless: true,
  });
  const context = await browser.newContext();
  await context.addCookies(authCookies.map((c) => ({
    ...c,
    domain: '127.0.0.1',
    path: '/',
  })));

  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('appendo:endo-open', 'true');
  });

  const getRunCount = await installAgentMock(page);

  await page.goto(`${BASE}/us/studio/server-functions/math/sum-two-numbers`, {
    waitUntil: 'domcontentloaded',
    timeout: 180_000,
  });

  const openEndo = page.getByRole('button', { name: /open endo/i });
  if (await openEndo.isVisible().catch(() => false)) {
    await openEndo.click();
  }

  const prompt = page.getByLabel('Chat prompt', { exact: false });
  await prompt.waitFor({ state: 'visible', timeout: 120_000 });

  const agentMode = page.getByRole('button', { name: /^agent$/i });
  if (await agentMode.isVisible().catch(() => false)) {
    await agentMode.click();
  }

  const first = 'MQA-15-9 first message while busy test';
  const second = 'MQA-15-9 second queued message';

  await prompt.fill(first);
  await page.getByRole('button', { name: /send message/i }).click();

  await page.getByRole('paragraph').filter({ hasText: first }).waitFor({ timeout: 15_000 });
  const queueSend = page.getByRole('button', { name: /queue message/i });
  await queueSend.waitFor({ state: 'visible', timeout: 25_000 });
  await prompt.fill(second);
  await queueSend.click();

  await page.getByRole('paragraph').filter({ hasText: second }).waitFor({ timeout: 5_000 });
  const placeholder = await prompt.getAttribute('placeholder');
  const queued = placeholder?.toLowerCase().includes('queued') ?? false;

  const pass = queued && getRunCount() >= 1;
  console.log(`[mqa512-panel-queue] placeholder=${placeholder ?? ''}`);
  console.log(`[mqa512-panel-queue] agent runs=${getRunCount()}`);
  console.log(`[mqa512-panel-queue] ${pass ? 'PASS' : 'FAIL'}`);

  await browser.close();
  process.exitCode = pass ? 0 : 1;
};

main().catch((error) => {
  console.error('[mqa512-panel-queue] failed', error);
  process.exitCode = 1;
});