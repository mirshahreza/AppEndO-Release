/** Platform repo: vertical-product release pull is not available in this tree. */

export type PullVerticalProductReleaseResult = {
  action: 'skipped';
  restart: false;
};

export async function pullVerticalProductReleaseIfConfigured(
  _options?: unknown,
): Promise<PullVerticalProductReleaseResult> {
  return { action: 'skipped', restart: false };
}

export function reexecCurrentProcess(_env: NodeJS.ProcessEnv): void {
  // no-op
}