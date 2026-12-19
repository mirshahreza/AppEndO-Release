import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CliError } from './util';

const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(TOOL_DIR, '..', '..');
const TEMPLATE = path.join(TOOL_DIR, 'server', 'maintenance.html');
const PACKS_DIR = path.join('src', 'core', 'system-extensions', 'culture-packs');
const PLACEHOLDER = '__APPENDO_MAINTENANCE_TEXTS__';

/** Cultures the maintenance page serves, in fallback order. */
export const MAINTENANCE_CULTURES = ['us', 'ir', 'iq'] as const;
export const MAINTENANCE_KEYS = ['maintenance.title', 'maintenance.message', 'maintenance.autoReload'] as const;

type MaintenanceText = { title: string; message: string; autoReload: string };

function readKey(bundleSource: string, key: string): string | undefined {
  const escaped = key.replace(/\./g, '\\.');
  const match = new RegExp(`^\\s*'${escaped}':\\s*"((?:[^"\\\\]|\\\\.)*)",?\\s*$`, 'm').exec(bundleSource);
  return match ? JSON.parse(`"${match[1]}"`) as string : undefined;
}

/** The maintenance.* texts per culture, read from the culture pack bundles (issue #312). */
export function maintenanceTexts(repoRoot = REPO_ROOT): Record<string, MaintenanceText> {
  const out: Record<string, MaintenanceText> = {};
  for (const culture of MAINTENANCE_CULTURES) {
    const bundle = path.join(repoRoot, PACKS_DIR, culture, 'bundle.ts');
    if (!fs.existsSync(bundle)) continue;
    const source = fs.readFileSync(bundle, 'utf8');
    const [title, message, autoReload] = MAINTENANCE_KEYS.map((key) => readKey(source, key));
    if (!title || !message || !autoReload) {
      throw new CliError(`culture pack ${culture} is missing one of ${MAINTENANCE_KEYS.join(', ')}`);
    }
    out[culture] = { title, message, autoReload };
  }
  if (Object.keys(out).length === 0) throw new CliError('no culture pack has the maintenance texts');
  return out;
}

/** The maintenance page with its texts filled in: one culture shown at a time, picked by the URL. */
export function renderMaintenancePage(repoRoot = REPO_ROOT): string {
  const template = fs.readFileSync(TEMPLATE, 'utf8');
  if (!template.includes(PLACEHOLDER)) throw new CliError('maintenance.html has no texts placeholder');
  const json = JSON.stringify(maintenanceTexts(repoRoot)).replace(/</g, '\\u003c');
  return template.replace(PLACEHOLDER, json);
}

/** Writes the rendered page to `dest` (the release stage or a temp file for upload). */
export function writeMaintenancePage(dest: string, repoRoot = REPO_ROOT): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, renderMaintenancePage(repoRoot));
}
