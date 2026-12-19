'use strict';

/**
 * Stand-in for browser-only / ESM-only packages in the server CJS bundle.
 * Must be a plain object with own enumerable keys — esbuild `__toESM(..., 1)`
 * copies `Object.getOwnPropertyNames`, so a Proxy-only export leaves named
 * imports like TipTap `Extension` undefined and crashes on `.create`.
 */
const passthrough = ({ children }) => children ?? null;

function extensionLike() {
  const api = {
    create: () => api,
    configure: () => api,
    extend: () => api,
  };
  return api;
}

const Extension = extensionLike();
const Node = extensionLike();
const Mark = extensionLike();

const stub = {
  __esModule: true,
  Extension,
  Node,
  Mark,
  Editor: passthrough,
  EditorContent: passthrough,
  useEditor: () => null,
  mergeAttributes: (...attrs) => Object.assign({}, ...attrs),
  create: () => extensionLike(),
  configure: () => extensionLike(),
  extend: () => extensionLike(),
};

stub.default = new Proxy(passthrough, {
  get(_target, prop) {
    if (prop === 'create' || prop === 'configure' || prop === 'extend') {
      return () => extensionLike();
    }
    if (prop === '__esModule') return true;
    if (Object.prototype.hasOwnProperty.call(stub, prop) && prop !== 'default') {
      return stub[prop];
    }
    return passthrough;
  },
});

module.exports = stub;
