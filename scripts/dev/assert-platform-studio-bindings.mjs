/**
 * Dev check: studio mount bindings are present in platform runtime config.
 * Run: npx tsx --import ./scripts/tsx-css-register.mjs scripts/dev/assert-platform-studio-bindings.mjs
 */
import { loadPlatformRuntimeConfig } from '../../src/server/services/platform/platformRuntimeConfig.service.ts';

const config = await loadPlatformRuntimeConfig();
const studioBindings = config.bindings.filter((b) => b.mountId === 'studio' && b.enabled);
const required = ['sql-console', 'users', 'dashboard', 'idea-foundry', 'data-studio'];

const missing = required.filter(
  (pageKey) => !studioBindings.some((b) => b.pageKey === pageKey),
);

if (missing.length > 0) {
  console.error('Missing studio bindings:', missing.join(', '));
  console.error(`studio binding count=${studioBindings.length}`);
  process.exit(1);
}

console.log(`OK: studio bindings=${studioBindings.length}; sample page keys present.`);