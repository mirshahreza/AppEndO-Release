/**
 * The live-model eval boots the full server runtime under tsx, and some server-reachable
 * modules import web assets (CSS, images, fonts) from UI code shared with the bundle. Node
 * cannot load those, so stub them: CSS as an empty module, other assets as their file URL
 * (the same shape a bundler's asset import gives). Loaded with `tsx --import`.
 */
import { register } from 'node:module';

register(
  'data:text/javascript,'
    + encodeURIComponent(`
const ASSET = /\\.(css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|otf)$/i;
export async function load(url, context, nextLoad) {
  const bare = url.split('?')[0];
  if (ASSET.test(bare)) {
    const source = bare.endsWith('.css')
      ? 'export default {};'
      : 'export default ' + JSON.stringify(bare) + ';';
    return { format: 'module', source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
`),
  import.meta.url,
);
