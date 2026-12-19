/**
 * Relaxed gate #357: primary dev node + local node2 both reach /api/ready with distinct nodeName.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCAL_NODE2_GATE_MARKER,
  LOCAL_NODE2_NAME,
  LOCAL_NODE2_PORT,
  LOCAL_NODE2_SETTINGS_PATH,
} from './localSecondNodePaths';

const defaultNode1Port = process.env.PORT?.trim() || '3000';
const node1Base = (process.env.NODE1_URL || `http://127.0.0.1:${defaultNode1Port}`).replace(/\/$/, '');
const node2Base = `http://127.0.0.1:${LOCAL_NODE2_PORT}`;

async function waitReady(baseUrl: string, label: string, deadlineMs = 180_000): Promise<Record<string, unknown>> {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/ready`);
      if (response.ok) {
        const body = await response.json() as { status?: string };
        if (body.status === 'ready') {
          const health = await fetch(`${baseUrl}/api/health`);
          const healthBody = health.ok ? await health.json() : body;
          console.log(`[two-node-gate] ${label} ready (${baseUrl})`);
          return healthBody as Record<string, unknown>;
        }
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`${label} not ready at ${baseUrl}/api/ready within ${deadlineMs}ms`);
}

function spawnNode2Dev(): { child: ReturnType<typeof spawn>; startedByGate: true } {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/restart-dev.ts'],
    {
      env: {
        ...process.env,
        PORT: String(LOCAL_NODE2_PORT),
        APPENDO_SETTINGS_PATH: path.resolve(LOCAL_NODE2_SETTINGS_PATH),
        APPENDO_INSTANCE: 'local-node2',
      },
      stdio: 'inherit',
      detached: false,
    },
  );
  return { child, startedByGate: true };
}

async function main(): Promise<void> {
  if (!fs.existsSync(LOCAL_NODE2_SETTINGS_PATH)) {
    console.error('[two-node-gate] Run npm run dev:node2:provision first.');
    process.exit(1);
  }

  let node2Child: ReturnType<typeof spawn> | null = null;
  let startedNode2 = false;
  try {
    await waitReady(node2Base, 'node2', 3_000);
  } catch {
    startedNode2 = true;
    node2Child = spawnNode2Dev().child;
  }

  try {
    const node1Health = await waitReady(node1Base, 'node1');
    const node2Health = await waitReady(node2Base, 'node2');

    const node1Name = String(node1Health.nodeName ?? '');
    const node2Name = String(node2Health.nodeName ?? '');
    if (!node1Name || !node2Name) {
      throw new Error('Missing nodeName in /api/health payload');
    }
    if (node1Name === node2Name) {
      throw new Error(`nodeName must differ (both=${node1Name})`);
    }
    if (node2Name !== LOCAL_NODE2_NAME) {
      console.warn(`[two-node-gate] node2 nodeName=${node2Name} (expected ${LOCAL_NODE2_NAME})`);
    }

    const marker = {
      passedAt: new Date().toISOString(),
      gate: 'local-two-node-relaxed',
      issue: 357,
      node1: { baseUrl: node1Base, nodeName: node1Name },
      node2: { baseUrl: node2Base, nodeName: node2Name },
    };
    fs.writeFileSync(LOCAL_NODE2_GATE_MARKER, JSON.stringify(marker, null, 2));
    console.log('[two-node-gate] PASS — gate zero (relaxed local) satisfied for wave C dev.');
    console.log(JSON.stringify(marker, null, 2));
  } finally {
    if (startedNode2 && node2Child && !node2Child.killed) {
      node2Child.kill();
    }
  }
}

main().catch((error) => {
  console.error('[two-node-gate] FAIL:', error instanceof Error ? error.message : error);
  console.error('[two-node-gate] Ensure node1: npm run restart (port 3000). Node2: npm run dev:node2:provision');
  process.exit(1);
});