/**
 * Prelude fragment for surfaces that offer `require` for developer libraries (Server Functions,
 * package API handlers). It expects `isolate` (the captured `globalThis.__isolate`) in scope and
 * defines a local `require`: the worker's `resolveModule` returns CommonJS source text from the
 * run's `libsRoot` only, and the module runs here, inside the isolate. Node built-ins, absolute
 * paths and paths that leave the libraries folder are refused by `resolveModule`.
 */
export const ISOLATE_LIBRARY_REQUIRE_SOURCE = String.raw`
  const moduleCache = Object.create(null);
  const loadModule = (fromId, specifier) => {
    const resolved = isolate.sync('resolveModule', [fromId, specifier]);
    const cached = moduleCache[resolved.id];
    if (cached) return cached.exports;
    const module = { id: resolved.id, exports: {}, loaded: false };
    moduleCache[resolved.id] = module;
    try {
      if (resolved.json) {
        module.exports = JSON.parse(resolved.source);
      } else {
        const directory = resolved.id.indexOf('/') === -1 ? '' : resolved.id.slice(0, resolved.id.lastIndexOf('/'));
        const factory = new Function('module', 'exports', 'require', '__filename', '__dirname', resolved.source);
        factory.call(module.exports, module, module.exports, (next) => loadModule(resolved.id, next), resolved.id, directory);
      }
    } catch (error) {
      delete moduleCache[resolved.id];
      throw error;
    }
    module.loaded = true;
    return module.exports;
  };
  const require = (specifier) => loadModule(null, specifier);
`;
