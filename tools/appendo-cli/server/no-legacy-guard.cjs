'use strict';
// Preloaded (node -r) by appendo-server.sh for opt-in db tasks: any socket to the legacy MembersV2 host fails
// before it opens. Extra hosts: APPENDO_FORBIDDEN_HOSTS (comma or space separated).
const net = require('node:net');

const forbidden = new Set([['185', '4', '115', '227'].join('.'), ...String(process.env.APPENDO_FORBIDDEN_HOSTS || '').split(/[\s,]+/).filter(Boolean)].map((h) => h.toLowerCase()));
const isForbidden = (host) => typeof host === 'string' && forbidden.has(host.trim().toLowerCase());
const refused = () => new Error('appendo: connection to the legacy database refused');

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guardedConnect(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = first && typeof first === 'object' ? first.host : args[1];
  if (isForbidden(host)) throw refused();
  this.once('lookup', (error, address) => {
    if (!error && isForbidden(address)) this.destroy(refused());
  });
  return connect.apply(this, args);
};
