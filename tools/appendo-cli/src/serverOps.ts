import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProductFile } from './products';
import { transportFor, type RunResult, type Transport } from './transport';
import { CliError } from './util';
import { writeMaintenancePage } from './maintenancePage';

export type ServerTarget = { product: ProductFile; root: string; host: string; transport: Transport };

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server');

/** Where `--via ssh` (and server setup/status/logs) goes for a product: its ssh target or the git target's ssh fallback. */
export function serverTarget(product: ProductFile, transport?: Transport): ServerTarget {
  if (!product.server) throw new CliError(`${product.id} has no "server" block in its product file.`);
  const t = product.target;
  const host = t.type === 'ssh' ? t.host : t.type === 'git-push' ? t.fallback?.host : undefined;
  if (!host) throw new CliError(`${product.id} has no ssh host (target.host or target.fallback.host).`);
  return { product, root: product.server.deployRoot, host, transport: transport ?? transportFor(host) };
}

export const scriptPath = (s: ServerTarget) => `${s.root}/server/appendo-server.sh`;

export function serverRun(s: ServerTarget, args: readonly string[]): RunResult {
  return s.transport.run(['bash', scriptPath(s), ...args], { env: { APPENDO_DEPLOY_ROOT: s.root } });
}

export function serverRunOrThrow(s: ServerTarget, args: readonly string[]): string {
  const r = serverRun(s, args);
  if (r.code !== 0) throw new CliError(`${s.transport.describe}: appendo-server.sh ${args[0]} failed (exit ${r.code})\n${r.stderr.trim().split('\n').slice(-15).join('\n')}`);
  return r.stdout.trim();
}

/** appendo-server.env: everything product-specific the server script needs. No secrets. */
export function serverEnvFile(product: ProductFile): string {
  const s = product.server!;
  const lines = {
    PRODUCT: product.id,
    SLOT_A_PORT: String(s.slotPorts.a),
    SLOT_B_PORT: String(s.slotPorts.b),
    APP_USER: s.appUser,
    SERVICE_MANAGER: s.serviceManager,
    PROXY: s.proxy,
    PERSISTENT: s.persistent.join(' '),
    GIT_REMOTE: s.gitRemote ?? '',
    ...(s.releaseKeys.length > 0 ? { RELEASE_PUBLIC_KEYS: s.releaseKeys.join(' ') } : {}),
    ...(s.nginxUpstream ? { NGINX_UPSTREAM: s.nginxUpstream.file, NGINX_UPSTREAM_FORMAT: s.nginxUpstream.format } : {}),
    ...(s.liveLink ? { LIVE_LINK: s.liveLink } : {}),
    ...(s.legacyUnits.length > 0 ? { LEGACY_UNITS: s.legacyUnits.join(' ') } : {}),
    ...(s.slotCopy.length > 0 ? { SLOT_COPY: s.slotCopy.join(' ') } : {}),
    ...(s.links.length > 0 ? { LINKS: s.links.map((l) => `${l.path}=${l.target}${l.ifExists ? '?' : ''}`).join(' ') } : {}),
    ...(product.packageOverlay ? { OVERLAY_DIR: product.packageOverlay.dir, OVERLAY_INTO: product.packageOverlay.into } : {}),
  };
  return `# Written by appendo server setup (issue #200). No secrets here.\n${Object.entries(lines).map(([k, v]) => `${k}='${v.replace(/'/g, '')}'`).join('\n')}\n`;
}

/** Copy the server script, its pages and appendo-server.env to the server (setup --apply and every ssh release). */
export function installServerFiles(s: ServerTarget, sourceDir = SERVER_DIR): void {
  for (const f of ['appendo-server.sh', 'nginx-maintenance.conf', 'nginx-api-exposure-http.conf', 'nginx-api-exposure.conf', 'default-data-source.cjs']) s.transport.upload(path.join(sourceDir, f), `${s.root}/server/${f}`);
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-env-')), 'appendo-server.env');
  const page = path.join(path.dirname(tmp), 'maintenance.html');
  writeMaintenancePage(page);
  s.transport.upload(page, `${s.root}/server/maintenance.html`);
  fs.writeFileSync(tmp, serverEnvFile(s.product));
  s.transport.upload(tmp, `${s.root}/appendo-server.env`);
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
}

/** True when the server script is installed. An ssh failure (exit 255) is an error, not "not set up". */
export function isServerScriptPresent(s: ServerTarget): boolean {
  const r = s.transport.run(['test', '-f', scriptPath(s)]);
  if (r.code === 255) throw new CliError(`${s.transport.describe}: cannot reach the server (${r.stderr.trim().split('\n').pop()})`);
  return r.code === 0;
}
