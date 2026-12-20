import { createHash } from 'node:crypto';
import { z } from 'zod';
import type {
  DbEnrichmentDomainMember,
  DbEnrichmentDomainMemberSource,
  DbEnrichmentKnowledge,
  DbEnrichmentObjectType,
  DbEnrichmentSettings,
  DbEnrichmentTermRef,
} from '../../../shared/api/contracts/db-enrichment';
import type { DraftTaskRoute } from '../ai/localModels/draftTasks';
import { completeDraftTask } from '../ai/localModels/structuredDraft';
import { isAiBudgetExceededError } from '../../../core/ai/usage/aiUsageMeter';
import * as domainRepository from '../../domain/db-enrichment/dbEnrichmentDomainRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import { singularToken } from '../../domain/db-enrichment/dbEnrichmentNames';

/**
 * #112 Phase 4 — business domains and the glossary. Objects are grouped by what their names start
 * with (house prefixes and kind tokens such as tbl_ or usp_ skipped), objects whose names say
 * nothing join the domain their relations and dependencies lead to, and a model names and
 * describes each domain, moves objects that do not fit and lists the business terms of it.
 * Everything is read from the stored knowledge; the documented database is not touched.
 */

type DomainSettings = DbEnrichmentSettings['domains'];

/** The domain of objects no name group or relation placed. */
export const OTHER_DOMAIN_KEY = 'other';

export const objectKey = (objectType: string, objectName: string): string => `${objectType}:${objectName.toLowerCase()}`;

const bareName = (name: string): string => (name.split('.').pop() ?? name).replace(/[[\]"`]/g, '');

export { singularToken };

/** Lower-case words of an object name in order: `dbo.tblCustomerOrders` → customer, order (tbl skipped). */
export const nameTokens = (name: string, ignored: Set<string>): string[] => bareName(name)
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  .replace(/([A-Za-z])(\d)/g, '$1 $2')
  .split(/[^A-Za-z0-9\u0600-\u06FF]+/)
  .map((part) => part.toLowerCase())
  .filter((part) => part.length > 0 && !/^\d+$/.test(part))
  .map(singularToken)
  .filter((part) => !ignored.has(part));

export type ClusterObject = { objectType: DbEnrichmentObjectType; objectName: string; importance: number | null };

/** An undirected weighted link between two objects (by objectKey). */
export type ClusterEdge = { a: string; b: string; weight: number };

export type Cluster = { key: string; members: DbEnrichmentDomainMember[]; cohesion: number | null };

export type ClusterInput = {
  objects: ClusterObject[];
  edges: ClusterEdge[];
  settings: DomainSettings;
  /** Placements that stay: a person's, or the model's from an earlier run. */
  pinned: Map<string, { key: string; source: DbEnrichmentDomainMemberSource }>;
  /** Keys of domains a person removed: their name group is no domain any more. */
  dismissedKeys: Set<string>;
};

const buildAdjacency = (edges: ClusterEdge[]): Map<string, Map<string, number>> => {
  const adjacency = new Map<string, Map<string, number>>();
  const add = (from: string, to: string, weight: number) => {
    const row = adjacency.get(from) ?? new Map<string, number>();
    row.set(to, Math.max(row.get(to) ?? 0, weight));
    adjacency.set(from, row);
  };
  for (const edge of edges) {
    if (edge.a === edge.b || edge.weight <= 0) continue;
    add(edge.a, edge.b, edge.weight);
    add(edge.b, edge.a, edge.weight);
  }
  return adjacency;
};

/** Share of the members' link weight that stays inside the domain; null when no member has a link. */
export const domainCohesion = (memberKeys: string[], adjacency: Map<string, Map<string, number>>): number | null => {
  const inside = new Set(memberKeys);
  let internal = 0;
  let total = 0;
  for (const key of memberKeys) {
    for (const [other, weight] of adjacency.get(key) ?? []) {
      total += weight;
      if (inside.has(other)) internal += weight;
    }
  }
  return total > 0 ? Math.round((internal / total) * 1000) / 1000 : null;
};

/** Groups objects into domains: name groups first, then relations and dependencies, the rest in "other". */
export const clusterObjects = (input: ClusterInput): Cluster[] => {
  const { settings } = input;
  const ignored = new Set(settings.ignoredNameTokens.map((token) => token.toLowerCase()));
  const keyOf = new Map(input.objects.map((object) => [objectKey(object.objectType, object.objectName), object]));
  const tokens = new Map([...keyOf].map(([key, object]) => [key, nameTokens(object.objectName, ignored)]));

  // A first token most objects share is a house prefix (base_, app_), not a domain: skip it (twice at most).
  for (let round = 0; round < 2 && tokens.size >= settings.minDomainSize * 2; round += 1) {
    const counts = new Map<string, number>();
    for (const list of tokens.values()) if (list.length > 1) counts.set(list[0], (counts.get(list[0]) ?? 0) + 1);
    const house = [...counts].filter(([, count]) => count / tokens.size >= settings.housePrefixShare).map(([token]) => token);
    if (house.length === 0) break;
    const houseSet = new Set(house);
    for (const [key, list] of tokens) if (list.length > 1 && houseSet.has(list[0])) tokens.set(key, list.slice(1));
  }

  const assignment = new Map<string, { key: string; source: DbEnrichmentDomainMemberSource }>();
  for (const [key, placement] of input.pinned) if (keyOf.has(key)) assignment.set(key, placement);

  const groups = new Map<string, string[]>();
  for (const [key, list] of tokens) {
    if (assignment.has(key) || list.length === 0 || input.dismissedKeys.has(list[0])) continue;
    groups.set(list[0], [...(groups.get(list[0]) ?? []), key]);
  }
  for (const [groupKey, members] of groups) {
    if (members.length < settings.minDomainSize) continue;
    for (const key of members) assignment.set(key, { key: groupKey, source: 'prefix' });
  }

  // Objects whose names placed them nowhere follow their links, a few rounds so placements spread.
  const adjacency = buildAdjacency(input.edges);
  for (let round = 0; round < 3; round += 1) {
    let changed = false;
    for (const key of keyOf.keys()) {
      if (assignment.has(key)) continue;
      const weights = new Map<string, number>();
      for (const [other, weight] of adjacency.get(key) ?? []) {
        const placed = assignment.get(other);
        if (placed && placed.key !== OTHER_DOMAIN_KEY) weights.set(placed.key, (weights.get(placed.key) ?? 0) + weight);
      }
      const best = [...weights].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      if (best) {
        assignment.set(key, { key: best[0], source: 'graph' });
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const key of keyOf.keys()) if (!assignment.has(key)) assignment.set(key, { key: OTHER_DOMAIN_KEY, source: 'graph' });

  const byDomain = new Map<string, string[]>();
  for (const [key, placement] of assignment) byDomain.set(placement.key, [...(byDomain.get(placement.key) ?? []), key]);

  // A domain too large splits by the next name token where the parts are big enough.
  for (const [domainKey, members] of [...byDomain]) {
    if (domainKey === OTHER_DOMAIN_KEY || members.length <= settings.maxDomainSize) continue;
    const parts = new Map<string, string[]>();
    for (const key of members) {
      if (assignment.get(key)!.source !== 'prefix') continue;
      const next = tokens.get(key)![1];
      if (next) parts.set(next, [...(parts.get(next) ?? []), key]);
    }
    for (const [token, keys] of parts) {
      if (keys.length < settings.minDomainSize) continue;
      const splitKey = `${domainKey}_${token}`;
      byDomain.set(splitKey, keys);
      for (const key of keys) assignment.set(key, { key: splitKey, source: 'prefix' });
      byDomain.set(domainKey, byDomain.get(domainKey)!.filter((key) => !keys.includes(key)));
    }
  }

  const importance = (key: string) => keyOf.get(key)?.importance ?? 0;
  return [...byDomain]
    .filter(([, members]) => members.length > 0)
    .map(([key, members]) => {
      const sorted = [...members].sort((a, b) => importance(b) - importance(a) || a.localeCompare(b));
      return {
        key,
        members: sorted.map((member) => ({
          objectType: keyOf.get(member)!.objectType,
          objectName: keyOf.get(member)!.objectName,
          source: assignment.get(member)!.source,
        })),
        cohesion: domainCohesion(members, adjacency),
      };
    })
    .sort((a, b) => (a.key === OTHER_DOMAIN_KEY ? 1 : 0) - (b.key === OTHER_DOMAIN_KEY ? 1 : 0)
      || b.members.length - a.members.length || a.key.localeCompare(b.key));
};

/** The links between objects the knowledge holds: relations, dependencies, what definitions read and write, trigger tables. */
export const buildEdges = (knowledge: DbEnrichmentKnowledge[], settings: DomainSettings): ClusterEdge[] => {
  const byName = new Map<string, string>();
  for (const object of knowledge) {
    const name = object.objectName.toLowerCase();
    // A table wins over a view of the same name.
    if (!byName.has(name) || object.objectType === 'TABLE') byName.set(name, objectKey(object.objectType, object.objectName));
  }
  const resolve = (name: string) => byName.get(bareName(name).toLowerCase());
  const edges: ClusterEdge[] = [];
  for (const object of knowledge) {
    const from = objectKey(object.objectType, object.objectName);
    for (const relation of object.relations) {
      const to = resolve(relation.toTable);
      if (to) edges.push({ a: from, b: to, weight: settings.relationWeight * relation.confidence });
    }
    for (const ref of object.dependsOn) edges.push({ a: from, b: objectKey(ref.objectType, ref.objectName), weight: settings.dependencyWeight });
    for (const name of [...(object.definitionInsight?.reads ?? []), ...(object.definitionInsight?.writes ?? [])]) {
      const to = resolve(name);
      if (to) edges.push({ a: from, b: to, weight: settings.dependencyWeight });
    }
    if (object.parentObject) {
      const to = resolve(object.parentObject);
      if (to) edges.push({ a: from, b: to, weight: settings.relationWeight });
    }
  }
  return edges;
};

export const membersHash = (members: DbEnrichmentDomainMember[]): string => createHash('sha256')
  .update(members.map((member) => objectKey(member.objectType, member.objectName)).sort().join('\n'))
  .digest('hex');

/** `order_item` → `Order item`: the name of a domain no model named. */
export const humanizeDomainKey = (key: string): string => {
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.length > 0 ? `${words[0].toUpperCase()}${words.slice(1)}` : key;
};

const LANGUAGE_NAME: Record<DbEnrichmentSettings['knowledgeLanguage'], string> = { en: 'English', fa: 'Persian', ar: 'Arabic' };

const domainAnswerSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  misfits: z.array(z.object({ objectName: z.string(), domainKey: z.string() })).optional(),
  terms: z.array(z.object({
    term: z.string().min(1),
    definition: z.string().min(1),
    synonyms: z.array(z.string()).optional(),
    objects: z.array(z.object({ objectName: z.string(), columnName: z.string().optional() })).optional(),
  })).optional(),
});
export type DomainAnswer = z.infer<typeof domainAnswerSchema>;

export const buildDomainSystemPrompt = (settings: DbEnrichmentSettings): string => `You organize the documentation of a database by business domain.
You get the objects of one domain (grouped by their names and relations) and the keys of the other domains.
Write in ${LANGUAGE_NAME[settings.knowledgeLanguage]}. Reply with JSON only:
{"name": "...", "description": "...", "misfits": [{"objectName": "...", "domainKey": "..."}], "terms": [{"term": "...", "definition": "...", "synonyms": ["..."], "objects": [{"objectName": "...", "columnName": "..."}]}]}
- name: 1 to 4 words naming the area of the business, not the technical prefix.
- description: 1 to 3 sentences on what this area covers and how its objects work together.
- misfits: only objects of this domain that clearly belong to one of the other listed domains, with that domain's key.
- terms: at most ${settings.domains.termsPerDomain} words of the business a user of this database would use for this area: the word, what it means here, other words and the abbreviations used in names for it, and the objects (and columns) where it lives.
Use only object and column names that are given. Leave out terms that only restate a column name.`;

const truncate = (text: string | null | undefined, max: number): string => {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

export const buildDomainUserContent = (
  cluster: Cluster,
  knowledgeByKey: Map<string, DbEnrichmentKnowledge>,
  others: Cluster[],
  settings: DomainSettings,
): string => {
  const shown = cluster.members.slice(0, settings.objectsPerPrompt);
  const lines = shown.map((member) => {
    const known = knowledgeByKey.get(objectKey(member.objectType, member.objectName));
    const columns = (known?.columns ?? []).slice(0, 15).map((column) => column.columnName);
    const purpose = truncate(known?.tablePurpose, 200);
    return `- ${member.objectType} ${member.objectName}${purpose ? `: ${purpose}` : ''}${columns.length > 0 ? ` | columns: ${columns.join(', ')}` : ''}`;
  });
  const otherLines = others
    .filter((other) => other.key !== cluster.key && other.key !== OTHER_DOMAIN_KEY)
    .slice(0, 80)
    .map((other) => `- ${other.key} (${other.members.slice(0, 3).map((member) => member.objectName).join(', ')})`);
  return [
    `Domain key: ${cluster.key}`,
    `Objects (${shown.length} of ${cluster.members.length}, the most important first):`,
    ...lines,
    '',
    otherLines.length > 0 ? 'Other domains:' : 'There are no other domains.',
    ...otherLines,
  ].join('\n');
};

const extractJson = (text: string): unknown => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
};

export type OrganizeContext = {
  dataSourceId: string;
  runId: number | null;
  settings: DbEnrichmentSettings;
  /** The run's models, cheapest first; empty = no model (names come from the keys, no glossary). */
  ladder: DraftTaskRoute[];
  /** Ask the model about every domain, not only those whose objects changed (full and organize runs). */
  forceModel: boolean;
  emit: (message: string) => Promise<void>;
  /** For tests: replaces the model call. */
  ask?: (system: string, userContent: string, route: DraftTaskRoute) => Promise<DomainAnswer | null>;
};

/** Asks the ladder's models in turn until one gives a valid answer; a spent budget is thrown. */
const askDomain = async (ctx: OrganizeContext, system: string, userContent: string): Promise<DomainAnswer | null> => {
  for (const route of ctx.ladder) {
    try {
      if (ctx.ask) {
        const answer = await ctx.ask(system, userContent, route);
        if (answer) return answer;
        continue;
      }
      const completion = await completeDraftTask({
        route,
        messages: [{ role: 'user', content: userContent }],
        system,
        schema: domainAnswerSchema,
        schemaName: 'domain_description',
      });
      const parsed = domainAnswerSchema.safeParse(completion.value ?? extractJson(completion.text));
      if (parsed.success) return parsed.data;
    } catch (error) {
      if (isAiBudgetExceededError(error)) throw error;
      await ctx.emit(`Model ${route.modelId} failed on a domain (${error instanceof Error ? error.message.slice(0, 200) : 'error'}).`);
    }
  }
  return null;
};

export type OrganizeResult = { domains: number; named: number; moved: number; terms: number; failed: number };

type MergedTerm = domainRepository.TermWrite;

/** Groups the objects into domains, names them and gathers the glossary; writes both. */
export const organizeDataSource = async (ctx: OrganizeContext): Promise<OrganizeResult> => {
  const { settings, dataSourceId } = ctx;
  const domainSettings = settings.domains;
  const knowledge = (await itemRepository.listKnowledgeForDataSource(dataSourceId)).filter((object) => object.status !== 'out-of-scope');
  const knowledgeByKey = new Map(knowledge.map((object) => [objectKey(object.objectType, object.objectName), object]));
  const stored = await domainRepository.listDomains(dataSourceId);
  const storedByKey = new Map(stored.map((domain) => [domain.key, domain]));

  // A person's placements always stay; the model's stay until a full or organize run asks again.
  const pinned = new Map<string, { key: string; source: DbEnrichmentDomainMemberSource }>();
  for (const domain of stored) {
    if (domain.status === 'dismissed') continue;
    for (const member of domain.members) {
      if (member.source === 'human' || (member.source === 'model' && !ctx.forceModel)) {
        pinned.set(objectKey(member.objectType, member.objectName), { key: domain.key, source: member.source });
      }
    }
  }
  const dismissedKeys = new Set(stored.filter((domain) => domain.status === 'dismissed').map((domain) => domain.key));

  const edges = buildEdges(knowledge, domainSettings);
  const clusters = clusterObjects({
    objects: knowledge.map((object) => ({ objectType: object.objectType, objectName: object.objectName, importance: object.importance })),
    edges,
    settings: domainSettings,
    pinned,
    dismissedKeys,
  });
  await ctx.emit(`Grouped ${knowledge.length} object(s) into ${clusters.length} domain(s).`);

  const useModel = domainSettings.useModel && ctx.ladder.length > 0;
  const system = buildDomainSystemPrompt(settings);
  const answers = new Map<string, DomainAnswer>();
  const askedKeys = new Set<string>();
  let failed = 0;
  let budgetSpent = false;
  if (useModel) {
    for (const cluster of clusters) {
      if (cluster.key === OTHER_DOMAIN_KEY) continue;
      const before = storedByKey.get(cluster.key);
      if (!ctx.forceModel && before && before.membersHash === membersHash(cluster.members)) continue;
      try {
        const answer = await askDomain(ctx, system, buildDomainUserContent(cluster, knowledgeByKey, clusters, domainSettings));
        askedKeys.add(cluster.key);
        if (answer) answers.set(cluster.key, answer);
        else failed += 1;
      } catch (error) {
        if (!isAiBudgetExceededError(error)) throw error;
        budgetSpent = true;
        await ctx.emit('The AI budget for this period is spent; naming domains stopped.');
        break;
      }
    }
  } else if (domainSettings.useModel) {
    await ctx.emit('No allowed AI model is available: domains are named after their keys and no glossary was gathered.');
  }

  // The model's moves: an object that fits another domain better goes there (a person's placements stay).
  const clusterByKey = new Map(clusters.map((cluster) => [cluster.key, cluster]));
  let moved = 0;
  for (const [key, answer] of answers) {
    for (const misfit of answer.misfits ?? []) {
      const target = clusterByKey.get(misfit.domainKey);
      const source = clusterByKey.get(key)!;
      if (!target || target.key === key || target.key === OTHER_DOMAIN_KEY) continue;
      const index = source.members.findIndex((member) => member.objectName.toLowerCase() === bareName(misfit.objectName).toLowerCase());
      if (index < 0 || source.members[index].source === 'human') continue;
      const [member] = source.members.splice(index, 1);
      target.members.push({ ...member, source: 'model' });
      moved += 1;
    }
  }
  const adjacency = buildAdjacency(edges);
  let named = 0;
  const keep: string[] = [];
  for (const cluster of clusters) {
    if (cluster.members.length === 0) continue;
    const before = storedByKey.get(cluster.key);
    const answer = answers.get(cluster.key);
    const personOwned = before ? domainRepository.isPersonStatus(before.status) : false;
    const useAnswer = Boolean(answer) && !personOwned;
    if (useAnswer) named += 1;
    const fallbackName = cluster.key === OTHER_DOMAIN_KEY ? 'Other' : humanizeDomainKey(cluster.key);
    keep.push(cluster.key);
    await domainRepository.upsertDomain(dataSourceId, ctx.runId, {
      key: cluster.key,
      name: useAnswer ? answer!.name.trim() : before?.name ?? fallbackName,
      description: useAnswer ? answer!.description.trim() || null : before?.description ?? null,
      members: cluster.members,
      membersHash: membersHash(cluster.members),
      cohesion: domainCohesion(cluster.members.map((member) => objectKey(member.objectType, member.objectName)), adjacency),
      confidence: personOwned ? before!.confidence : (useAnswer || before?.description ? domainSettings.inferredConfidence : domainSettings.inferredConfidence / 2),
      status: before?.status ?? 'inferred',
    });
  }
  await domainRepository.removeInferredDomainsExcept(dataSourceId, keep);

  // Glossary: the terms of every domain asked this run, merged by word; refs only to real objects and columns.
  const merged = new Map<string, MergedTerm>();
  for (const [domainKey, answer] of answers) {
    for (const entry of answer.terms ?? []) {
      const termKey = domainRepository.termKeyOf(entry.term);
      if (!termKey) continue;
      const refs: DbEnrichmentTermRef[] = [];
      for (const ref of entry.objects ?? []) {
        const object = knowledge.find((candidate) => candidate.objectName.toLowerCase() === bareName(ref.objectName).toLowerCase());
        if (!object) continue;
        const column = ref.columnName ? object.columns.find((candidate) => candidate.columnName.toLowerCase() === ref.columnName!.toLowerCase()) : undefined;
        refs.push({ objectType: object.objectType, objectName: object.objectName, ...(column ? { columnName: column.columnName } : {}) });
      }
      const synonyms = (entry.synonyms ?? []).map((synonym) => synonym.trim()).filter((synonym) => synonym && domainRepository.termKeyOf(synonym) !== termKey);
      const existing = merged.get(termKey);
      if (!existing) {
        merged.set(termKey, {
          term: entry.term.trim(),
          definition: entry.definition.trim(),
          synonyms: [...new Map(synonyms.map((synonym) => [synonym.toLowerCase(), synonym])).values()],
          domainKeys: [domainKey],
          refs,
          confidence: domainSettings.inferredConfidence,
          status: 'inferred',
        });
        continue;
      }
      const seenSynonyms = new Set(existing.synonyms.map((synonym) => synonym.toLowerCase()));
      for (const synonym of synonyms) if (!seenSynonyms.has(synonym.toLowerCase())) existing.synonyms.push(synonym);
      if (!existing.domainKeys.includes(domainKey)) existing.domainKeys.push(domainKey);
      const seenRefs = new Set(existing.refs.map((ref) => `${objectKey(ref.objectType, ref.objectName)}.${ref.columnName ?? ''}`));
      for (const ref of refs) if (!seenRefs.has(`${objectKey(ref.objectType, ref.objectName)}.${ref.columnName ?? ''}`)) existing.refs.push(ref);
    }
  }
  let terms = 0;
  for (const term of merged.values()) {
    if (await domainRepository.upsertInferredTerm(dataSourceId, ctx.runId, term)) terms += 1;
  }
  // An engine term not given again goes when every domain it came from was asked again or is gone.
  const liveKeys = new Set(keep);
  const stale = (await domainRepository.listTerms(dataSourceId)).filter((term) => (
    term.status === 'inferred'
    && !merged.has(domainRepository.termKeyOf(term.term))
    && term.domainKeys.every((key) => askedKeys.has(key) || !liveKeys.has(key))
  ));
  await domainRepository.removeTerms(dataSourceId, stale.map((term) => term.id));

  await ctx.emit(
    `Domains: ${keep.length}, ${named} named by the model, ${moved} object(s) moved; glossary: ${terms} term(s) written${failed > 0 ? `; ${failed} domain(s) got no valid answer` : ''}${budgetSpent ? '; stopped by the AI budget' : ''}.`,
  );
  return { domains: keep.length, named, moved, terms, failed };
};
