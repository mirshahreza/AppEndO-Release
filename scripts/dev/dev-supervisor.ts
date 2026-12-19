#!/usr/bin/env tsx
/**
 * Starts the dev server and waits until GET /api/ready reports status ready.
 * One retry prints the failure and exits. It does not probe for a free port.
 */
const port = process.env.PORT?.trim() || '3000';
const readyUrl = `http://127.0.0.1:${port}/api/ready`;

async function waitUntilReady(deadlineMs: number): Promise<boolean> {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(readyUrl);
      if (response.ok) {
        const body = await response.json() as { status?: string };
        if (body.status === 'ready') return true;
      }
    } catch {
      // Server is still binding.
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return false;
}

async function main(): Promise<void> {
  const { spawn } = await import('node:child_process');
  const started = Date.now();
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/build-server-bundle.ts', '--watch'],
    { stdio: 'inherit', env: { ...process.env, PORT: port } },
  );
  const ready = await waitUntilReady(180_000);
  if (!ready) {
    console.error(`[dev] ${readyUrl} was not ready within 180s`);
    child.kill();
    process.exit(1);
  }
  console.log(`[dev] ready ${readyUrl} in ${Date.now() - started}ms`);
  await new Promise<void>((resolve) => {
    child.on('exit', () => resolve());
  });
}

void main();
