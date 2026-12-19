/**
 * Epic #709 Wave 4 — filter Knip unused files to platform src scope.
 */
import { VERTICAL_PRODUCT_PREFIXES } from '../measure-platform-loc.mjs';

/** @typedef {import('node:child_process').SpawnSyncReturns<string>} SpawnResult */

/**
 * @param {SpawnResult} spawnResult
 * @returns {Record<string, unknown>}
 */
export function parseKnipJsonReport(spawnResult) {
  const stdout = (spawnResult.stdout ?? '').trim();
  const stderr = spawnResult.stderr ?? '';
  const payload = stdout || stderr.trim();
  if (!payload) {
    throw new Error(
      `Knip did not return a JSON report (exit ${spawnResult.status ?? 'unknown'}). Run npm ci in the repo root if node_modules/knip is missing.`,
    );
  }
  try {
    return JSON.parse(payload);
  } catch {
    throw new Error(
      `Knip did not return a JSON report (exit ${spawnResult.status ?? 'unknown'}).\n${stderr}`,
    );
  }
}

/**
 * @param {string} relPosix
 * @param {readonly string[]} [verticalPrefixes]
 */
export function isPlatformSrc(relPosix, verticalPrefixes = VERTICAL_PRODUCT_PREFIXES) {
  const p = relPosix.replace(/\\/g, '/');
  if (!p.startsWith('src/')) return false;
  for (const pre of verticalPrefixes) {
    if (pre.startsWith('scripts/')) continue;
    if (p.startsWith(pre)) return false;
  }
  if (p.includes('/component-designer/')) return false;
  return true;
}

/**
 * @param {Record<string, unknown>} report
 * @param {readonly string[]} [verticalPrefixes]
 * @returns {string[]}
 */
export function listPlatformUnusedFiles(report, verticalPrefixes = VERTICAL_PRODUCT_PREFIXES) {
  const files = /** @type {string[] | undefined} */ (report.files);
  return (files ?? []).filter((f) => isPlatformSrc(f, verticalPrefixes)).sort();
}