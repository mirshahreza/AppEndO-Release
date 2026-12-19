import http from 'node:http';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/server/utils/tcpPort', () => ({
  isTcpPortInUse: vi.fn(async () => false),
}));

vi.mock('../../../src/server/utils/reclaimOperatorDevLine', () => ({
  reclaimOperatorDevLineIfOccupied: vi.fn(async () => undefined),
}));
import type { ChildProcess } from 'node:child_process';
import { mountDevSessionRoute } from '../../../src/server/routes/devSession.routes';
import {
  createDevServerRestarter,
  devPorts,
  formatReadyLine,
  isDevServerClientOnlyWatchPath,
  pidCommandMatchesRepo,
  shouldRestartDevServerAfterWatchBuild,
  shouldWatchDevServerSourcePath,
} from '../../dev/devServerRestart';
import { devAuthCookieSuffix } from '../../../src/server/constants/auth';

describe('dev server watch helpers', () => {
  it('ignores test and non-code paths under server watch roots', () => {
    expect(shouldWatchDevServerSourcePath('src/server/foo/bar.ts')).toBe(true);
    expect(shouldWatchDevServerSourcePath('src/server/foo/__tests__/bar.test.ts')).toBe(false);
    expect(shouldWatchDevServerSourcePath('src/server/foo/README.md')).toBe(false);
  });

  it('uses chat ports 1000 through 1019', () => {
    const ports = devPorts();
    expect(ports[0]).toBe(1000);
    expect(ports[ports.length - 1]).toBe(1019);
    expect(ports).toHaveLength(20);
  });

  it('gives each dev port its own login cookie and leaves production unchanged', () => {
    expect(devAuthCookieSuffix({ NODE_ENV: 'development', PORT: '1004' })).toBe('_1004');
    expect(devAuthCookieSuffix({ NODE_ENV: 'production', PORT: '1004' })).toBe('');
    expect(devAuthCookieSuffix({ NODE_ENV: 'development', PORT: '3000' })).toBe('');
  });

  it('only restarts processes whose command is in this repo', () => {
    expect(pidCommandMatchesRepo('node /agent/repos/appendo/dist/server.dev.cjs', '/agent/repos/appendo')).toBe(true);
    expect(pidCommandMatchesRepo('node /other/server.cjs', '/agent/repos/appendo')).toBe(false);
  });

  it('treats shell UI paths as client-only for dev server watch', () => {
    expect(isDevServerClientOnlyWatchPath('src/shared/ui/shell/DevSessionBar.tsx')).toBe(true);
    expect(isDevServerClientOnlyWatchPath('src/server/routes/devSession.routes.ts')).toBe(false);
  });

  it('skips Node restart when only client-only paths changed', () => {
    expect(
      shouldRestartDevServerAfterWatchBuild(['src/shared/ui/shell/DevSessionBar.tsx']),
    ).toBe(false);
    expect(
      shouldRestartDevServerAfterWatchBuild([
        'src/shared/ui/shell/DevSessionBar.tsx',
        'src/server/bootstrap.ts',
      ]),
    ).toBe(true);
    expect(shouldRestartDevServerAfterWatchBuild([], { isInitialBuild: true })).toBe(true);
  });

  it('logs ready time after the child answers', async () => {
    const killed: string[] = [];
    const lines: string[] = [];
    const restarter = createDevServerRestarter({
      nodePath: 'node',
      outfile: 'dist/server.dev.cjs',
      port: 3104,
      now: () => 1_000,
      sleep: async () => undefined,
      fetchReady: async () => true,
      log: (line) => lines.push(line),
      spawnChild: () => {
        const handlers: Array<() => void> = [];
        const proc = {
          exitCode: null as number | null,
          kill(signal: string) {
            killed.push(signal);
            proc.exitCode = 0;
            for (const handler of handlers) {
              handler();
            }
          },
          once(event: string, handler: () => void) {
            if (event === 'exit' && proc.exitCode !== null) {
              handler();
              return proc;
            }
            handlers.push(handler);
            return proc;
          },
        };
        return proc as ChildProcess;
      },
    });
    restarter.restart();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(lines).toEqual([formatReadyLine(3104, 0)]);
    restarter.restart();
    expect(killed).toEqual(['SIGTERM']);
  });
});

const statusFor = async (
  env: NodeJS.ProcessEnv,
): Promise<number> => {
  const app = express();
  mountDevSessionRoute(app, env);
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    return await new Promise<number>((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path: '/api/dev-session' }, (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      }).on('error', reject);
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

describe('dev session route', () => {
  it('stays off in production and copy-only deploys', async () => {
    expect(await statusFor({ NODE_ENV: 'production', PORT: '3100' })).toBe(404);
    expect(await statusFor({ NODE_ENV: 'development', APPENDO_DEPLOY_COPY_ONLY: '1', PORT: '3100' })).toBe(404);
  });

  it('answers with repo, branch, and port outside production', async () => {
    const app = express();
    mountDevSessionRoute(app, { NODE_ENV: 'development', PORT: '3102' });
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const body = await new Promise<string>((resolve, reject) => {
        http.get({ hostname: '127.0.0.1', port, path: '/api/dev-session' }, (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk) => chunks.push(chunk as Buffer));
          response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        }).on('error', reject);
      });
      const parsed = JSON.parse(body) as { success: boolean; port: number; branch: string };
      expect(parsed.success).toBe(true);
      expect(parsed.port).toBe(3102);
      expect(parsed.branch.length).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
