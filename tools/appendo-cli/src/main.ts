#!/usr/bin/env tsx
/**
 * `appendo` — one tool for every product (no product-specific code; product differences live in
 * products/<id>.product.json). Run as `npm run appendo -- <command>`.
 */
import { CliError, parseArgs } from './util';

const VALUE_FLAGS = ['owner', 'database', 'settings', 'script-deadline-min', 'via', 'env', 'timeout-min', 'run', 'lines', 'out', 'port', 'sql-host', 'dist', 'server', 'version', 'ssh-source', 'dest', 'source', 'branch', 'token-env', 'release-ref', 'author', 'repair-history', 'repo', 'platform-version', 'release-commit', 'notes', 'reason'];

const KNOWN_FLAGS = new Set([
  ...VALUE_FLAGS,
  'yes', 'guards-only', 'plan', 'contract', 'maintenance', 'resume', 'cancel-git-runs', 'run-local', 'no-run-local',
  'all', 'apply', 'push', 'dry-run', 'confirm-main', 'confirm-force', 'main', 'publish', 'json', 'run-checks',
  'skip-build', 'take-over', 'no-start', 'force-new', 'pack-only', 'initial-setup', 'security',
]);

const HELP = `appendo <command>

  dev <product>        start this worktree's instance on the chat slot port (APPENDO_CHAT_SLOT)
  ps                   instances on this machine (product, version, port, database, health)
  gc [--yes]           leftover scripts and database connections; closes them only with --yes
  products             product files, packages in install order, targets (fails if any file is invalid)
  new product <name>   package folder, manifest and product file for a new product
  check [--guards-only] ci:local + product guards, recorded for this commit (release needs it)
  build <product>      build the release archive only (no version commit), to look at it
  sync-package <name|--all> --initial-setup [--main] [--dry-run] [--platform-version X.Y.Z]
                       [--token-env NAME] [--author "Name <email>"]
                       One-time package setup. Without --initial-setup the command refuses.
                       Commits the package tree on each existing branch tip and pushes
                       without force. A branch that already depends on @appendo/platform
                       from AppEndO-Release is left unchanged. sync-all does not call this.
                       --repair-history branch=oldsha or package/branch=oldsha, or a JSON file,
                       reparents the current tip onto that sha. It force-pushes with lease only
                       with --confirm-force, and only when the remote tip tree matches the staged tree.
  publish-platform --repo mirshahreza/AppEndO-Release [--version X.Y.Z] [--dry-run]
                       [--pack-only] [--source <dir>] [--out <file>] [--token-env NAME]
                       [--release-ref origin/main] [--release-commit SHA]
                       pack @appendo/platform from a worktree of --release-ref and upload it
                       as a GitHub Release asset. The next patch after the latest vX.Y.Z tag
                       is the default version. An identical asset is skipped.
                       With a catalog signing key on this machine it also names the version in the package catalog
                       (--notes <file with en/fa/ar>, --security).
  publish-package <package repo folder> [--push | --dest <dir>] [--repo owner/name] [--token-env NAME]
                       pack a public package, test a fresh install and the update from its last public version
                       on throwaway databases (MSSQL_SA_PASSWORD), and add it to the signed package catalog.
                       Without --push nothing is published. --dest writes the catalog to a local folder.
                       The package needs market/listing.json and "public": true in package-repos.json.
  catalog new-key [--out <file>]            make the signing key (outside git) and print its public key
  catalog platform <X.Y.Z> [--notes <file>] [--security] [--push | --dest <dir>]
                       name the latest platform version in the catalog
  catalog withdraw <package> <version> --reason <file> [--push | --dest <dir>]
                       mark a version as withdrawn; it stays listed with its reason
  catalog verify <folder>                   check the signature and every file of a catalog folder
  sync-all [--confirm-main] [--dry-run] [--token-env NAME] [--release-ref origin/main]
                       Updates only AppEndO-Release: export-public to Release main, then
                       publish-platform with the next version tag and tarball.
                       Does not push to package repos and does not change their
                       @appendo/platform pins. Exit code is non-zero when Release fails.
  release-part platform [--run-checks]
                       dry-run plan for one part: three-part version, tag vX.Y.Z, that part's checks only.
                       Platform checklist includes sync-all and export-public. Does not create a tag or a GitHub Release.
                       Versions are not approved.
  release-key new [--out <file>]            make the key that signs releases (outside git) and print its public key
  release <product|platform> <env> [db|app] [--plan] [--yes] [--contract] [--maintenance]
          [--via ssh] [--resume] [--cancel-git-runs] [--run-local | --no-run-local]
                       plan, then build, deliver, db, app; after an app release it asks
                       "Run the released version locally?" (default no; --run-local = yes)
  release --all <env>  every product, in dependency order
  run-release <product> [version] [--env prod] [--port n] [--database name] [--sql-host host]
                       run the released archive on this machine: local dev database AppEnd,
                       production mode, own port (4100-4199), jobs/scheduler/SMS/email off
  stop-release <product>  stop that local run (only that process)
  status <product> <env>          slots, versions, health and last runs on the server (read-only)
  logs <product> <env> [--lines n] the live slot's log (read-only)
  server setup <product> <env> [--apply]  server folders, units, switch, maintenance (plan without --apply)
  etl <product> [args] the ETL named in the product file (private-vertical: vertical:etl:all), into this worktree's
                       instance database; every arg after the product is passed on as typed,
                       e.g. appendo etl private-vertical --first-time
  hooks install        pre-commit secret scan for this clone
  deploy-dist <product> --dist <dir> --server <dir> [--version v] [--apply] [--ssh-source <dir>]
                       place an already-built Dist release on a local server directory.
                       Without --apply, print the plan only. Does not rebuild or deploy remotely.
  export-public [--dry-run] [--push] [--release-ref origin/main] [--branch name]
                       [--confirm-main] [--token-env NAME] [--source <dir>] [--dest <dir>]
                       rebuild mirshahreza/AppEndO-Release from a worktree of --release-ref
                       (default origin/main, fetched first). The commit message contains that sha.
                       --source overrides the worktree. Default branch is release-from-platform.
                       main needs --branch main --confirm-main.
                       --dry-run prints the file count and the diff against that branch.
                       --push commits on that branch tip when the tree changed, then pushes without force.
                       A token that updates .github/workflows needs the GitHub workflow scope.
                       Token env defaults to GITHUB_TOKEN (example: --token-env GITHUB_APPENDO_TOKEN) and is never printed.
                       Electron, Docker, packages, package-staging, dist-staging, and secrets are left out.

  Following a git-push run needs a GitHub token: APPENDO_GITHUB_TOKEN, else GH_TOKEN, else GITHUB_TOKEN.
`;

type Handler = (args: ReturnType<typeof parseArgs>) => Promise<number>;

const commands: Record<string, () => Promise<Handler>> = {
  dev: async () => (await import('./commands/dev')).devCommand,
  ps: async () => (await import('./commands/ps')).psCommand,
  gc: async () => (await import('./commands/gc')).gcCommand,
  products: async () => (await import('./commands/products')).productsCommand,
  new: async () => (await import('./commands/products')).newCommand,
  check: async () => (await import('./commands/ops')).checkCommand,
  build: async () => (await import('./commands/ops')).buildCommand,
  'sync-package': async () => {
    const { syncPackageCommand } = await import('./commands/sync');
    return async (args) => syncPackageCommand(args);
  },
  'sync-all': async () => {
    const { syncAllCommand } = await import('./commands/sync');
    return async (args) => syncAllCommand(args);
  },
  'publish-platform': async () => {
    const { publishPlatformCommand } = await import('./commands/publishPlatform');
    return (args) => publishPlatformCommand(args);
  },
  'publish-package': async () => {
    const { publishPackageCommand } = await import('./commands/publishPackage');
    return (args) => publishPackageCommand(args);
  },
  catalog: async () => {
    const { catalogCommand } = await import('./commands/catalog');
    return (args) => catalogCommand(args);
  },
  'release-key': async () => {
    const { releaseKeyCommand } = await import('./commands/catalog');
    return async (args) => releaseKeyCommand(args);
  },
  'release-part': async () => {
    const { partReleaseCommand } = await import('./commands/partRelease');
    return async (args) => partReleaseCommand(args);
  },
  release: async () => {
    const { releaseCommand } = await import('./commands/release');
    const { exportSource } = await import('./sourceExport');
    return (args) => releaseCommand(args, { exportSource: (catalog, product, a) => exportSource(catalog, product, a) });
  },
  'run-release': async () => (await import('./commands/runRelease')).runReleaseCommand,
  'stop-release': async () => (await import('./commands/runRelease')).stopReleaseCommand,
  status: async () => (await import('./commands/ops')).statusCommand,
  logs: async () => (await import('./commands/ops')).logsCommand,
  server: async () => (await import('./commands/ops')).serverCommand,
  etl: async () => (await import('./commands/ops')).etlCommand,
  hooks: async () => (await import('./commands/ops')).hooksCommand,
  'deploy-dist': async () => {
    const { deployDistCommand } = await import('./commands/dist');
    return async (args) => deployDistCommand(args);
  },
  'export-public': async () => {
    const { exportPublicCommand } = await import('./commands/dist');
    return async (args) => exportPublicCommand(args);
  },
};

function wantsHelp(argv: readonly string[]): boolean {
  return argv.some((item) => item === '--help' || item === '-h' || item === 'help');
}

export function assertKnownFlags(flags: Record<string, string | boolean>): void {
  for (const name of Object.keys(flags)) {
    if (!KNOWN_FLAGS.has(name)) throw new CliError(`Unknown flag --${name}.`);
  }
}

export async function main(argv: readonly string[]): Promise<number> {
  const [name, ...rest] = argv;
  if (!name || name === 'help' || name === '--help' || name === '-h' || wantsHelp(rest)) {
    console.log(HELP);
    return 0;
  }
  const load = commands[name];
  if (!load) throw new CliError(`Unknown command "${name}".\n\n${HELP}`);
  if (name === 'etl') {
    // etl passes its argv on to the ETL script exactly as typed, so it gets the raw items too.
    const { etlCommand } = await import('./commands/ops');
    return etlCommand(parseArgs(rest, VALUE_FLAGS), rest);
  }
  const args = parseArgs(rest, VALUE_FLAGS);
  assertKnownFlags(args.flags);
  return (await load())(args);
}

const isMain = process.argv[1] && /appendo-cli[\\/]src[\\/]main\.ts$/.test(process.argv[1]);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof CliError ? `appendo: ${error.message}` : error);
      process.exit(error instanceof CliError ? error.exitCode : 1);
    },
  );
}
