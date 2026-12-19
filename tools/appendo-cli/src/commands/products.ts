import fs from 'node:fs';
import path from 'node:path';
import { loadCatalog, packageOrder, validateCatalog } from '../products';
import { CliError, repoRoot, table, writeJsonFile, type Args } from '../util';

/** `appendo products`: every product file, its packages in install order, target; fails on any invalid file. */
export async function productsCommand(_args: Args): Promise<number> {
  const catalog = loadCatalog(repoRoot());
  const problems = validateCatalog(catalog);
  const rows = [...catalog.products.values()].map((p) => [
    p.id, p.version, (() => { try { return packageOrder(catalog, p.packages).join(','); } catch { return '?'; } })(),
    p.target.type, 'repo' in p.target ? String(p.target.repo) : '-', p.etl ? p.etl.source : '-',
  ]);
  console.log(table(['product', 'version', 'packages', 'target', 'repo', 'etl'], rows));
  if (problems.length > 0) {
    console.error(problems.map((p) => `- ${p}`).join('\n'));
    return 1;
  }
  return 0;
}

const pascal = (id: string) => id.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');

/** Files `appendo new product <name>` writes. Pure: returns path -> JSON. */
export function newProductFiles(name: string, owner: string): Record<string, unknown> {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(name)) throw new CliError('Product name: lowercase letters, digits and dashes.');
  return {
    [`packages/${name}/package.appendo.json`]: {
      id: name, version: '0.1.0', public: false, platform: '>=0.0.50 <0.1.0', dependsOn: {}, engine: 'sqlserver',
      schema: 'schema/', migrations: 'migrations/', seeds: 'seeds/', translations: 'i18n/', assets: 'assets/',
      workers: [], health: '/api/ready', sources: [`packages/${name}/src/**`], forbiddenTerms: [name],
    },
    [`packages/${name}/i18n/fa.json`]: {},
    [`packages/${name}/i18n/ar.json`]: {},
    [`products/${name}.product.json`]: {
      id: name, version: '0.1.0', packages: [name], engine: 'sqlserver', brand: `brands/${name}`, secrets: [], forbid: [],
      target: {
        type: 'git-push', repo: `${owner}/AppEndO-${pascal(name)}-Built`,
        secretPrefix: `${name.replace(/-/g, '_').toUpperCase()}_DEPLOY`, startTimeoutMin: 5,
        fallback: { type: 'ssh', host: `prod-${name}` },
      },
      server: { deployRoot: `/opt/${name}`, appUser: name.replace(/-/g, '_'), slotPorts: { a: 3000, b: 3001 }, persistent: ['settings.json', 'packages-storage', 'workspace'], nginxSiteName: name },
    },
  };
}

/** `appendo new product <name> [--owner <github owner>]` */
export async function newCommand(args: Args): Promise<number> {
  const [kind, name] = args.positional;
  if (kind !== 'product' || !name) throw new CliError('Usage: appendo new product <name>');
  const root = repoRoot();
  const owner = typeof args.flags.owner === 'string' ? args.flags.owner : 'mirshahreza';
  const files = newProductFiles(name, owner);
  for (const rel of Object.keys(files)) {
    if (fs.existsSync(path.join(root, rel))) throw new CliError(`${rel} already exists.`);
  }
  for (const [rel, body] of Object.entries(files)) writeJsonFile(path.join(root, rel), body);
  fs.mkdirSync(path.join(root, 'packages', name, 'src'), { recursive: true });
  const problems = validateCatalog(loadCatalog(root));
  console.log(`Created product ${name}: ${Object.keys(files).join(', ')}`);
  console.log(`Its deploy repo is ${(files[`products/${name}.product.json`] as any).target.repo}; create it (empty) on GitHub before the first release.`);
  return problems.length > 0 ? (console.error(problems.join('\n')), 1) : 0;
}
