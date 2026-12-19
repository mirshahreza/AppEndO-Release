'use strict';

/**
 * Stand-in for the ESM-only `lucide-react/dynamic` subpath inside dist/server.cjs.
 * The browser loads the real module with import(). The server process never renders
 * these icons, and Node cannot require() that subpath (no CJS build, no export map).
 */
module.exports = {
  dynamicIconImports: {},
  iconNames: [],
};
