import { startServer } from './bootstrap';

if (process.env.APPENDO_SERVER_BUNDLE_SMOKE === '1') {
  // Module graph loaded (including every top-level require). Do not listen.
  console.log('[AppEndO] Server bundle loaded.');
} else {
  startServer().catch((error: unknown) => {
    const message = error instanceof Error ? error.stack || error.message : String(error);
    console.error('[AppEndO] Server failed to start:', message);
    process.exit(1);
  });
}
