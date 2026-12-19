import { readRegistry, registryPath, type InstanceEntry } from '../instances';
import { isPidAlive, table, type Args } from '../util';

type Probe = { about: Record<string, unknown> | null; ready: boolean };

async function fetchJson(url: string, timeoutMs: number): Promise<{ ok: boolean; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return { ok: res.ok, body: await res.json().catch(() => null) };
  } catch {
    return { ok: false, body: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeInstance(port: number, host = '127.0.0.1', timeoutMs = 1500): Promise<Probe> {
  const [about, ready] = await Promise.all([
    fetchJson(`http://${host}:${port}/api/about`, timeoutMs),
    fetchJson(`http://${host}:${port}/api/ready`, timeoutMs),
  ]);
  return {
    about: about.ok && about.body && typeof about.body === 'object' ? (about.body as Record<string, unknown>) : null,
    ready: ready.ok && (ready.body as { status?: string } | null)?.status === 'ready',
  };
}

export function psRows(entries: readonly InstanceEntry[], probes: readonly Probe[]): string[][] {
  return entries.map((e, i) => {
    const p = probes[i];
    const version = typeof p?.about?.version === 'string' ? p.about.version : '-';
    const health = p?.ready ? 'healthy' : p?.about ? 'not ready' : isPidAlive(e.pid) ? 'no answer' : 'stopped';
    return [e.instance, e.product, version, String(e.port), e.database, health];
  });
}

/** `appendo ps [--json]`: every instance on this machine, with /api/about and /api/ready. */
export async function psCommand(args: Args, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const registry = readRegistry(registryPath(env));
  const probes = await Promise.all(registry.instances.map((e) => probeInstance(e.port)));
  if (args.flags.json === true) {
    console.log(JSON.stringify(registry.instances.map((e, i) => ({ ...e, ...probes[i] })), null, 2));
    return 0;
  }
  if (registry.instances.length === 0) {
    console.log('No instances. Start one with: appendo dev <product>');
    return 0;
  }
  console.log(table(['instance', 'product', 'version', 'port', 'database', 'health'], psRows(registry.instances, probes)));
  return 0;
}
