import { ensurePackageUiRuntime } from '../../core/packages/ensurePackageUiRuntime';
import { fetchFirst } from '../../shared/api/firstRequests';
import { importPackageUiModule } from '../../shared/packages/importPackageUiModule';

/**
 * No private vertical is compiled into the platform. An installed package that is a whole product
 * registers its client extension (portal, soft navigation, shell identity, Designer grid cells) from
 * its client boot module: a `ui_components` entry in the reserved slot `client-boot`. The client
 * runs every enabled package's boot module once, before the app renders (#163).
 */
export const installedClientVerticalIds: readonly string[] = [];

type ClientBootModule = { packageId: string; componentKey: string; url: string };

async function listClientBootModules(): Promise<ClientBootModule[]> {
  const response = await fetchFirst('/api/packages/client-boot-modules', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return [];
  const body = (await response.json()) as { modules?: ClientBootModule[] };
  return Array.isArray(body.modules) ? body.modules : [];
}

/** Runs each enabled package's client boot module. A module that fails is logged and skipped. */
export async function runPackageClientBootModules(): Promise<void> {
  let modules: ClientBootModule[];
  try {
    modules = await listClientBootModules();
  } catch (error) {
    console.error('Could not list package client boot modules.', error);
    return;
  }
  if (modules.length === 0) return;
  await ensurePackageUiRuntime();
  for (const bootModule of modules) {
    try {
      const loaded = await importPackageUiModule(bootModule.url);
      const register = loaded.default ?? loaded.register;
      if (typeof register !== 'function') {
        throw new Error('The client boot module has no default export function.');
      }
      await (register as () => unknown)();
    } catch (error) {
      console.error(`Package ${bootModule.packageId}: client boot module ${bootModule.componentKey} did not run.`, error);
    }
  }
}
