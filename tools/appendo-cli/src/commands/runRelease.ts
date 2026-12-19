import { loadCatalog, requireProduct } from '../products';
import { archiveInfoFromFile, pickArchive, runRelease, stopRelease } from '../localRun';
import { CliError, flagString, repoRoot, type Args } from '../util';

/**
 * appendo run-release <product> [version] [--env prod] [--port n] [--database name] [--sql-host host]
 * Runs the EXACT release archive (the one that was pushed) locally against the dev database AppEnd.
 */
export async function runReleaseCommand(args: Args, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const [id, version] = args.positional;
  if (!id) throw new CliError('Usage: appendo run-release <product> [version] [--env prod] [--port n] [--database name] [--sql-host host]');
  const product = requireProduct(loadCatalog(repoRoot()), id);
  const port = flagString(args, 'port');
  const archive = pickArchive(product.id, { version, envName: flagString(args, 'env') }, env);
  console.log(`run-release ${product.id} ${archive.version} (${archive.file})`);
  return runRelease({ product, archive, env, port: port === undefined ? undefined : Number(port), sqlHost: flagString(args, 'sql-host'), database: flagString(args, 'database') });
}

/** appendo stop-release <product>: stops the local run this tool started, nothing else. */
export async function stopReleaseCommand(args: Args, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const id = args.positional[0];
  if (!id) throw new CliError('Usage: appendo stop-release <product>');
  return stopRelease(id, { env });
}
