/**
 * #31 Phase 2, decision 25 — stable operation ids. A committed snapshot of every built-in (core)
 * operation's contract (docs/standards/ai-mcp.md §Operation versioning). Saved references (scheduled
 * actions, workflow steps, verified queries) point at an id, so an id never changes meaning:
 *
 *   - a breaking change to an existing id fails: add a new operation id instead;
 *   - an id that disappears fails unless the snapshot is rewritten with --allow-removed (on purpose);
 *   - additive changes and new ids are taken into the snapshot by --write.
 *
 *   npx tsx scripts/ci/apiCatalogContracts.ts                           print the problems
 *   npx tsx scripts/ci/apiCatalogContracts.ts --write                   take additive changes and new ids
 *   npx tsx scripts/ci/apiCatalogContracts.ts --write --allow-removed   also drop removed ids
 *
 * Package and runtime operations are not in the repo, so they are not in the snapshot.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILT_IN_CATALOG_ID, type OperationContract } from '../../src/shared/api/contracts/api-catalog/types';
import { operationRegistry } from '../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../src/server/services/api-catalog/builtInOperations';
import { compareContracts, operationContract } from '../../src/server/services/api-catalog/operationContract';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CONTRACTS_SNAPSHOT = path.join(REPO_ROOT, 'scripts', 'ci', 'api-catalog-contracts.json');

export type ContractSnapshot = Record<string, OperationContract>;

export type ContractProblem = { operationId: string; kind: 'breaking' | 'removed'; detail: string };

export const ADVICE_BREAKING = 'a breaking change needs a new operation id; keep the old one or remove it on purpose';
export const ADVICE_REMOVED = 'an operation id disappeared; remove it on purpose with --write --allow-removed';

export async function computeCurrentContracts(): Promise<ContractSnapshot> {
  await awaitBuiltInOperationsRegistered();
  const snapshot: ContractSnapshot = {};
  for (const operation of operationRegistry.list()) {
    if (operation.catalogId !== BUILT_IN_CATALOG_ID) continue;
    snapshot[operation.id] = operationContract(operation);
  }
  return snapshot;
}

export const readContractSnapshot = (file: string = CONTRACTS_SNAPSHOT): ContractSnapshot => (
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as ContractSnapshot : {}
);

/** Breaking changes and removed ids, compared with the committed snapshot. */
export const compareWithSnapshot = (snapshot: ContractSnapshot, current: ContractSnapshot): ContractProblem[] => {
  const problems: ContractProblem[] = [];
  for (const [operationId, saved] of Object.entries(snapshot)) {
    const now = current[operationId];
    if (!now) {
      problems.push({ operationId, kind: 'removed', detail: ADVICE_REMOVED });
      continue;
    }
    for (const change of compareContracts(saved, now).breaking) {
      problems.push({ operationId, kind: 'breaking', detail: `${change} (${ADVICE_BREAKING})` });
    }
  }
  return problems.sort((a, b) => a.operationId.localeCompare(b.operationId) || a.detail.localeCompare(b.detail));
};

/** Ids that are new, or changed additively, since the snapshot (taken in by --write). */
export const snapshotDrift = (snapshot: ContractSnapshot, current: ContractSnapshot): string[] => Object.keys(current)
  .filter((operationId) => !snapshot[operationId] || JSON.stringify(snapshot[operationId]) !== JSON.stringify(current[operationId]))
  .sort();

export type WriteResult = { ok: true; snapshot: ContractSnapshot } | { ok: false; problems: ContractProblem[] };

/**
 * The snapshot --write would store: refused while a breaking change remains, and while an id was
 * removed unless `allowRemoved`. Removed ids are dropped only with `allowRemoved`.
 */
export const nextSnapshot = (snapshot: ContractSnapshot, current: ContractSnapshot, allowRemoved: boolean): WriteResult => {
  const problems = compareWithSnapshot(snapshot, current).filter((problem) => problem.kind === 'breaking' || !allowRemoved);
  if (problems.length > 0) return { ok: false, problems };
  const next: ContractSnapshot = {};
  for (const operationId of Object.keys(current).sort()) next[operationId] = current[operationId]!;
  return { ok: true, snapshot: next };
};

export const renderSnapshot = (snapshot: ContractSnapshot): string => `${JSON.stringify(snapshot, null, 2)}\n`;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const snapshot = readContractSnapshot();
  const current = await computeCurrentContracts();
  const print = (problems: readonly ContractProblem[]) => {
    for (const problem of problems) console.log(`${problem.operationId} [${problem.kind}] ${problem.detail}`);
  };
  if (process.argv.includes('--write')) {
    const result = nextSnapshot(snapshot, current, process.argv.includes('--allow-removed'));
    if (!result.ok) {
      print(result.problems);
      console.log(`Not written: ${result.problems.length} problems.`);
      process.exit(1);
    }
    fs.writeFileSync(CONTRACTS_SNAPSHOT, renderSnapshot(result.snapshot));
    console.log(`Wrote ${path.relative(REPO_ROOT, CONTRACTS_SNAPSHOT)} (${Object.keys(result.snapshot).length} operations).`);
  } else {
    const problems = compareWithSnapshot(snapshot, current);
    print(problems);
    console.log(`${problems.length} problems; ${snapshotDrift(snapshot, current).length} new or additive ids to take in with --write.`);
  }
  process.exit(0);
}
