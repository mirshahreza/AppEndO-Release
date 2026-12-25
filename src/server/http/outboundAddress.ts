import dns from 'node:dns/promises';
import net, { type LookupFunction } from 'node:net';
import { logger } from '../../core/logging/Logger';
import { resolveActiveSettingsPath, readSettingsObject } from '../config/settingsFile';

/** The address may not be reached from this server. The message is safe to show. */
export class OutboundBlockedError extends Error {
  readonly code = 'OUTBOUND_BLOCKED';

  constructor(message: string) {
    super(message);
    this.name = 'OutboundBlockedError';
  }
}

type Subnet = readonly [string, number];
type ResolvedAddress = { address: string; family: number };

const blockList = (v4: readonly Subnet[], v6: readonly Subnet[]): net.BlockList => {
  const list = new net.BlockList();
  for (const [address, prefix] of v4) list.addSubnet(address, prefix, 'ipv4');
  for (const [address, prefix] of v6) list.addSubnet(address, prefix, 'ipv6');
  return list;
};

/** IANA special-purpose registries, plus multicast, reserved space and the Azure platform address. */
const SPECIAL = blockList([
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24], ['192.52.193.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['168.63.129.16', 32],
], [
  // 2001::/23 holds Teredo, ORCHID and benchmarking; 2002::/16 is 6to4, which hides an IPv4 address.
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['2620:4f:8000::', 48], ['3fff::', 20],
]);

/** Everything outside this range is local, multicast, reserved or a translation prefix. */
const IPV6_GLOBAL_UNICAST = blockList([], [['2000::', 3]]);

/** Cloud metadata, link-local, "this host" and multicast. The allow list cannot open these. */
const NEVER_ALLOWED = blockList([
  ['0.0.0.0', 8], ['169.254.0.0', 16], ['100.100.100.200', 32], ['168.63.129.16', 32], ['192.0.0.192', 32],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
], [
  ['::', 128], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8], ['fd00:ec2::', 32], ['fd20:ce::254', 128],
]);

/** The eight groups of an IPv6 address, from the URL parser's canonical text. */
const ipv6Groups = (ip: string): number[] | null => {
  let canonical: string;
  try {
    canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return null; // for example an address with a zone id
  }
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined
    ? left
    : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return groups.length === 8 ? groups.map((group) => Number.parseInt(group, 16)) : null;
};

type PlainAddress = { address: string; family: 'ipv4' | 'ipv6' };

/** IPv4-mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96) addresses are judged by the IPv4 address they reach. */
const toPlainAddress = (ip: string): PlainAddress | null => {
  if (net.isIPv4(ip)) return { address: ip, family: 'ipv4' };
  if (!net.isIPv6(ip)) return null;
  const groups = ipv6Groups(ip);
  if (!groups) return null;
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  const nat64 = groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((group) => group === 0);
  if (mapped || nat64) {
    const [high, low] = [groups[6], groups[7]];
    return { address: [high >> 8, high & 255, low >> 8, low & 255].join('.'), family: 'ipv4' };
  }
  return { address: ip, family: 'ipv6' };
};

const isPublic = (plain: PlainAddress): boolean => (
  !SPECIAL.check(plain.address, plain.family)
  && (plain.family === 'ipv4' || IPV6_GLOBAL_UNICAST.check(plain.address, 'ipv6'))
);

/** True for every address that is not a normal public one, including text that is not an address. */
export const isBlockedIpAddress = (ip: string): boolean => {
  const plain = toPlainAddress(ip);
  return !plain || !isPublic(plain);
};

export type AllowedPrivateTargets = { hosts: ReadonlySet<string>; ranges: net.BlockList; dropped: number };

const HOSTNAME = /^(?!-)[a-z0-9_-]+(\.[a-z0-9_-]+)*$/;
/** A wider range would work as an off switch for the whole guard. */
const MIN_PREFIX = { ipv4: 8, ipv6: 32 } as const;

/** Reads `outbound.allowedPrivateTargets`: exact host names, addresses or CIDR ranges. Bad entries are dropped. */
export const parseAllowedPrivateTargets = (raw: unknown): AllowedPrivateTargets => {
  const hosts = new Set<string>();
  const ranges = new net.BlockList();
  const entries: unknown[] = Array.isArray(raw) ? raw : [];
  let accepted = 0;
  for (const entry of entries) {
    if (typeof entry !== 'string') continue;
    const text = entry.trim().toLowerCase();
    const [address, prefixText, extra] = text.split('/');
    const version = net.isIP(address);
    if (version === 0) {
      if (HOSTNAME.test(text) && !isLocalhostName(text)) {
        hosts.add(text);
        accepted += 1;
      }
      continue;
    }
    const family = version === 4 ? 'ipv4' : 'ipv6';
    const full = version === 4 ? 32 : 128;
    const prefix = prefixText === undefined ? full : /^\d{1,3}$/.test(prefixText) ? Number(prefixText) : -1;
    if (extra !== undefined || address.includes('%') || prefix < MIN_PREFIX[family] || prefix > full) continue;
    ranges.addSubnet(address, prefix, family);
    accepted += 1;
  }
  return { hosts, ranges, dropped: entries.length - accepted };
};

let cachedTargets: { raw: unknown; targets: AllowedPrivateTargets } | null = null;

const readAllowedPrivateTargets = (): AllowedPrivateTargets => {
  let raw: unknown;
  try {
    raw = (readSettingsObject(resolveActiveSettingsPath()).outbound as { allowedPrivateTargets?: unknown } | undefined)
      ?.allowedPrivateTargets;
  } catch {
    raw = undefined; // an unreadable settings file allows nothing
  }
  if (!cachedTargets || cachedTargets.raw !== raw) {
    cachedTargets = { raw, targets: parseAllowedPrivateTargets(raw) };
    if (raw !== undefined) {
      logger.warn('Outbound', 'outbound.allowedPrivateTargets opens internal addresses to outbound requests', {
        entries: raw,
        dropped: cachedTargets.targets.dropped,
      });
    }
  }
  return cachedTargets.targets;
};

const isLocalhostName = (hostname: string): boolean => hostname === 'localhost' || hostname.endsWith('.localhost');

/** The host as the checks compare it: no brackets, no trailing dot, lower case. */
export const normalizeOutboundHostname = (hostname: string): string => (
  hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase()
);

export type OutboundAddressPolicy = {
  /** Checks the address text only. Use it where a name cannot be resolved yet. */
  assertUrl: (urlString: string) => URL;
  /** Also resolves the name, for a clear early error. The connection itself is checked again by `lookup`. */
  validateUrl: (urlString: string) => Promise<URL>;
  /** For `net`, `tls` and `http` connections: resolves, checks every answer, and returns only the checked ones. */
  lookup: LookupFunction;
};

/** The options are for tests: a fixed resolver and a fixed allow list. */
export const createOutboundAddressPolicy = (options: {
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  allowedTargets?: () => AllowedPrivateTargets;
} = {}): OutboundAddressPolicy => {
  const resolve = options.resolve ?? ((hostname: string) => dns.lookup(hostname, { all: true }));
  const allowedTargets = options.allowedTargets ?? readAllowedPrivateTargets;

  const mayReach = (hostname: string, ip: string): boolean => {
    const plain = toPlainAddress(ip);
    if (!plain || NEVER_ALLOWED.check(plain.address, plain.family)) return false;
    if (isPublic(plain)) return true;
    const targets = allowedTargets();
    return targets.hosts.has(hostname) || targets.ranges.check(plain.address, plain.family);
  };

  const resolveChecked = async (rawHostname: string): Promise<ResolvedAddress[]> => {
    const hostname = normalizeOutboundHostname(rawHostname);
    const addresses = await resolve(hostname);
    if (addresses.length === 0) throw new OutboundBlockedError('The host name could not be resolved.');
    const blocked = addresses.find((entry) => !mayReach(hostname, entry.address));
    if (blocked) throw new OutboundBlockedError(`The host name resolves to a blocked address: ${blocked.address}`);
    return addresses.map((entry) => ({ address: entry.address, family: net.isIP(entry.address) }));
  };

  const assertUrl = (urlString: string): URL => {
    let url: URL;
    try {
      url = new URL(urlString);
    } catch {
      throw new OutboundBlockedError('The URL is not valid.');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new OutboundBlockedError('The URL must use http or https.');
    }
    if (url.username || url.password) {
      throw new OutboundBlockedError('The URL must not contain a user name or password.');
    }
    const hostname = normalizeOutboundHostname(url.hostname);
    if (!hostname || isLocalhostName(hostname)) {
      throw new OutboundBlockedError('The URL must not target loopback or localhost.');
    }
    if (net.isIP(hostname)) {
      if (!mayReach(hostname, hostname)) {
        throw new OutboundBlockedError(`The URL targets a blocked address (loopback, private or reserved): ${hostname}`);
      }
    } else {
      url.hostname = hostname;
    }
    return url;
  };

  return {
    assertUrl,
    validateUrl: async (urlString) => {
      const url = assertUrl(urlString);
      const hostname = normalizeOutboundHostname(url.hostname);
      if (!net.isIP(hostname)) await resolveChecked(hostname);
      return url;
    },
    lookup: (hostname, lookupOptions, callback) => {
      resolveChecked(hostname).then((addresses) => {
        const family = lookupOptions.family === 'IPv4' ? 4 : lookupOptions.family === 'IPv6' ? 6 : lookupOptions.family;
        const usable = family ? addresses.filter((entry) => entry.family === family) : addresses;
        if (usable.length === 0) throw new OutboundBlockedError('The host name has no address of the requested kind.');
        return usable;
      }).then(
        (usable) => process.nextTick(() => {
          if (lookupOptions.all) callback(null, usable);
          else callback(null, usable[0].address, usable[0].family);
        }),
        (error: NodeJS.ErrnoException) => process.nextTick(() => callback(error, '', 0)),
      );
    },
  };
};
