import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CliError } from './util';

export type RunResult = { code: number; stdout: string; stderr: string };

/** How the tool reaches a product's server: real ssh, or `local:` for a test target on this machine. */
export type Transport = {
  describe: string;
  run: (args: readonly string[], options?: { input?: string; env?: Record<string, string> }) => RunResult;
  upload: (localFile: string, remoteFile: string) => void;
};

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function sshTransport(host: string): Transport {
  if (!/^[\w.@-]+$/.test(host)) throw new CliError(`Bad ssh host "${host}" (use an ssh config alias).`);
  const base = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=30'];
  return {
    describe: `ssh ${host}`,
    run: (args, options) => {
      const env = Object.entries(options?.env ?? {}).map(([k, v]) => `${k}=${q(v)}`).join(' ');
      const child = spawnSync('ssh', [...base, host, '--', `${env} ${args.map(q).join(' ')}`.trim()], { encoding: 'utf8', input: options?.input, maxBuffer: 64 * 1024 * 1024 });
      return { code: child.status ?? 1, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
    },
    upload: (local, remote) => {
      const mk = spawnSync('ssh', [...base, host, '--', `mkdir -p ${q(path.posix.dirname(remote))}`], { encoding: 'utf8' });
      if (mk.status !== 0) throw new CliError(`ssh ${host}: ${mk.stderr.trim()}`);
      const cp = spawnSync('scp', ['-q', ...base, local, `${host}:${remote}`], { encoding: 'utf8' });
      if (cp.status !== 0) throw new CliError(`scp to ${host} failed: ${cp.stderr.trim()}`);
    },
  };
}

/** Runs the same commands on this machine (the e2e "server"). */
export function localTransport(): Transport {
  return {
    describe: 'local',
    run: (args, options) => {
      const [cmd, ...rest] = args;
      const child = spawnSync(cmd, rest, { encoding: 'utf8', input: options?.input, env: { ...process.env, ...options?.env }, maxBuffer: 64 * 1024 * 1024 });
      return { code: child.status ?? 1, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
    },
    upload: (local, remote) => {
      fs.mkdirSync(path.dirname(remote), { recursive: true });
      fs.copyFileSync(local, remote);
    },
  };
}

export const transportFor = (host: string): Transport => (host === 'local' ? localTransport() : sshTransport(host));
