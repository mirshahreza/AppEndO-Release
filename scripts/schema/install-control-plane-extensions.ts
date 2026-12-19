/**
 * Canonical upgrade for the control-plane extension schema (Sequelize features + optional private-vertical).
 *
 *   npm run schema:install-extensions
 *   npm run schema:install-extensions -- --vertical
 *   npm run schema:install-extensions -- --force
 *   npm run schema:install-extensions -- --ensure-schema
 */
import { installControlPlaneExtensionSchema } from '../../src/server/db/installControlPlaneExtensionSchema';
import { closeControlPlaneScriptPools } from '../lib/closeControlPlaneScriptPools';

const args = new Set(process.argv.slice(2).filter((a) => a !== '--'));

const vertical = args.has('--vertical');
const force = args.has('--force');
const ensureSchema = args.has('--ensure-schema');

const main = async (): Promise<void> => {
  const { steps } = await installControlPlaneExtensionSchema({ vertical, force, ensureSchema });
  console.log('[schema:install-extensions] Done.');
  for (const step of steps) {
    console.log(`  ${step.layerId}: ${step.detail}`);
  }
};

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[schema:install-extensions] failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    // An open Sequelize pool keeps the process alive.
    await closeControlPlaneScriptPools();
  });
