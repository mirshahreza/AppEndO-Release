/**
 * The folder behind the public package catalog (#290): `catalog.json`, its signature, the ZIPs and
 * the images. It is a git repository of its own, or any local folder with `--dest`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  catalogPublicKeyOf,
  openSignedCatalog,
  signCatalog,
  type CatalogPublicKey,
} from '../../../src/core/packages/packageCatalogSignature';
import { TRUSTED_CATALOG_KEYS } from '../../../src/core/packages/packageCatalogTrustedKeys';
import {
  emptyPackageCatalog,
  PACKAGE_CATALOG_FILE,
  PACKAGE_CATALOG_SIGNATURE_FILE,
  parsePackageCatalog,
  type PackageCatalog,
} from '../../../src/shared/packages/packageCatalog';
import { authorEnv, gitEnvWithToken, resolveGitAuthor, runGit } from './publicExport';
import { fileSha256 } from './publishPlatform';
import { appendoHome, CliError, flagString, type Args } from './util';

export const PUBLIC_PACKAGES_REPO = 'mirshahreza/AppEndO-Packages';
const PUBLIC_PACKAGES_BRANCH = 'main';

export type CatalogDeps = {
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  now?: () => Date;
  /** Keys the released platform trusts; tests pass their own. */
  trustedKeys?: readonly CatalogPublicKey[];
  /** Address to clone instead of github.com; tests pass a local bare repository. */
  remote?: string;
};

export type CatalogSigner = { privateKeyPems: string[]; publicKeys: CatalogPublicKey[] };

export const defaultCatalogKeyFile = (env: NodeJS.ProcessEnv): string =>
  path.join(appendoHome(env), 'keys', 'catalog.pem');

export function catalogKeyFiles(env: NodeJS.ProcessEnv): string[] {
  const listed = env.APPENDO_CATALOG_KEY?.trim();
  return listed ? listed.split(path.delimiter).map((item) => item.trim()).filter(Boolean) : [defaultCatalogKeyFile(env)];
}

export const hasCatalogKey = (env: NodeJS.ProcessEnv): boolean => catalogKeyFiles(env).every((file) => fs.existsSync(file));

/** `APPENDO_CATALOG_KEY` names the private key file; two files sign with both during a key change. */
export function readCatalogSigner(env: NodeJS.ProcessEnv): CatalogSigner {
  const privateKeyPems = catalogKeyFiles(env).map((file) => {
    if (!fs.existsSync(file)) {
      throw new CliError(`No catalog signing key at ${file}. Create one with "appendo catalog new-key", or set APPENDO_CATALOG_KEY to its file.`);
    }
    return fs.readFileSync(file, 'utf8');
  });
  return { privateKeyPems, publicKeys: privateKeyPems.map(catalogPublicKeyOf) };
}

/** A folder without a catalog starts an empty one; a folder with half of it is refused. */
export function readCatalogFolder(dir: string, trustedKeys: readonly CatalogPublicKey[]): PackageCatalog | null {
  const catalogPath = path.join(dir, PACKAGE_CATALOG_FILE);
  const signaturePath = path.join(dir, PACKAGE_CATALOG_SIGNATURE_FILE);
  const present = [catalogPath, signaturePath].filter((file) => fs.existsSync(file)).length;
  if (present === 0) return null;
  if (present === 1) throw new CliError('The catalog or its signature is missing. Nothing was changed.');
  const opened = openSignedCatalog(fs.readFileSync(catalogPath), fs.readFileSync(signaturePath, 'utf8'), trustedKeys);
  if (!opened.ok) throw new CliError(`The published catalog is refused: ${opened.errors.join(' ')}`);
  return opened.catalog;
}

/** Every file the catalog names must be in the folder, unchanged. */
export function findCatalogFileProblems(dir: string, catalog: PackageCatalog): string[] {
  const named = catalog.packages.flatMap((item) => [
    item.icon,
    ...item.screenshots,
    ...item.versions.map((entry) => ({ path: entry.file, sha256: entry.sha256 })),
  ]);
  return named.flatMap((file) => {
    const abs = path.join(dir, file.path);
    if (!fs.existsSync(abs)) return [`${file.path} is missing.`];
    return fileSha256(abs) === file.sha256 ? [] : [`${file.path} is not the file in the catalog.`];
  });
}

/** Signs and writes the next catalog, then reads it back the way a server does. */
export function writeCatalogFolder(dir: string, draft: PackageCatalog, signer: CatalogSigner): PackageCatalog {
  const parsed = parsePackageCatalog(draft);
  if (!parsed.ok) throw new CliError(`The catalog would be invalid:\n- ${parsed.errors.join('\n- ')}`);
  const problems = findCatalogFileProblems(dir, parsed.catalog);
  if (problems.length > 0) throw new CliError(`Files of the catalog are wrong:\n- ${problems.join('\n- ')}`);
  const bytes = Buffer.from(`${JSON.stringify(parsed.catalog, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, PACKAGE_CATALOG_FILE), bytes);
  fs.writeFileSync(
    path.join(dir, PACKAGE_CATALOG_SIGNATURE_FILE),
    `${JSON.stringify(signCatalog(bytes, signer.privateKeyPems), null, 2)}\n`,
  );
  // Git must not change line endings: the signature is over the exact bytes.
  fs.writeFileSync(path.join(dir, '.gitattributes'), '* -text\n');
  const written = readCatalogFolder(dir, signer.publicKeys);
  if (!written) throw new CliError('The catalog was not written.');
  return written;
}

export type CatalogEdit = (context: { dir: string; catalog: PackageCatalog; now: string }) => Promise<{
  catalog: PackageCatalog;
  message: string;
}>;

/**
 * Opens the catalog, applies one edit, signs it and publishes it. Without `--push` nothing leaves this
 * machine. `--dest <dir>` works on a local folder (a trial, or an organization's own catalog).
 */
export async function editCatalog(args: Args, deps: CatalogDeps, edit: CatalogEdit): Promise<'pushed' | 'written' | 'prepared'> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  const signer = readCatalogSigner(env);
  const trusted = deps.trustedKeys ?? TRUSTED_CATALOG_KEYS;
  const readable = [...trusted, ...signer.publicKeys];
  const now = (deps.now?.() ?? new Date()).toISOString();
  const push = args.flags.push === true;
  const dest = flagString(args, 'dest');
  if (dest && push) throw new CliError('--dest writes to a local folder; it cannot be used with --push.');

  const apply = async (dir: string): Promise<{ catalog: PackageCatalog; message: string }> => {
    const current = readCatalogFolder(dir, readable);
    const edited = await edit({ dir, catalog: current ?? emptyPackageCatalog(), now });
    const catalog = writeCatalogFolder(dir, {
      ...edited.catalog,
      sequence: current ? current.sequence + 1 : 1,
      publishedAt: now,
    }, signer);
    return { catalog, message: edited.message };
  };

  if (dest) {
    const dir = path.resolve(dest);
    fs.mkdirSync(dir, { recursive: true });
    const { catalog } = await apply(dir);
    log(`Catalog ${catalog.sequence} written to ${dir}.`);
    return 'written';
  }

  if (push && !signer.publicKeys.some((key) => trusted.some((item) => item.keyId === key.keyId))) {
    throw new CliError('The platform does not trust this signing key, so every server would refuse the catalog. Add its public key to src/core/packages/packageCatalogTrustedKeys.ts first.');
  }
  const repo = flagString(args, 'repo') ?? PUBLIC_PACKAGES_REPO;
  const remote = deps.remote ?? `https://github.com/${repo}.git`;
  const tokenEnv = flagString(args, 'token-env') ?? 'GITHUB_TOKEN';
  const author = resolveGitAuthor(process.cwd(), flagString(args, 'author'));
  const gitEnv = authorEnv(gitEnvWithToken(env, tokenEnv), author);
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-catalog-'));
  try {
    const dir = path.join(parent, 'repo');
    runGit(parent, ['-c', 'core.autocrlf=false', 'clone', '-q', '--depth', '1', remote, dir], gitEnv);
    const { catalog, message } = await apply(dir);
    if (!push) {
      log(`Catalog ${catalog.sequence} is ready. Nothing was published: add --push to publish it to ${repo}.`);
      return 'prepared';
    }
    runGit(dir, ['add', '-A'], gitEnv);
    runGit(dir, ['commit', '-q', '-m', message], gitEnv);
    // Never forced: when someone else published in between, this fails and nothing changes.
    runGit(dir, ['push', '-q', 'origin', `HEAD:refs/heads/${PUBLIC_PACKAGES_BRANCH}`], gitEnv);
    log(`Published catalog ${catalog.sequence} to ${repo}.`);
    return 'pushed';
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
}
