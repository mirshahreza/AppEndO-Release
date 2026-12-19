import { stopOperatorDevProcesses, VITE_WS_PORTS } from '../../../scripts/lib/operatorDevProcessStop';
import {
  collectStrictDevLinePorts,
  isOperatorDevPortStrict,
} from '../../shared/lib/operatorDevPortPolicy';
import { isTcpPortInUse } from './tcpPort';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const anyPortInUse = async (ports: number[]): Promise<boolean> => {
  for (const port of ports) {
    if (await isTcpPortInUse(port)) {
      return true;
    }
  }
  return false;
};

/**
 * When strict dev ports are pinned, a killed API process can leave an orphan Vite child on :api+200.
 * Reclaim listeners on this dev line before bind so `npm run dev:server` recovers without a manual restart.
 */
export const reclaimOperatorDevLineIfOccupied = async (options: {
  apiPort: number;
  hmrPort: number;
}): Promise<void> => {
  if (!isOperatorDevPortStrict()) {
    return;
  }

  const linePorts = [...new Set([
    ...collectStrictDevLinePorts(options.apiPort, options.hmrPort),
    ...VITE_WS_PORTS,
  ])];

  if (!(await anyPortInUse(linePorts))) {
    return;
  }

  console.warn(
    `[AppEndO] Dev line ports still in use (API ${options.apiPort}) — reclaiming stale listeners…`,
  );
  stopOperatorDevProcesses(linePorts, {
    excludePids: [process.pid],
    listenersOnly: true,
  });
  await sleep(600);
};

export const reclaimOperatorDevListenPort = async (port: number): Promise<void> => {
  if (!isOperatorDevPortStrict()) {
    return;
  }
  if (!(await isTcpPortInUse(port))) {
    return;
  }
  console.warn(`[AppEndO] Port ${port} still in use — reclaiming stale listener…`);
  stopOperatorDevProcesses([port], {
    excludePids: [process.pid],
    listenersOnly: true,
  });
  await sleep(400);
};