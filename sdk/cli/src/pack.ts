import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { PACKAGE_UI_PREBUILT_BANNER } from '../../sdk/src/index.ts';
import { isPackageRuntimeSpecifier, packageRuntimeShimSource } from './runtimeShims.ts';

const cliSrcDir = path.dirname(fileURLToPath(import.meta.url));
const sdkRoot = path.resolve(cliSrcDir, '../..');

const SDK_ENTRY = path.join(sdkRoot, 'sdk/src/index.ts');
const UI_ENTRY = path.join(sdkRoot, 'ui/src/index.ts');

export type PackPackageUiPageOptions = {
  entryPath: string;
  /** When set, the wrapped prebuilt module is written here. */
  outfile?: string;
  repoRoot?: string;
};

export type PackPackageUiPageResult = {
  /** Browser ESM. React, HeroUI, and `@appendo/ui` come from the host runtime. */
  code: string;
  /** Same module with the prebuilt banner the platform serves without recompiling. */
  wrapped: string;
  outfile?: string;
};

function wrapPrebuilt(code: string): string {
  return `${PACKAGE_UI_PREBUILT_BANNER}\n${code.trimStart()}`;
}

export async function packPackageUiPage(options: PackPackageUiPageOptions): Promise<PackPackageUiPageResult> {
  const entryPath = path.resolve(options.entryPath);
  if (!fs.existsSync(entryPath)) {
    throw new Error(`Package UI entry was not found: ${entryPath}`);
  }
  const repoRoot = options.repoRoot ?? path.resolve(sdkRoot, '..');

  const result = await esbuild.build({
    absWorkingDir: repoRoot,
    entryPoints: [entryPath],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    jsx: 'automatic',
    write: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.MODE': '"production"',
    },
    plugins: [
      {
        name: 'appendo-package-contract',
        setup(build) {
          build.onResolve({ filter: /^@\// }, (args) => ({
            errors: [{
              text: `Package UI cannot import platform source (${args.path}). Import @appendo/sdk or @appendo/ui instead.`,
            }],
          }));
          build.onResolve({ filter: /^@appendo\/sdk$/ }, () => ({ path: SDK_ENTRY }));
          build.onResolve({ filter: /^@appendo\/ui$/ }, () => ({ path: UI_ENTRY }));
          build.onResolve({ filter: /.*/ }, (args) => {
            if (!isPackageRuntimeSpecifier(args.path)) return undefined;
            return { path: args.path, namespace: 'appendo-package-runtime' };
          });
          build.onLoad({ filter: /.*/, namespace: 'appendo-package-runtime' }, async (args) => ({
            contents: await packageRuntimeShimSource(args.path),
            loader: 'js',
          }));
        },
      },
    ],
  });

  const code = result.outputFiles[0]?.text;
  if (!code) {
    throw new Error('Package UI pack produced no output.');
  }
  if (code.includes('node_modules/react/') || code.includes('node_modules\\react\\')) {
    throw new Error('Package UI pack bundled a second copy of React.');
  }

  const wrapped = wrapPrebuilt(code);
  let outfile: string | undefined;
  if (options.outfile) {
    outfile = path.resolve(options.outfile);
    fs.mkdirSync(path.dirname(outfile), { recursive: true });
    fs.writeFileSync(outfile, wrapped, 'utf8');
  }
  return { code, wrapped, outfile };
}
