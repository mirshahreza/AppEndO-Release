import fs from 'node:fs';
import path from 'node:path';
import { generateCatalogKey, type CatalogPublicKey } from '../../../../src/core/packages/packageCatalogSignature';
import { TRUSTED_CATALOG_KEYS } from '../../../../src/core/packages/packageCatalogTrustedKeys';
import { compareSemver, isValidSemver } from '../../../../src/shared/lib/semver';
import { formatCatalogIssues, localizedTextSchema, type LocalizedText } from '../../../../src/shared/packages/packageCatalog';
import {
  defaultCatalogKeyFile,
  editCatalog,
  findCatalogFileProblems,
  readCatalogFolder,
  type CatalogDeps,
} from '../catalogRepo';
import { fetchReleaseTags, PLATFORM_TARBALL_REPO } from '../publishPlatform';
import { defaultReleaseKeyFile } from '../releaseSignature';
import { CliError, flagString, git, type Args } from '../util';

export type CatalogCommandDeps = CatalogDeps & { tags?: string[] };

function readTextFile(file: string): LocalizedText {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch {
    throw new CliError(`${file} is not a readable JSON file.`);
  }
  const parsed = localizedTextSchema.safeParse(raw);
  if (!parsed.success) throw new CliError(`${file} needs a text in en, fa and ar:\n- ${formatCatalogIssues(parsed.error).join('\n- ')}`);
  return parsed.data;
}

function isInsideGit(dir: string): boolean {
  let existing = dir;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  try {
    return git(existing, ['rev-parse', '--is-inside-work-tree']) === 'true';
  } catch {
    return false;
  }
}

function writeNewKey(args: Args, defaultFile: string, log: (line: string) => void): CatalogPublicKey {
  const file = path.resolve(flagString(args, 'out') ?? defaultFile);
  if (fs.existsSync(file)) throw new CliError(`${file} already exists. A key is never overwritten.`);
  if (isInsideGit(path.dirname(file))) throw new CliError('The private key must be outside every git repository.');
  const key = generateCatalogKey();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, key.privateKeyPem, { mode: 0o600, flag: 'wx' });
  log(`Private key: ${file}`);
  return key;
}

/** `appendo release-key new`: the key for release archives (#327 D5), apart from the catalog key. */
export function releaseKeyCommand(args: Args, env: NodeJS.ProcessEnv = process.env, log: (line: string) => void = console.log): number {
  if (args.positional[0] !== 'new') throw new CliError('Usage: appendo release-key new [--out <file>]');
  const key = writeNewKey(args, defaultReleaseKeyFile(env), log);
  log('Keep a copy in a safe place: a server that trusts this key takes no release without it.');
  log('Add this to server.releaseKeys in the product file, then run: appendo server setup <product> <env> --apply');
  log(`  "${key.publicKey}"`);
  return 0;
}

function newKey(args: Args, env: NodeJS.ProcessEnv, log: (line: string) => void): number {
  const key = writeNewKey(args, defaultCatalogKeyFile(env), log);
  log('Keep a copy in a safe place: without it no later catalog can be published to servers that trust this key.');
  log('Add this entry to src/core/packages/packageCatalogTrustedKeys.ts and release the platform:');
  log(`  { keyId: '${key.keyId}', publicKey: '${key.publicKey}' },`);
  return 0;
}

export async function setCatalogPlatform(
  args: Args,
  version: string,
  deps: CatalogDeps,
): Promise<void> {
  const notesFile = flagString(args, 'notes');
  const notes = notesFile ? readTextFile(notesFile) : undefined;
  await editCatalog(args, deps, async ({ catalog, now }) => {
    if (catalog.platform && compareSemver(version, catalog.platform.version) < 0) {
      throw new CliError(`The catalog already names platform ${catalog.platform.version}; ${version} is older.`);
    }
    const releasedAt = catalog.platform?.version === version ? catalog.platform.releasedAt : now;
    return {
      catalog: {
        ...catalog,
        platform: {
          version,
          releasedAt,
          url: `https://github.com/${PLATFORM_TARBALL_REPO}/releases/tag/v${version}`,
          security: args.flags.security === true,
          ...(notes ? { notes } : {}),
        },
      },
      message: `Platform ${version}`,
    };
  });
}

function verify(args: Args, trusted: readonly CatalogPublicKey[], log: (line: string) => void): number {
  const dir = args.positional[1];
  if (!dir) throw new CliError('Usage: appendo catalog verify <folder>');
  const catalog = readCatalogFolder(path.resolve(dir), trusted);
  if (!catalog) throw new CliError(`No catalog in ${dir}.`);
  const problems = findCatalogFileProblems(path.resolve(dir), catalog);
  if (problems.length > 0) throw new CliError(`The catalog is signed, but its files are wrong:\n- ${problems.join('\n- ')}`);
  log(`OK catalog ${catalog.sequence}: platform ${catalog.platform?.version ?? 'none'}, ${catalog.packages.length} package(s).`);
  return 0;
}

export async function catalogCommand(args: Args, deps: CatalogCommandDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  const [action, first, second] = args.positional;
  if (action === 'new-key') return newKey(args, env, log);
  if (action === 'verify') return verify(args, deps.trustedKeys ?? TRUSTED_CATALOG_KEYS, log);
  if (action === 'platform') {
    if (!first || !isValidSemver(first)) throw new CliError('Usage: appendo catalog platform <X.Y.Z> [--notes <file>] [--security] [--push]');
    const tags = deps.tags ?? await fetchReleaseTags(PLATFORM_TARBALL_REPO, env[flagString(args, 'token-env') ?? 'GITHUB_TOKEN']);
    if (!tags.includes(`v${first}`)) throw new CliError(`Platform ${first} is not released on ${PLATFORM_TARBALL_REPO}.`);
    await setCatalogPlatform(args, first, deps);
    return 0;
  }
  if (action === 'withdraw') {
    const reasonFile = flagString(args, 'reason');
    if (!first || !second || !reasonFile) throw new CliError('Usage: appendo catalog withdraw <package> <version> --reason <file with en/fa/ar> [--push]');
    const reason = readTextFile(reasonFile);
    await editCatalog(args, deps, async ({ catalog, now }) => {
      if (!catalog.packages.find((item) => item.id === first)?.versions.some((item) => item.version === second)) {
        throw new CliError(`${first} ${second} is not in the catalog.`);
      }
      return {
        catalog: {
          ...catalog,
          packages: catalog.packages.map((item) => (item.id !== first ? item : {
            ...item,
            versions: item.versions.map((entry) => (entry.version === second ? { ...entry, withdrawn: { at: now, reason } } : entry)),
          })),
        },
        message: `Withdraw ${first} ${second}`,
      };
    });
    return 0;
  }
  throw new CliError('Usage: appendo catalog <new-key|platform|withdraw|verify>');
}
