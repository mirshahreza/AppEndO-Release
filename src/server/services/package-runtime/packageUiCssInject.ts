import { createHash } from 'node:crypto';
import fs from 'node:fs';
import * as esbuild from 'esbuild';

const CSS_IMPORT_RE = /@import\s/;
const CSS_ASSET_EXTENSIONS = ['.woff', '.woff2', '.ttf', '.otf', '.eot', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp'];

/**
 * A `<style>` tag cannot resolve `@import "some-package/file.css"`, so the imported sheets are
 * inlined at compile time. An import that cannot be found fails the build. Remote URLs stay as they are.
 */
async function readCssWithInlinedImports(cssPath: string): Promise<string> {
  const css = fs.readFileSync(cssPath, 'utf8');
  if (!CSS_IMPORT_RE.test(css)) {
    return css;
  }
  const result = await esbuild.build({
    entryPoints: [cssPath],
    bundle: true,
    write: false,
    logLevel: 'silent',
    loader: Object.fromEntries(CSS_ASSET_EXTENSIONS.map((ext) => [ext, 'dataurl' as const])),
  });
  return result.outputFiles[0].text;
}

/** Shared by the runtime page compiler and `package:pack`, so both treat package CSS the same way. */
export function createPackageUiCssInjectPlugin(): esbuild.Plugin {
  return {
    name: 'appendo-package-ui-css-inject',
    setup(build) {
      build.onLoad({ filter: /\.css$/ }, async (args) => {
        const css = await readCssWithInlinedImports(args.path);
        const id = `pkg-css-${createHash('sha1').update(args.path).digest('hex').slice(0, 12)}`;
        return {
          loader: 'js',
          contents: [
            `const id = ${JSON.stringify(id)};`,
            'if (typeof document !== "undefined" && !document.getElementById(id)) {',
            '  const el = document.createElement("style");',
            '  el.id = id;',
            `  el.textContent = ${JSON.stringify(css)};`,
            '  document.head.appendChild(el);',
            '}',
            'export default {};',
          ].join('\n'),
        };
      });
    },
  };
}
