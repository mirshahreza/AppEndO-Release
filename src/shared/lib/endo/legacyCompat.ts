/**
 * #201 — compatibility for the AppEndoo → EndO rename.
 * New names win; the old APPENDOO_* names are still honoured when the new one is unset.
 */
export const ENDO_LEGACY_ENV_PREFIX = 'APPENDOO_';

export function readEndoEnv(name: string): string | undefined {
  const direct = process.env[name];
  if (direct !== undefined) return direct;
  if (name.startsWith('ENDO_')) {
    const suffix = name.slice('ENDO_'.length);
    const endopLegacy = process.env[`ENDOP_${suffix}`];
    if (endopLegacy !== undefined) return endopLegacy;
    return process.env[`${ENDO_LEGACY_ENV_PREFIX}${suffix}`];
  }
  return undefined;
}
