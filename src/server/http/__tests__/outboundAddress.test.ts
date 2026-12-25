import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { invalidateSettingsObjectCache } from '../../config/settingsFile';
import {
  createOutboundAddressPolicy,
  isBlockedIpAddress,
  parseAllowedPrivateTargets,
} from '../outboundAddress';

const PUBLIC_V4 = '93.184.215.14';
const none = () => parseAllowedPrivateTargets(undefined);
const allow = (...entries: string[]) => () => parseAllowedPrivateTargets(entries);
const resolvesTo = (...addresses: string[]) => async () => addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

afterEach(() => { vi.unstubAllEnvs(); });

describe('outbound address rules', () => {
  it.each([
    'http://[::]/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[::ffff:0:0]/',
    'http://[::127.0.0.1]/', 'http://[64:ff9b::a9fe:a9fe]/', 'http://[64:ff9b:1::]/', 'http://[64:ff9b:1::a00:1]/',
    'http://[2002:7f00:1::]/', 'http://[2001:0::]/', 'http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/',
    'http://[fe80::1]/', 'http://[fe90::1]/', 'http://[febf::1]/', 'http://[fec0::1]/', 'http://[fc00::1]/', 'http://[fd12::1]/',
    'http://[ff02::1]/', 'http://[100::1]/', 'http://[2001:db8::]/', 'http://[3fff::1]/', 'http://[5f00::1]/', 'http://[4000::1]/',
    'http://0.0.0.0/', 'http://10.0.0.5/', 'http://100.64.0.1/', 'http://100.127.255.255/', 'http://127.0.0.1/', 'http://127.1/',
    'http://2130706433/', 'http://0x7f.0.0.1/', 'http://0177.0.0.1/', 'http://169.254.169.254/', 'http://172.16.0.1/', 'http://172.31.255.255/',
    'http://192.0.0.1/', 'http://192.0.2.1/', 'http://192.168.1.1/', 'http://198.18.0.1/', 'http://198.19.255.255/',
    'http://198.51.100.1/', 'http://203.0.113.1/', 'http://224.0.0.1/', 'http://240.0.0.1/', 'http://255.255.255.255/',
    'http://168.63.129.16/', 'http://127.0.0.1./',
    'http://localhost/', 'http://localhost./', 'http://foo.localhost/', 'http://foo.localhost./', 'http://LOCALHOST/',
    'http://user:pass@example.com/', 'http://user@example.com/', 'ftp://example.com/', 'file:///etc/passwd', 'not a url', '',
  ])('refuses %s', (url) => {
    expect(() => createOutboundAddressPolicy({ allowedTargets: none }).assertUrl(url)).toThrow();
  });

  it.each([
    'https://example.com/a?b=1', 'http://8.8.8.8/', 'http://100.63.255.255/', 'http://172.32.0.1/', 'http://168.63.129.17/',
    'http://[2606:4700::1111]/', 'http://[2a00:1450:4001:80f::200e]/', 'http://[::ffff:8.8.8.8]/', 'http://[64:ff9b::808:808]/',
  ])('allows %s', (url) => {
    expect(createOutboundAddressPolicy({ allowedTargets: none }).assertUrl(url).href).toBe(new URL(url).href);
  });

  it('drops a trailing dot from the host name', () => {
    expect(createOutboundAddressPolicy({ allowedTargets: none }).assertUrl('https://example.com./x').href).toBe('https://example.com/x');
  });

  it.each(['', 'x', '1.2.3', '1.2.3.4.5', 'fe80::1%eth0', '[::1]'])('treats %j as blocked, not as unknown', (ip) => {
    expect(isBlockedIpAddress(ip)).toBe(true);
  });

  it('refuses a name when any one of its answers is private', async () => {
    const policy = createOutboundAddressPolicy({ resolve: resolvesTo(PUBLIC_V4, '10.0.0.1'), allowedTargets: none });
    await expect(policy.validateUrl('https://example.com/')).rejects.toThrow('blocked address: 10.0.0.1');
    const empty = createOutboundAddressPolicy({ resolve: resolvesTo(), allowedTargets: none });
    await expect(empty.validateUrl('https://example.com/')).rejects.toThrow('could not be resolved');
  });
});

describe('outbound.allowedPrivateTargets', () => {
  it('opens only the listed host or range', async () => {
    const byHost = createOutboundAddressPolicy({ resolve: resolvesTo('10.1.2.3'), allowedTargets: allow('ERP.corp.example') });
    await expect(byHost.validateUrl('https://erp.corp.example/')).resolves.toBeInstanceOf(URL);
    await expect(byHost.validateUrl('https://x.erp.corp.example/')).rejects.toThrow('blocked');
    expect(() => byHost.assertUrl('http://10.1.2.3/')).toThrow();

    const byRange = createOutboundAddressPolicy({ allowedTargets: allow('10.1.0.0/16', '192.168.7.7', 'fd12:3456::/32') });
    expect(byRange.assertUrl('http://10.1.2.3/').hostname).toBe('10.1.2.3');
    expect(byRange.assertUrl('http://[::ffff:10.1.2.3]/')).toBeInstanceOf(URL);
    expect(byRange.assertUrl('http://192.168.7.7/')).toBeInstanceOf(URL);
    expect(byRange.assertUrl('http://[fd12:3456::1]/')).toBeInstanceOf(URL);
    for (const url of ['http://10.2.0.1/', 'http://192.168.7.8/', 'http://[fd13::1]/']) expect(() => byRange.assertUrl(url)).toThrow();
  });

  it('never opens metadata, link-local, "any" or multicast addresses', async () => {
    const policy = createOutboundAddressPolicy({
      resolve: resolvesTo('169.254.169.254'),
      allowedTargets: allow('meta.corp.example', '169.254.0.0/16', '168.63.129.16', '100.64.0.0/10', '0.0.0.0', 'fe80::/32', 'fd00:ec2::254', '224.0.0.0/8'),
    });
    await expect(policy.validateUrl('http://meta.corp.example/')).rejects.toThrow('blocked');
    for (const host of ['169.254.169.254', '168.63.129.16', '100.100.100.200', '0.0.0.0', '224.0.0.1', '[fe80::1]', '[fd00:ec2::254]', '[::ffff:169.254.169.254]']) {
      expect(() => policy.assertUrl(`http://${host}/`)).toThrow();
    }
  });

  it('is read from settings.json, and an unreadable file opens nothing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outbound-settings-'));
    const settingsPath = path.join(dir, 'settings.json');
    vi.stubEnv('APPENDO_SETTINGS_PATH', settingsPath);
    const policy = createOutboundAddressPolicy();
    try {
      fs.writeFileSync(settingsPath, JSON.stringify({ outbound: { allowedPrivateTargets: ['10.1.2.3'] } }));
      invalidateSettingsObjectCache();
      expect(policy.assertUrl('http://10.1.2.3/')).toBeInstanceOf(URL);
      expect(() => policy.assertUrl('http://10.1.2.4/')).toThrow();
      fs.writeFileSync(settingsPath, '{ broken');
      invalidateSettingsObjectCache();
      expect(() => policy.assertUrl('http://10.1.2.3/')).toThrow();
    } finally {
      invalidateSettingsObjectCache();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('drops entries that are too wide or not exact', () => {
    const policy = createOutboundAddressPolicy({
      allowedTargets: allow('0.0.0.0/0', '10.0.0.0/7', '::/0', '*.corp.example', 'localhost', '10.0.0.0/8/8', '10.0.0.0/x', '10.0.0.0/33'),
    });
    expect(() => policy.assertUrl('http://10.0.0.1/')).toThrow();
    expect(() => policy.assertUrl('http://localhost/')).toThrow();
    expect(parseAllowedPrivateTargets(['*.corp.example', 'localhost', 'a.localhost']).hosts.size).toBe(0);
    expect(parseAllowedPrivateTargets('10.0.0.1').hosts.size).toBe(0);
    expect(parseAllowedPrivateTargets(['erp.corp.example', '10.0.0.0/7', 5]).dropped).toBe(2);
  });
});
