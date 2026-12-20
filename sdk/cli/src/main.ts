import path from 'node:path';
import { packPackageUiPage } from './pack.ts';
import { packPackageZip } from './packZip.ts';

function readFlag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${name} requires a value.`);
  }
  return value;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (command === 'zip') {
    const packageRoot = readFlag(argv, '--package') ?? process.cwd();
    const outfile = readFlag(argv, '--outfile');
    if (!outfile) throw new Error('zip requires --outfile.');
    const packed = await packPackageZip(packageRoot, outfile);
    console.log(`[appendo-pkg] wrote ${packed.outfile}`);
    return;
  }
  if (command !== 'pack') {
    throw new Error('Usage: appendo-pkg pack --entry <file.tsx> --outfile <file.js> | appendo-pkg zip --package <dir> --outfile <file.zip>');
  }
  const entry = readFlag(argv, '--entry');
  const outfile = readFlag(argv, '--outfile');
  if (!entry || !outfile) {
    throw new Error('pack requires --entry and --outfile.');
  }
  const packed = await packPackageUiPage({
    entryPath: path.resolve(entry),
    outfile: path.resolve(outfile),
    repoRoot: process.cwd(),
  });
  console.log(`[appendo-pkg] wrote ${packed.outfile} (${Buffer.byteLength(packed.wrapped, 'utf8')} bytes)`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[appendo-pkg] ${message}`);
  process.exit(1);
});
