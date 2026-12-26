import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { CliError } from './util';

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

export const packageManifestSchema = z.object({
  id: z.string().regex(ID),
  version: z.string().regex(SEMVER),
  public: z.boolean().default(false),
  platform: z.string().min(1),
  dependsOn: z.record(z.string(), z.string()).default({}),
  engine: z.string().min(1),
  schema: z.string().optional(),
  migrations: z.string().optional(),
  seeds: z.string().optional(),
  translations: z.string().optional(),
  assets: z.string().optional(),
  workers: z.array(z.string()).default([]),
  health: z.string().default('/api/ready'),
  /** Where the package's code lives today (repo-relative globs). Used by the boundary guard and change detection. */
  sources: z.array(z.string()).default([]),
  /** npm script that builds the package zip, when the package ships one. */
  pack: z.string().optional(),
  /** Repo-relative glob of the zip that `pack` writes; the newest match goes into the archive. */
  zip: z.string().optional(),
  /** Server vertical module id this package owns (`ServerVerticalModule.id`). */
  serverModule: z.string().optional(),
  /** Words that identify this package; a product that forbids it fails when they appear in its output. */
  forbiddenTerms: z.array(z.string().min(3)).default([]),
});
export type PackageManifest = z.infer<typeof packageManifestSchema>;

const sshTargetSchema = z.object({ type: z.literal('ssh'), host: z.string().min(1) });
const gitPushTargetSchema = z.object({
  type: z.literal('git-push'),
  repo: z.string().regex(/^[\w.-]+\/AppEndO-[A-Za-z][\w-]*-Built$/, 'git-push repo must be <owner>/AppEndO-<Product>-Built'),
  /** GitHub secret names in the Built repo: <prefix>_HOST, _SSH_USER, _SSH_PRIVATE_KEY, _ROOT, ... */
  secretPrefix: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  /** Minutes to wait for a workflow run to start before stopping with a clear message (never switches to ssh). */
  startTimeoutMin: z.number().positive().default(5),
  fallback: sshTargetSchema.optional(),
});
const sourceExportTargetSchema = z.object({
  type: z.literal('source-export'),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  /** Extra repo-relative globs left out of the public tree (private packages and other products are always left out). */
  exclude: z.array(z.string()).default([]),
  /** npm script built before the export so the trace guard also covers the build output (dist is scanned, not exported). */
  build: z.string().default('build:app'),
  /**
   * Checksummed SQL files (numbered changes, seeds) that must stay byte-identical in the private repo but carry a
   * forbidden word in a `--` comment. Only the public copy is changed: the word is removed from comment lines,
   * code lines are never touched (the trace guard still stops on any word left anywhere).
   */
  scrubSqlComments: z.array(z.string().regex(/^[\w./-]+\.sql$/)).default([]),
});
/** Delivery to an outside customer: defined in the product file, nothing is built for it yet. */
const deliveryTargetSchema = z.object({ type: z.literal('delivery') }).passthrough();

/** A repo-relative path without `..` (globs `*` allowed). */
const SAFE_REL = /^(?!.*(?:^|\/)\.\.(?:\/|$))[\w.*/-]+$/;

/** Picks committed files from `from` into `to` (see workspaceSync). */
const fileRuleSchema = z.object({
  from: z.string().regex(SAFE_REL),
  to: z.string().regex(SAFE_REL).default('.'),
  when: z.string().regex(SAFE_REL).optional(),
  paths: z.array(z.string().regex(SAFE_REL)).optional(),
  exclude: z.array(z.string().regex(/^[\w.-]+$/)).default([]),
  dirs: z.array(z.string().regex(SAFE_REL)).default([]),
});

export const productFileSchema = z.object({
  id: z.string().regex(ID),
  version: z.string().regex(SEMVER),
  /** Packages the product ships; the public platform edition ships none. */
  packages: z.array(z.string().regex(ID)),
  engine: z.string().default('sqlserver'),
  brand: z.string().optional(),
  /** Secret names only (values live on the server / outside the repo). */
  secrets: z.array(z.string().regex(/^[a-z0-9-]+$/)).default([]),
  etl: z.object({ source: z.string().min(1), command: z.string().min(1) }).optional(),
  forbid: z.array(z.string().regex(ID)).default([]),
  /** Other products (or `platform`) this one is released together with: `appendo release <that>` also releases this one. */
  follows: z.array(z.string()).default([]),
  target: z.discriminatedUnion('type', [gitPushTargetSchema, sourceExportTargetSchema, sshTargetSchema, deliveryTargetSchema]),
  server: z.object({
    deployRoot: z.string().regex(/^\/[\w./-]+$/),
    appUser: z.string().regex(/^[a-z_][a-z0-9_-]*$/),
    slotPorts: z.object({ a: z.number().int().positive(), b: z.number().int().positive() }),
    persistent: z.array(z.string()).default(['settings.json']),
    /**
     * Folders each slot keeps its own copy of, copied from the live slot on every release (without tmp/ and locks/),
     * like the old deploy-release.sh. The package overlay is merged into the new slot's copy, so the live slot never changes.
     */
    slotCopy: z.array(z.string().regex(SAFE_REL)).default([]),
    nginxSiteName: z.string().regex(/^[\w.-]+$/),
    /** `systemd` + `nginx` on a real server; `process` + `file` for a local test target. */
    serviceManager: z.enum(['systemd', 'process']).default('systemd'),
    proxy: z.enum(['nginx', 'file']).default('nginx'),
    /** ssh remote the server uses to fetch the Built repo (deploy key alias), e.g. git@github-private-vertical:owner/AppEndO-private-vertical-Built.git */
    gitRemote: z.string().optional(),
    /**
     * The nginx switch file and its form. `upstream` (default, /etc/nginx/conf.d/<product>-upstream.conf) writes a whole
     * `upstream <product>_app { … }` block; `server` writes one `server 127.0.0.1:<port>;` line that an existing
     * upstream block includes (a server set up before issue #200).
     */
    nginxUpstream: z.object({ file: z.string().regex(/^\/[\w./-]+$/), format: z.enum(['upstream', 'server']).default('upstream') }).optional(),
    /** Symlink that points at the live slot: read once to adopt a server set up before #200, moved on every switch. */
    liveLink: z.string().regex(/^\/[\w./-]+$/).optional(),
    /** Older single-app units that must not start at boot next to the slots; setup --apply disables them (never stops one). */
    /** Links made in every new slot, like the old deploy-release.sh: `path` -> `target` (relative); `ifExists`: only when the target exists. */
    links: z.array(z.object({ path: z.string().regex(SAFE_REL), target: z.string().regex(SAFE_REL), ifExists: z.boolean().default(false) })).default([]),
    /**
     * Public keys (Ed25519, SPKI DER base64) a release must be signed with; `appendo release-key new` prints one.
     * While the list is empty the server takes unsigned releases and warns (#327 D5).
     */
    releaseKeys: z.array(z.string().regex(/^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/)).default([]),
    legacyUnits: z.array(z.string().regex(/^[\w@.-]+\.service$/)).default([]),
  }).optional(),
  /**
   * Files a release copies from the repo into the server's live workspace (additive, never deletes), the way the
   * old deploy-release.sh did. A rule runs only when `when` exists under `from`; `paths` picks directories (`x/`),
   * files, or `dir/prefix-*` globs (default: everything); `exclude` drops directories with these names at any depth;
   * `dirs` are created in the live workspace even when empty.
   */
  workspaceSync: z.array(fileRuleSchema.extend({ when: z.string().regex(SAFE_REL) })).default([]),
  /** Committed repo files the app part of the archive carries (same rule shape; `when` optional), e.g. SQL the app reads. */
  appFiles: z.array(fileRuleSchema).default([]),
  /**
   * Precompiled package UI: `build` (a tsx script called with <out dir> <repo>) writes `dir` into the app at build time;
   * the server merges it into `into` of the new slot before it starts (runtimes copied, install states merged).
   */
  packageOverlay: z.object({
    build: z.string().regex(SAFE_REL),
    dir: z.string().regex(SAFE_REL).default('packages-storage-overlay'),
    into: z.string().regex(SAFE_REL).default('packages-storage'),
  }).optional(),
  /**
   * Extra steps of `release <product> <env> db`, after the numbered changes. Each is bundled from `entry` and runs on the
   * server only when `<optIn>=1` (environment or `<deployRoot>/persistent/opt-in.env`), against the new database only.
   */
  /**
   * Build from a sanitized copy of the tracked files instead of the repo, like the old Built-tree build: `private-vertical` leaves
   * out optional-product/optional-product paths and marked blocks (isVerticalProductExcludedVerticalRel / sanitizeVerticalProductSourceTree).
   */
  sourceSnapshot: z.enum(['private-vertical']).optional(),
  dbTasks: z.array(z.object({
    id: z.string().regex(/^[\w-]+$/),
    entry: z.string().regex(SAFE_REL),
    optIn: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  })).default([]),
});
export type ProductFile = z.infer<typeof productFileSchema>;

export type Catalog = { root: string; packages: Map<string, PackageManifest>; products: Map<string, ProductFile> };

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new CliError(`${file}: ${(error as Error).message}`);
  }
};

export function loadCatalog(root: string): Catalog {
  const packages = new Map<string, PackageManifest>();
  const pkgDir = path.join(root, 'packages');
  for (const name of fs.existsSync(pkgDir) ? fs.readdirSync(pkgDir).sort() : []) {
    const file = path.join(pkgDir, name, 'package.appendo.json');
    if (!fs.existsSync(file)) continue;
    const parsed = packageManifestSchema.safeParse(readJson(file));
    if (!parsed.success) throw new CliError(`packages/${name}/package.appendo.json: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    if (parsed.data.id !== name) throw new CliError(`packages/${name}/package.appendo.json: id "${parsed.data.id}" must match the folder name`);
    packages.set(name, parsed.data);
  }
  const products = new Map<string, ProductFile>();
  const prodDir = path.join(root, 'products');
  for (const name of fs.existsSync(prodDir) ? fs.readdirSync(prodDir).sort() : []) {
    if (!name.endsWith('.product.json')) continue;
    const parsed = productFileSchema.safeParse(readJson(path.join(prodDir, name)));
    if (!parsed.success) throw new CliError(`products/${name}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    if (`${parsed.data.id}.product.json` !== name) throw new CliError(`products/${name}: id "${parsed.data.id}" must match the file name`);
    products.set(parsed.data.id, parsed.data);
  }
  return { root, packages, products };
}

/** Packages in install order (dependencies first). Throws on a missing dependency or a cycle. */
export function packageOrder(catalog: Catalog, ids: readonly string[]): string[] {
  const out: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, chain: string[]) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') throw new CliError(`Package dependency cycle: ${[...chain, id].join(' -> ')}`);
    const manifest = catalog.packages.get(id);
    if (!manifest) throw new CliError(`Unknown package "${id}"${chain.length ? ` (needed by ${chain[chain.length - 1]})` : ''}`);
    state.set(id, 'visiting');
    for (const dep of Object.keys(manifest.dependsOn).sort()) visit(dep, [...chain, id]);
    state.set(id, 'done');
    out.push(id);
  };
  for (const id of ids) visit(id, []);
  return out;
}

/** Every rule a product file must meet. Returns problems; empty = valid. */
export function validateProduct(catalog: Catalog, product: ProductFile): string[] {
  const problems: string[] = [];
  for (const id of [...product.packages, ...product.forbid]) {
    if (!catalog.packages.has(id)) problems.push(`${product.id}: unknown package "${id}"`);
  }
  for (const id of product.packages) {
    if (product.forbid.includes(id)) problems.push(`${product.id}: "${id}" is both listed and forbidden`);
  }
  if (problems.length > 0) return problems;
  let ordered: string[] = [];
  try {
    ordered = packageOrder(catalog, product.packages);
  } catch (error) {
    return [`${product.id}: ${(error as Error).message}`];
  }
  for (const id of ordered) {
    if (!product.packages.includes(id)) problems.push(`${product.id}: package "${id}" is needed by another listed package but is not in "packages"`);
    if (product.forbid.includes(id)) problems.push(`${product.id}: forbidden package "${id}" is pulled in as a dependency`);
    const engine = catalog.packages.get(id)?.engine;
    if (engine && engine !== product.engine) problems.push(`${product.id}: package "${id}" uses ${engine}, product uses ${product.engine}`);
  }
  if (product.target.type === 'source-export') {
    for (const id of product.packages) {
      if (!catalog.packages.get(id)?.public) problems.push(`${product.id}: source-export may only list public packages; "${id}" is private`);
    }
    if (product.secrets.length > 0) problems.push(`${product.id}: a public product carries no secrets (licence keys must never leave)`);
    const missing = [...catalog.packages.values()].filter((p) => !p.public && !product.forbid.includes(p.id)).map((p) => p.id);
    if (missing.length > 0) problems.push(`${product.id}: source-export must forbid every private package; add ${missing.join(', ')}`);
  }
  if (product.target.type === 'git-push' && !product.server) problems.push(`${product.id}: git-push needs a "server" block (deploy root, slot ports)`);
  for (const f of product.follows) {
    if (f !== 'platform' && !catalog.products.has(f)) problems.push(`${product.id}: follows unknown product "${f}"`);
  }
  return problems;
}

export function validateCatalog(catalog: Catalog): string[] {
  const problems: string[] = [];
  for (const product of catalog.products.values()) problems.push(...validateProduct(catalog, product));
  try {
    packageOrder(catalog, [...catalog.packages.keys()]);
  } catch (error) {
    problems.push((error as Error).message);
  }
  return problems;
}

export function requireProduct(catalog: Catalog, id: string): ProductFile {
  const product = catalog.products.get(id);
  if (!product) throw new CliError(`No product "${id}". Known: ${[...catalog.products.keys()].join(', ') || 'none'}`);
  const problems = validateProduct(catalog, product);
  if (problems.length > 0) throw new CliError(problems.join('\n'));
  return product;
}

/** Products released together with `id` (its followers, transitively), `id` first. */
export function releaseGroup(catalog: Catalog, id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i += 1) {
    for (const p of catalog.products.values()) {
      if (p.follows.includes(out[i]) && !out.includes(p.id)) out.push(p.id);
    }
  }
  return out;
}

/** The terms a product's output must not contain: the forbiddenTerms of every package it forbids. */
export function forbiddenTermsFor(catalog: Catalog, product: ProductFile): { packageId: string; term: string }[] {
  return product.forbid.flatMap((id) => (catalog.packages.get(id)?.forbiddenTerms ?? []).map((term) => ({ packageId: id, term })));
}
