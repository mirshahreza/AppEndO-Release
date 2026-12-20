import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentDocumentation,
  type DbEnrichmentSettings,
} from '../../../../shared/api/contracts/db-enrichment';
import type { DraftTaskRoute } from '../../ai/localModels/draftTasks';
import { loadExportLabels } from '../dbEnrichmentExportLabels';
import { buildExportGroups, buildMermaidErDiagram } from '../dbEnrichmentExportModel';
import { renderDbEnrichmentMarkdownFiles, renderDbEnrichmentMarkdownZip } from '../dbEnrichmentMarkdown';
import { renderDbEnrichmentWord } from '../dbEnrichmentWord';
import { renderDbEnrichmentHtml } from '../dbEnrichmentHtml';
import {
  batchTexts,
  collectDocumentationTexts,
  localizeDocumentation,
  translateDocumentation,
  translationStatus,
} from '../dbEnrichmentTranslation';

const stored = new Map<string, string>();

vi.mock('../../../domain/db-enrichment/dbEnrichmentTranslationRepository', () => {
  const hashOf = (text: string) => `h:${text.trim()}`;
  return {
    translationHashOf: hashOf,
    findTranslations: vi.fn(async (language: string, hashes: string[]) => {
      const found = new Map<string, string>();
      for (const hash of hashes) {
        const value = stored.get(`${language}|${hash}`);
        if (value !== undefined) found.set(hash, value);
      }
      return found;
    }),
    saveTranslations: vi.fn(async (language: string, entries: { sourceText: string; translatedText: string }[]) => {
      for (const entry of entries) stored.set(`${language}|${hashOf(entry.sourceText)}`, entry.translatedText);
    }),
  };
});

const settings: DbEnrichmentSettings = DEFAULT_DB_ENRICHMENT_SETTINGS;

const documentation = (patch: Partial<DbEnrichmentDocumentation> = {}): DbEnrichmentDocumentation => ({
  dataSourceId: 'ds-1',
  dataSourceName: 'Main DB',
  dataSourceType: 'SQL Server',
  generatedAt: '2026-12-19T10:00:00.000Z',
  language: 'en',
  metrics: {
    dataSourceId: 'ds-1', readiness: 'usable', coverage: 0.8, confidence: 0.7, verified: 0.1,
    itemsTotal: 10, itemsDescribed: 8, itemsVerified: 1, itemsOutOfScope: 0, objectsTotal: 3,
    byObjectType: [
      { objectType: 'TABLE', total: 2, described: 2, outOfScope: 0 },
      { objectType: 'PROCEDURE', total: 1, described: 0, outOfScope: 0 },
    ],
    openQuestionCount: 1, blockingQuestionCount: 0, enrichedAt: null, lastRun: null,
  },
  objects: [
    {
      objectType: 'TABLE', objectName: 'orders', purpose: 'Customer orders.', confidence: 0.8, status: 'inferred', importance: 0.9,
      rowCount: 50000, parentObject: null, definition: null, dependsOn: [], usedBy: [{ objectType: 'PROCEDURE', objectName: 'usp_close' }],
      columns: [
        { name: 'id', dataType: 'int', isPrimaryKey: true, nullable: false, meaning: 'Order number.', confidence: 0.9, confidenceBasis: 'template', status: 'inferred' },
        { name: 'customer_id', dataType: 'int', isPrimaryKey: false, nullable: false, meaning: 'Who ordered | buyer', confidence: 0.7, confidenceBasis: 'value_sampled', status: 'inferred', valueGlossary: [{ value: '1', meaning: 'open' }] },
      ],
      parameters: [],
      relations: [{ fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id', intent: 'The buyer.', confidence: 1, source: 'declared' }],
    },
    {
      objectType: 'TABLE', objectName: 'customers', purpose: 'People who buy.', confidence: 0.8, status: 'inferred', importance: 0.5,
      rowCount: 900, parentObject: null, definition: null, dependsOn: [], usedBy: [],
      columns: [{ name: 'id', dataType: 'int', isPrimaryKey: true, nullable: false, meaning: 'Customer number.', confidence: 0.9, confidenceBasis: 'template', status: 'inferred' }],
      parameters: [], relations: [],
    },
    {
      objectType: 'PROCEDURE', objectName: 'usp_close', purpose: null, confidence: null, status: 'pending', importance: 0.1,
      rowCount: null, parentObject: null, definition: 'CREATE PROCEDURE usp_close AS UPDATE orders SET state = 2',
      dependsOn: [{ objectType: 'TABLE', objectName: 'orders' }], usedBy: [],
      columns: [], parameters: [{ name: '@id', dataType: 'int', meaning: 'The order to close.', confidence: 0.6, status: 'inferred' }], relations: [],
      definitionInsight: { reads: [], writes: ['orders'], rules: ['Only open orders.'], filters: [], whenToUse: 'When an order ships.', grounded: true, ungroundedNames: [] },
    },
  ],
  questions: [
    { id: 1, status: 'open', kind: 'value_glossary', reason: ['Value 3 is rare.'], answer: null, objectName: 'orders', columnName: 'state', question: 'What is state 3?' },
    { id: 2, status: 'answered', kind: 'table_purpose', reason: [], answer: 'Yes.', objectName: 'orders', columnName: null, question: 'Answered already.' },
  ] as unknown as DbEnrichmentDocumentation['questions'],
  domains: [{
    key: 'sales',
    name: 'Sales',
    description: 'Orders and the people who place them.',
    cohesion: 0.8,
    members: [
      { objectType: 'TABLE', objectName: 'orders' },
      { objectType: 'TABLE', objectName: 'customers' },
    ],
  }],
  glossary: [{ term: 'Order', definition: 'A confirmed purchase.', synonyms: ['purchase'], domainKeys: ['sales'] }],
  ...patch,
});

beforeEach(() => {
  stored.clear();
});

describe('export groups and diagram', () => {
  it('puts objects in their domains, the rest in "not grouped"; before domains, one group per type', () => {
    const labels = loadExportLabels('en');
    const groups = buildExportGroups(documentation(), labels);
    expect(groups.map((group) => [group.key, group.objects.map((object) => object.objectName)])).toEqual([
      ['sales', ['orders', 'customers']],
      ['not-grouped', ['usp_close']],
    ]);
    const byType = buildExportGroups(documentation({ domains: [] }), labels);
    expect(byType.map((group) => group.title)).toEqual(['Tables', 'Stored procedures']);
  });

  it('draws the tables of a group with their keys and the relations between them', () => {
    const diagram = buildMermaidErDiagram(documentation().objects, 40) ?? '';
    expect(diagram).toContain('erDiagram');
    expect(diagram).toContain('  orders {\n    int id PK\n    int customer_id FK\n  }');
    expect(diagram).toContain('customers ||--o{ orders : "customer_id"');
    expect(buildMermaidErDiagram(documentation().objects, 1)).not.toContain('customers {');
    expect(buildMermaidErDiagram([documentation().objects[2]], 40)).toBeNull();
  });
});

describe('Markdown export', () => {
  it('writes README, one file per domain with a diagram, the catalog, the glossary and the open questions', async () => {
    const files = renderDbEnrichmentMarkdownFiles(documentation(), loadExportLabels('en'), settings);
    expect(files.map((file) => file.path)).toEqual([
      'README.md', 'domains/01-sales.md', 'domains/02-not-grouped.md', 'routines.md', 'glossary.md', 'questions.md',
    ]);
    const content = new Map(files.map((file) => [file.path, file.content]));
    expect(content.get('README.md')).toContain('# Main DB — Database Documentation');
    expect(content.get('README.md')).toContain('| Coverage | 80% (8 of 10) |');
    expect(content.get('README.md')).toContain('- [Sales](domains/01-sales.md) — 2 objects');
    expect(content.get('domains/01-sales.md')).toContain('```mermaid\nerDiagram');
    expect(content.get('domains/01-sales.md')).toContain('Who ordered \\| buyer (1 = open)');
    expect(content.get('domains/02-not-grouped.md')).toContain('```sql\nCREATE PROCEDURE usp_close');
    expect(content.get('routines.md')).toContain('**When to use:** When an order ships.');
    expect(content.get('glossary.md')).toContain('| **Order** | A confirmed purchase. | purchase | Sales |');
    expect(content.get('questions.md')).toContain('- **orders.state** — What is state 3?');
    expect(content.get('questions.md')).not.toContain('Answered already.');

    const zip = await JSZip.loadAsync(await renderDbEnrichmentMarkdownZip(documentation(), loadExportLabels('en'), settings));
    expect(Object.keys(zip.files)).toContain('domains/01-sales.md');
  });

  it('leaves definitions out when the setting says so, and uses the export language for fixed words', () => {
    const noDefinitions = { ...settings, export: { ...settings.export, includeDefinitions: false } };
    const files = renderDbEnrichmentMarkdownFiles(documentation(), loadExportLabels('fa'), noDefinitions);
    const all = files.map((file) => file.content).join('\n');
    expect(all).not.toContain('CREATE PROCEDURE');
    expect(files.find((file) => file.path === 'glossary.md')?.content).toContain('# واژه‌نامه');
  });
});

describe('Word and HTML exports', () => {
  it('builds a .docx with the domains, the glossary and right-to-left paragraphs in Persian', async () => {
    const buffer = await renderDbEnrichmentWord(documentation(), loadExportLabels('fa'), settings);
    expect(buffer.subarray(0, 2).toString()).toBe('PK');
    const xml = await (await JSZip.loadAsync(buffer)).file('word/document.xml')?.async('string') ?? '';
    expect(xml).toContain('<w:bidi/>');
    expect(xml).toContain('Sales');
    expect(xml).toContain('A confirmed purchase.');
    expect(xml).toContain('usp_close');
    expect(xml).toContain('TOC');
  });

  it('builds one HTML page with the domains, the glossary and the open questions', () => {
    const html = renderDbEnrichmentHtml(documentation(), loadExportLabels('ar'));
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('id="group-sales"');
    expect(html).toContain('id="glossary"');
    expect(html).toContain('A confirmed purchase.');
    expect(html).toContain('What is state 3?');
    expect(html).not.toContain('Answered already.');
    expect(html).toContain('The order to close.');
  });
});

describe('translation at export time', () => {
  it('collects only prose: names, types and code stay out', () => {
    const texts = collectDocumentationTexts(documentation());
    expect(texts).toEqual(expect.arrayContaining([
      'Customer orders.', 'Order number.', 'open', 'The buyer.', 'The order to close.', 'Only open orders.',
      'When an order ships.', 'What is state 3?', 'Sales', 'Orders and the people who place them.', 'Order',
      'A confirmed purchase.', 'purchase',
    ]));
    expect(texts).not.toEqual(expect.arrayContaining(['orders', 'customer_id', 'int', 'Answered already.']));
  });

  it('translates missing texts in batches, stores them and reuses them', async () => {
    const asked: number[] = [];
    const ask = vi.fn(async (_system: string, userContent: string) => {
      const items = (JSON.parse(userContent) as { items: { id: number; text: string }[] }).items;
      asked.push(items.length);
      return { items: items.map((item) => ({ id: item.id, text: `FA ${item.text}` })) };
    });
    const tight = { ...settings, export: { ...settings.export, translationBatchSize: 5 } };
    const emit = vi.fn(async () => {});
    const route = { task: 'enrichment', modelId: 'gpt-cheap', routedToLocal: false } as unknown as DraftTaskRoute;
    const result = await translateDocumentation({ documentation: documentation(), language: 'fa', settings: tight, ladder: [route], emit, ask });
    const total = collectDocumentationTexts(documentation()).length;
    expect(result).toEqual({ total, translated: total, failed: 0, stopped: false });
    expect(asked.every((count) => count <= 5)).toBe(true);

    const status = await translationStatus(documentation(), 'fa');
    expect(status).toMatchObject({ language: 'fa', knowledgeLanguage: 'en', total, translated: total, missingChars: 0 });
    const { documentation: localized, untranslated } = await localizeDocumentation(documentation(), 'fa');
    expect(untranslated).toBe(0);
    expect(localized.language).toBe('fa');
    expect(localized.objects[0].purpose).toBe('FA Customer orders.');
    expect(localized.objects[0].objectName).toBe('orders');
    expect(localized.glossary[0].term).toBe('FA Order');

    ask.mockClear();
    await translateDocumentation({ documentation: documentation(), language: 'fa', settings: tight, ladder: [route], emit, ask });
    expect(ask).not.toHaveBeenCalled();
  });

  it('keeps texts the model left out in the knowledge language and counts them', async () => {
    const ask = vi.fn(async (_system: string, userContent: string) => {
      const items = (JSON.parse(userContent) as { items: { id: number; text: string }[] }).items;
      return { items: items.filter((item) => item.text !== 'Sales').map((item) => ({ id: item.id, text: `AR ${item.text}` })) };
    });
    const route = { task: 'enrichment', modelId: 'gpt-cheap', routedToLocal: false } as unknown as DraftTaskRoute;
    const result = await translateDocumentation({ documentation: documentation(), language: 'ar', settings, ladder: [route], emit: async () => {}, ask });
    expect(result.failed).toBe(1);
    const { documentation: localized, untranslated } = await localizeDocumentation(documentation(), 'ar');
    expect(untranslated).toBe(1);
    expect(localized.domains[0].name).toBe('Sales');
    expect(localized.domains[0].description).toBe('AR Orders and the people who place them.');
  });

  it('drops other words that translate to the same word, or to the term itself', async () => {
    const doc = documentation({ glossary: [{ term: 'Run', definition: 'One execution.', synonyms: ['Execution', 'Pass', 'Go'], domainKeys: [] }] });
    const ask = vi.fn(async (_system: string, userContent: string) => {
      const items = (JSON.parse(userContent) as { items: { id: number; text: string }[] }).items;
      const map: Record<string, string> = { Run: 'اجرا', Execution: 'اجرا', Pass: 'گذر', Go: 'گذر' };
      return { items: items.map((item) => ({ id: item.id, text: map[item.text] ?? item.text })) };
    });
    const route = { task: 'enrichment', modelId: 'gpt-cheap', routedToLocal: false } as unknown as DraftTaskRoute;
    await translateDocumentation({ documentation: doc, language: 'fa', settings, ladder: [route], emit: async () => {}, ask });
    const { documentation: localized } = await localizeDocumentation(doc, 'fa');
    expect(localized.glossary[0]).toMatchObject({ term: 'اجرا', synonyms: ['گذر'] });
  });

  it('does nothing when the export is in the knowledge language', async () => {
    const ask = vi.fn();
    const result = await translateDocumentation({ documentation: documentation(), language: 'en', settings, ladder: [], emit: async () => {}, ask });
    expect(result.total).toBe(0);
    expect(ask).not.toHaveBeenCalled();
    expect((await localizeDocumentation(documentation(), 'en')).documentation).toEqual(documentation());
  });

  it('splits by count and by size; a long text goes alone', () => {
    expect(batchTexts(['a', 'b', 'c'], 2, 100)).toEqual([['a', 'b'], ['c']]);
    expect(batchTexts(['aaaa', 'bb', 'cccccccc', 'd'], 10, 6)).toEqual([['aaaa', 'bb'], ['cccccccc'], ['d']]);
  });
});
