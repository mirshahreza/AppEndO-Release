'use strict';

// Node 22 provides DOMException globally. fetch-blob and node-fetch import
// this module only to construct that error class.
module.exports = globalThis.DOMException;
