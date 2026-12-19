/**
 * Close every control-plane pool a CLI script may have opened, so the process
 * exits when its work is done. Closing a pool that was never opened is a no-op.
 */
import { closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

export async function closeControlPlaneScriptPools(): Promise<void> {
  await closeControlPlaneSequelize().catch(() => undefined);
}
