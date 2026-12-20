import type { SchemaRelationEdge } from '../../../shared/api/contracts/data-sources/schemaRelations';
import type { HarvestedObject } from './dbEnrichmentHarvest';

/**
 * #112 Phase 2 — Ordering: describe bottom-up, so what an object rests on is known before it is
 * described. A table comes after the tables it references (declared and inferred relations); a
 * view, procedure, function or trigger after the objects its definition uses. Among the objects
 * that are ready, the more important one goes first. A cycle is broken at its most important object.
 */

const keyOf = (objectType: string, objectName: string): string => `${objectType}:${objectName.toLowerCase()}`;

export const orderForDescribe = (
  objects: HarvestedObject[],
  inferredByTable: Map<string, SchemaRelationEdge[]> = new Map(),
): HarvestedObject[] => {
  const byKey = new Map(objects.map((object) => [keyOf(object.objectType, object.objectName), object]));
  const prerequisites = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();
  const link = (object: HarvestedObject, prerequisite: string) => {
    const self = keyOf(object.objectType, object.objectName);
    if (prerequisite === self || !byKey.has(prerequisite)) return;
    (prerequisites.get(self) ?? prerequisites.set(self, new Set()).get(self)!).add(prerequisite);
    (dependents.get(prerequisite) ?? dependents.set(prerequisite, new Set()).get(prerequisite)!).add(self);
  };
  for (const object of objects) {
    if (object.objectType === 'TABLE') {
      const edges = [...object.relations, ...(inferredByTable.get(object.objectName.toLowerCase()) ?? [])];
      for (const edge of edges) link(object, keyOf('TABLE', edge.toTable));
    } else {
      for (const ref of object.dependsOn) link(object, keyOf(ref.objectType, ref.objectName));
    }
  }

  const remaining = new Map(objects.map((object) => [keyOf(object.objectType, object.objectName), prerequisites.get(keyOf(object.objectType, object.objectName))?.size ?? 0]));
  const byImportance = (a: string, b: string): number => (
    (byKey.get(b)!.importance - byKey.get(a)!.importance) || a.localeCompare(b)
  );
  const ordered: HarvestedObject[] = [];
  const ready = [...remaining.entries()].filter(([, count]) => count === 0).map(([key]) => key).sort(byImportance);
  const done = new Set<string>();
  const release = (key: string) => {
    done.add(key);
    remaining.delete(key);
    ordered.push(byKey.get(key)!);
    for (const dependent of dependents.get(key) ?? []) {
      if (done.has(dependent) || !remaining.has(dependent)) continue;
      const left = (remaining.get(dependent) ?? 1) - 1;
      remaining.set(dependent, left);
      if (left === 0) ready.push(dependent);
    }
    ready.sort(byImportance);
  };
  while (remaining.size > 0) {
    const next = ready.shift();
    if (next !== undefined) {
      if (!done.has(next)) release(next);
      continue;
    }
    // A cycle: start it from its most important member.
    const [breaker] = [...remaining.keys()].sort(byImportance);
    release(breaker);
  }
  return ordered;
};
