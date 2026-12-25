import { isIP } from 'node:net';

/** The first four groups of an IPv6 address, zeros written out. */
const ipv6Prefix64 = (address: string): string => {
  const [head = '', tail] = address.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  // An embedded IPv4 tail (::ffff:1.2.3.4) stands for two groups.
  const width = (groups: string[]) => groups.reduce((sum, group) => sum + (group.includes('.') ? 2 : 1), 0);
  const missing = tail === undefined ? 0 : Math.max(0, 8 - width(left) - width(right));
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':');
};

/**
 * The key per-client limits count under (#327, L13). One IPv6 customer owns a whole /64, so every
 * address of that network is one client. IPv4, also in its IPv6-mapped form, stays one address.
 */
export const clientIpBucket = (raw: string | null | undefined): string => {
  const value = (raw ?? '').trim();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  if (mapped && isIP(mapped[1]!) === 4) return mapped[1]!;
  if (isIP(value) === 6) return `${ipv6Prefix64(value)}::/64`;
  return value || 'unknown';
};
