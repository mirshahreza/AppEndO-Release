/** Stub Vite-style static imports when pack/install scripts load UI graphs under tsx. */
const STUB_EXTENSIONS = [
  '.css',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
];

export async function load(url, context, nextLoad) {
  const path = url.split('?')[0] ?? '';
  if (STUB_EXTENSIONS.some((ext) => path.endsWith(ext))) {
    return {
      format: 'module',
      shortCircuit: true,
      source: 'export default "";',
    };
  }
  return nextLoad(url, context);
}
