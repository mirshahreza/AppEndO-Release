#!/usr/bin/env tsx
/**
 * `appendo` — one tool for every product (no product-specific code; product differences live in
 * products/<id>.product.json). Run as `npm run appendo -- <command>`.
 */
import { CliError, parseArgs } from './util';

const VALUE_FLAGS = ['owner', 'database', 'settings', 'script-deadline-min', 'via', 'env', 'timeout-min', 'run', 'lines', 'out', 'port', 'sql-host'];

const HELP = `appendo <command>

  dev <product>        start this worktree's instance on the chat slot port (APPENDO_CHAT_SLOT)
  ps                   instances on this machine (product, version, port, database, health)
  gc [--yes]           leftover scripts and database connections; closes them only with --yes
  products             product files, packages in install order, targets (fails if any file is invalid)
  new product <name>   package folder, manifest and product file for a new product
  check [--guards-only] ci:local + product guards, recorded for this commit (release needs it)
  build <product>      build the release archive only (no version commit), to look at it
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
};

export async function main(argv: readonly string[]): Promise<number> {
  const [name, ...rest] = argv;
  if (!name || name === 'help' || name === '--help') {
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
  return (await load())(parseArgs(rest, VALUE_FLAGS));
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
