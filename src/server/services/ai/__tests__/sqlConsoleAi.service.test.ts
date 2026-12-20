import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiSettings } from '../../../../shared/api/contracts/ai/types';
import { HttpError } from '../../../errors/HttpError';
import { aiManager } from '../../../../core/ai/AiManager';
import type { DataSourcesService } from '../../data-sources.service';
import { SqlConsoleAiService } from '../sqlConsoleAi.service';

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: vi.fn(),
    processChat: vi.fn(),
    resolveModel: vi.fn((modelId: string) => ({
      entry: {
        id: modelId,
        name: 'GPT Test',
        provider: 'openai',
        modelId: 'gpt-4.1',
        enabled: true,
        capabilities: { chat: true },
      },
    })),
  },
}));

// #31 decision 27 — the semantic layer marks statuses.owner_name personal.
vi.mock('../../data-api/edgeModelStore', () => ({
  listEdgeModels: () => [{
    id: 'em_statuses',
    dataSourceId: 'ds-1',
    objectType: 'TABLE',
    objectName: 'statuses',
    semantic: { columns: { owner_name: { personal: true } } },
  }],
}));

const CHAT_MODEL = {
  id: 'gpt-test',
  name: 'GPT Test',
  provider: 'openai' as const,
  modelId: 'gpt-4.1',
  enabled: true,
  capabilities: { chat: true },
};

const enabledSettings = {
  enabled: true,
  defaultModelId: 'gpt-test',
  models: [CHAT_MODEL],
} as unknown as AiSettings;

const makeFakeDataSourcesService = () => ({
  list: vi.fn().mockReturnValue({
    body: {
      success: true,
      items: [{ id: 'ds-1', name: 'Main DB', type: 'PostgreSQL' }],
      totalCount: 1,
    },
  }),
  listSchemaCatalog: vi.fn().mockResolvedValue({
    body: {
      success: true,
      catalog: {
        TABLE: ['users', 'orders'],
        VIEW: [],
        PROCEDURE: [],
        FUNCTION: [],
      },
    },
  }),
  listObjectFields: vi.fn().mockResolvedValue({
    body: {
      success: true,
      items: [
        { name: 'id', dataType: 'int', isPrimaryKey: true },
        { name: 'email', dataType: 'varchar', isPrimaryKey: false },
      ],
    },
  }),
  listObjectRelations: vi.fn().mockResolvedValue({
    body: {
      success: true,
      data: { focusObject: 'orders', objectType: 'TABLE', tables: [], relations: [] },
    },
  }),
  executeDataSourceQuery: vi.fn().mockResolvedValue({
    body: { success: true, data: [], count: 0, truncated: false },
  }),
}) as unknown as DataSourcesService;

describe('SqlConsoleAiService', () => {
  let fakeDataSourcesService: ReturnType<typeof makeFakeDataSourcesService>;
  let service: SqlConsoleAiService;

  beforeEach(() => {
    fakeDataSourcesService = makeFakeDataSourcesService();
    service = new SqlConsoleAiService(fakeDataSourcesService);
    vi.mocked(aiManager.getSettings).mockReset().mockReturnValue(enabledSettings);
    vi.mocked(aiManager.processChat).mockReset().mockResolvedValue(
      '{"text":"Here are the newest users","commands":["SELECT id, email FROM users ORDER BY id DESC"]}',
    );
  });

  it('requires prompt', async () => {
    await expect(service.assist({ prompt: '   ' })).rejects.toMatchObject({
      statusCode: 400,
      message: 'prompt is required.',
    } satisfies Partial<HttpError>);
  });

  it('answers without touching the schema when no data source is connected', async () => {
    const result = await service.assist({ prompt: 'show me the users' });

    expect(result.body.commands).toEqual(['SELECT id, email FROM users ORDER BY id DESC']);
    expect(fakeDataSourcesService.listSchemaCatalog).not.toHaveBeenCalled();
    expect(aiManager.processChat).toHaveBeenCalledWith(
      expect.any(Array),
      'gpt-test',
      expect.stringContaining('read-only SQL assistant'),
    );
    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('No data source is connected');
  });

  it('embeds the schema summary for the given data source', async () => {
    const result = await service.assist({
      prompt: 'newest users by id',
      dataSourceId: 'ds-1',
      sqlSnapshot: 'SELECT 1',
    });

    expect(fakeDataSourcesService.listSchemaCatalog).toHaveBeenCalledWith('ds-1');
    expect(result.body.text).toBe('Here are the newest users');
    expect(result.body.commands).toEqual(['SELECT id, email FROM users ORDER BY id DESC']);

    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('Target database dialect: PostgreSQL');
    expect(userContent).toContain('TABLE users (id PK:int, email:varchar)');
  });

  it('embeds foreign-key relationships so the model can join correctly', async () => {
    fakeDataSourcesService.listObjectRelations = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
      body: {
        success: true,
        data: {
          focusObject: name,
          objectType: 'TABLE',
          tables: [],
          relations: name === 'orders'
            ? [{ fromTable: 'orders', fromColumn: 'user_id', toTable: 'users', toColumn: 'id' }]
            : [],
        },
      },
    }));

    await service.assist({ prompt: 'orders for a user', dataSourceId: 'ds-1' });

    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('Relationships (foreign keys');
    expect(userContent).toContain('orders.user_id->users.id');
  });

  it('samples actual rows from a small foreign-key-target lookup table, generically (no gender/base_info hardcoding)', async () => {
    fakeDataSourcesService.listSchemaCatalog = vi.fn().mockResolvedValue({
      body: { success: true, catalog: { TABLE: ['orders', 'statuses'], VIEW: [], PROCEDURE: [], FUNCTION: [] } },
    });
    fakeDataSourcesService.listObjectFields = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
      body: {
        success: true,
        items: name === 'statuses'
          ? [{ name: 'id', dataType: 'text', isPrimaryKey: true }, { name: 'label', dataType: 'text', isPrimaryKey: false }]
          : [{ name: 'id', dataType: 'int', isPrimaryKey: true }, { name: 'status_code', dataType: 'text', isPrimaryKey: false }],
      },
    }));
    fakeDataSourcesService.listObjectRelations = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
      body: {
        success: true,
        data: {
          focusObject: name,
          objectType: 'TABLE',
          tables: [],
          relations: name === 'orders'
            ? [{ fromTable: 'orders', fromColumn: 'status_code', toTable: 'statuses', toColumn: 'id' }]
            : [],
        },
      },
    }));
    fakeDataSourcesService.executeDataSourceQuery = vi.fn().mockResolvedValue({
      body: {
        success: true,
        data: [{ id: 'S1', label: 'Open' }, { id: 'S2', label: 'Closed' }],
        count: 2,
        truncated: false,
      },
    });

    await service.assist({ prompt: 'orders that are open', dataSourceId: 'ds-1' });

    expect(fakeDataSourcesService.executeDataSourceQuery).toHaveBeenCalledWith({
      dataSourceId: 'ds-1',
      sql: 'SELECT * FROM statuses WHERE id IN (SELECT DISTINCT status_code FROM orders WHERE status_code IS NOT NULL) LIMIT 31',
    });
    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('Reference data for statuses');
    expect(userContent).toContain('"label":"Open"');
  });

  it('never samples row data from a foreign-key-target table with a sensitive-looking column', async () => {
    fakeDataSourcesService.listSchemaCatalog = vi.fn().mockResolvedValue({
      body: { success: true, catalog: { TABLE: ['orders', 'base_users'], VIEW: [], PROCEDURE: [], FUNCTION: [] } },
    });
    fakeDataSourcesService.listObjectFields = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
      body: {
        success: true,
        items: name === 'base_users'
          ? [{ name: 'id', dataType: 'int', isPrimaryKey: true }, { name: 'password_hash', dataType: 'text', isPrimaryKey: false }]
          : [{ name: 'id', dataType: 'int', isPrimaryKey: true }, { name: 'created_by', dataType: 'int', isPrimaryKey: false }],
      },
    }));
    fakeDataSourcesService.listObjectRelations = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
      body: {
        success: true,
        data: {
          focusObject: name,
          objectType: 'TABLE',
          tables: [],
          relations: name === 'orders'
            ? [{ fromTable: 'orders', fromColumn: 'created_by', toTable: 'base_users', toColumn: 'id' }]
            : [],
        },
      },
    }));
    const executeSpy = vi.fn().mockResolvedValue({ body: { success: true, data: [], count: 0, truncated: false } });
    fakeDataSourcesService.executeDataSourceQuery = executeSpy;

    await service.assist({ prompt: 'orders created by me', dataSourceId: 'ds-1' });

    // #112 Phase 5b — only the plan of the suggested SQL is asked for (EXPLAIN), never rows.
    expect(executeSpy.mock.calls.filter(([input]) => !/^\s*EXPLAIN\b/i.test(String((input as { sql: string }).sql)))).toEqual([]);
    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).not.toContain('Reference data for base_users');
  });

  it('ranks by relevance and bounds column lookups for a huge schema, without hiding any table name', async () => {
    const bigTableNames = Array.from({ length: 250 }, (_, i) => `table_${i}`);
    bigTableNames.push('invoices');
    fakeDataSourcesService.listSchemaCatalog = vi.fn().mockResolvedValue({
      body: {
        success: true,
        catalog: { TABLE: bigTableNames, VIEW: [], PROCEDURE: [], FUNCTION: [] },
      },
    });

    const result = await service.assist({ prompt: 'list recent invoices', dataSourceId: 'ds-1' });

    expect(result.body.commands).toEqual(['SELECT id, email FROM users ORDER BY id DESC']);
    const fieldCalls = vi.mocked(fakeDataSourcesService.listObjectFields).mock.calls;
    expect(fieldCalls.length).toBeLessThanOrEqual(80);
    expect(fieldCalls.some((call) => call[2] === 'invoices')).toBe(true);

    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('TABLE invoices (');
    expect(userContent).toContain('Other tables/views without columns shown here');
    expect(userContent).toContain('table_0');
  });

  it('drops suggested SQL that is not read-only', async () => {
    vi.mocked(aiManager.processChat).mockResolvedValue(
      '{"text":"Done","commands":["DROP TABLE users"]}',
    );

    const result = await service.assist({ prompt: 'delete the users table' });

    expect(result.body.commands).toEqual([]);
    expect(result.body.text).toContain('withheld');
  });

  it('feeds the previous query result back in so the model uses real values instead of re-guessing', async () => {
    await service.assist({
      prompt: 'now filter to just the males using that code',
      dataSourceId: 'ds-1',
      previousResultPreview: 'Query: SELECT DISTINCT gender_code, title FROM x\nRows (1): [{"gender_code":"100.1.1","title":"Male"}]',
    });

    const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    expect(userContent).toContain('Result of the most recent query the operator ran');
    expect(userContent).toContain('100.1.1');
  });

  it('keeps write commands when allowWrite is true, but still drops DDL', async () => {
    vi.mocked(aiManager.processChat).mockResolvedValue(
      `{"text":"Updating the record","commands":["UPDATE users SET email = 'x@y.test' WHERE id = 1", "DROP TABLE users"]}`,
    );

    const result = await service.assist({ prompt: 'update user 1 email', dataSourceId: 'ds-1', allowWrite: true });

    expect(result.body.commands).toEqual(["UPDATE users SET email = 'x@y.test' WHERE id = 1"]);
    expect(aiManager.processChat).toHaveBeenCalledWith(
      expect.any(Array),
      'gpt-test',
      expect.stringContaining('read-and-write SQL assistant'),
    );
  });

  it('filters out write commands when allowWrite is not set, using the read-only prompt', async () => {
    vi.mocked(aiManager.processChat).mockResolvedValue(
      `{"text":"Here","commands":["UPDATE users SET email = 'x@y.test' WHERE id = 1"]}`,
    );

    const result = await service.assist({ prompt: 'update user 1 email', dataSourceId: 'ds-1' });

    expect(result.body.commands).toEqual([]);
    expect(aiManager.processChat).toHaveBeenCalledWith(
      expect.any(Array),
      'gpt-test',
      expect.stringContaining('read-only SQL assistant'),
    );
  });

  it('rejects an unknown data source', async () => {
    await expect(service.assist({ prompt: 'x', dataSourceId: 'missing' })).rejects.toMatchObject({
      statusCode: 404,
    } satisfies Partial<HttpError>);
  });

  describe('privacy toward cloud models (#31 decisions 17 and 27)', () => {
    const useLookupTable = (service: DataSourcesService) => {
      const fake = service as unknown as Record<string, unknown>;
      fake.listSchemaCatalog = vi.fn().mockResolvedValue({
        body: { success: true, catalog: { TABLE: ['orders', 'statuses'], VIEW: [], PROCEDURE: [], FUNCTION: [] } },
      });
      fake.listObjectFields = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
        body: {
          success: true,
          items: name === 'statuses'
            ? [{ name: 'id', dataType: 'text', isPrimaryKey: true }, { name: 'label', dataType: 'text', isPrimaryKey: false }, { name: 'owner_name', dataType: 'text', isPrimaryKey: false }]
            : [{ name: 'id', dataType: 'int', isPrimaryKey: true }, { name: 'status_code', dataType: 'text', isPrimaryKey: false }],
        },
      }));
      fake.listObjectRelations = vi.fn().mockImplementation((_id: string, _type: string, name: string) => Promise.resolve({
        body: {
          success: true,
          data: {
            focusObject: name,
            objectType: 'TABLE',
            tables: [],
            relations: name === 'orders' ? [{ fromTable: 'orders', fromColumn: 'status_code', toTable: 'statuses', toColumn: 'id' }] : [],
          },
        },
      }));
      fake.executeDataSourceQuery = vi.fn().mockResolvedValue({
        body: { success: true, data: [{ id: 'S1', label: 'Open', owner_name: 'Sara Ahmadi' }], count: 1, truncated: false },
      });
    };
    const lastUserContent = () => vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
    const preview = 'Query: SELECT * FROM customers\nRows (1): [{"id":7,"mobile":"09121234567","owner_name":"Sara Ahmadi","total":3}]';

    it('masks personal reference columns and the last result for a cloud model, keeping other values', async () => {
      useLookupTable(fakeDataSourcesService);
      await service.assist({ prompt: 'open orders', dataSourceId: 'ds-1', previousResultPreview: preview });

      const content = lastUserContent();
      expect(content).toContain('"label":"Open"');
      expect(content).toContain('"owner_name":"«masked:personal»"');
      expect(content).toContain('"mobile":"«masked:phone»"');
      expect(content).toContain('"total":3');
      expect(content).not.toContain('Sara Ahmadi');
      expect(content).not.toContain('09121234567');
    });

    it('sends no reference rows to a cloud model when "Send sample data to cloud models" is off', async () => {
      useLookupTable(fakeDataSourcesService);
      vi.mocked(aiManager.getSettings).mockReturnValue({
        ...enabledSettings,
        agent: { sendSampleDataToCloudModels: false },
      } as unknown as AiSettings);
      await service.assist({ prompt: 'open orders', dataSourceId: 'ds-1' });

      expect(vi.mocked(fakeDataSourcesService.executeDataSourceQuery).mock.calls
        .filter(([input]) => !/^\s*EXPLAIN\b/i.test(String((input as { sql: string }).sql)))).toEqual([]);
      expect(lastUserContent()).not.toContain('Reference data for statuses');
      expect(lastUserContent()).toContain('TABLE statuses');
    });

    it('sends everything to a local model, whatever the switch says', async () => {
      useLookupTable(fakeDataSourcesService);
      vi.mocked(aiManager.getSettings).mockReturnValue({
        enabled: true,
        defaultModelId: 'local',
        models: [{ ...CHAT_MODEL, id: 'local', provider: 'ollama', capabilities: { chat: true } }],
        providers: [],
        agent: { sendSampleDataToCloudModels: false },
      } as unknown as AiSettings);
      await service.assist({ prompt: 'open orders', dataSourceId: 'ds-1', previousResultPreview: preview });

      expect(lastUserContent()).toContain('"owner_name":"Sara Ahmadi"');
      expect(lastUserContent()).toContain('09121234567');
    });
  });

  describe('#112 Phase 5b — lookups and checked SQL', () => {
    it('lets the model look things up first and puts what it found into the answer request', async () => {
      const chatWithTools = vi.fn()
        .mockResolvedValueOnce({ text: '', toolCalls: [{ id: 'c1', name: 'describe_object', args: { name: 'orders' } }] })
        .mockResolvedValueOnce({ text: 'orders has id and email.' });
      vi.mocked(aiManager.resolveModel).mockReturnValue({ entry: CHAT_MODEL, provider: { chatWithTools } } as never);
      const result = await service.assist({ prompt: 'newest orders', dataSourceId: 'ds-1' });

      expect(chatWithTools).toHaveBeenCalledTimes(2);
      const toolResult = chatWithTools.mock.calls[1][0].at(-1);
      expect(toolResult).toMatchObject({ role: 'tool', toolCallId: 'c1', name: 'describe_object' });
      expect(toolResult.content).toContain('TABLE orders');
      const userContent = vi.mocked(aiManager.processChat).mock.calls[0][0].at(-1)?.content ?? '';
      expect(userContent).toContain('What lookups found');
      expect(userContent).toContain('Summary: orders has id and email.');
      expect(result.body.knowledge).toEqual({ linking: 'all', lookups: 1, examples: [], reportedQuestions: [] });
      vi.mocked(aiManager.resolveModel).mockReset();
    });

    it('sends a statement that fails its check back once, and returns the fixed one with its check', async () => {
      vi.mocked(aiManager.processChat)
        .mockResolvedValueOnce('{"text":"Users","commands":["SELECT idd FROM users"]}')
        .mockResolvedValueOnce('{"text":"Users","commands":["SELECT id FROM users"]}');
      fakeDataSourcesService.executeDataSourceQuery = vi.fn().mockImplementation(async ({ sql }: { sql: string }) => {
        if (sql.includes('idd')) throw new Error("column \"idd\" does not exist");
        return { body: { success: true, data: [], count: 0, truncated: false } };
      });
      const result = await service.assist({ prompt: 'users', dataSourceId: 'ds-1' });

      expect(aiManager.processChat).toHaveBeenCalledTimes(2);
      const repairRequest = vi.mocked(aiManager.processChat).mock.calls[1][0].at(-1)?.content ?? '';
      expect(repairRequest).toContain('column "idd" does not exist');
      expect(result.body.commands).toEqual(['SELECT id FROM users']);
      expect(result.body.checks).toEqual([{ command: 'SELECT id FROM users', ok: true, checked: 'explain', errors: [] }]);
    });
  });
});
