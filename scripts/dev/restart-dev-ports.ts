/**
 * Stop AppEndO dev servers on ports 1000–1019 whose command line is in this repo.
 * On Windows those ports do not need an administrator. On Linux they do.
 *
 *   npm run dev:restart-all
 */
import { execFileSync } from 'node:child_process';
import { devPorts, pidCommandMatchesRepo } from './devServerRestart';

const repoRoot = process.cwd();

for (const port of devPorts()) {
  let pids: string[] = [];
  try {
    pids = execFileSync('lsof', ['-ti', `tcp:${port}`], { encoding: 'utf8' })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    continue;
  }
  for (const pid of pids) {
    let command = '';
    try {
      command = execFileSync('ps', ['-p', pid, '-o', 'args='], { encoding: 'utf8' });
    } catch {
      continue;
    }
    if (!pidCommandMatchesRepo(command, repoRoot)) {
      console.log(`skip port ${port} pid ${pid}`);
      continue;
    }
    process.kill(Number(pid), 'SIGTERM');
    console.log(`stopped port ${port} pid ${pid}`);
  }
}
