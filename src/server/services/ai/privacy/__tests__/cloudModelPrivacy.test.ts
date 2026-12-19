import { describe, expect, it } from 'vitest';
import type { AiModelEntry, AiSettings } from '../../../../../shared/api/contracts/ai/types';
import type { EdgeModelDefinition } from '../../../../../shared/api/contracts/data-api';
import type { ToolResult } from '../../../../../shared/api/contracts/ai/agentTypes';
import {
  createModelBoundToolResultGuard,
  isLocalAiModel,
  isLocalAiModelId,
  maskPersonalValues,
  maskPersonalValuesInText,
  maskPromptBlockForModel,
  personalColumnsFromModels,
  personalKindOfName,
  resolveModelPrivacyPolicy,
} from '../cloudModelPrivacy';

/** #31 decisions 17 and 27 — privacy toward cloud models. */

const model = (overrides: Partial<EdgeModelDefinition>): EdgeModelDefinition => ({
  id: 'em_customers',
  dataSourceId: 'ds_crm',
  objectType: 'TABLE',
  objectName: 'Customers',
  ...overrides,
}) as EdgeModelDefinition;

const MODELS: EdgeModelDefinition[] = [
  model({ semantic: { columns: { FullName: { personal: true }, Status: { description: 'A = active' } } } }),
  model({ id: 'em_staff', dataSourceId: 'ds_hr', objectName: 'Staff', semantic: { columns: { Nickname: { personal: true } } } }),
];

const entry = (overrides: Partial<AiModelEntry>): AiModelEntry => ({
  id: 'm',
  name: 'm',
  provider: 'openai',
  modelId: 'm',
  enabled: true,
  capabilities: { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false },
  ...overrides,
});

describe('personal column names', () => {
  it('knows personal names in English and Persian, and leaves technical and plain names alone', () => {
    expect(personalKindOfName('NationalCode')).toBe('national_id');
    expect(personalKindOfName('national_id')).toBe('national_id');
    expect(personalKindOfName('کد ملی')).toBe('national_id');
    expect(personalKindOfName('شماره‌ملی')).toBe('national_id');
    expect(personalKindOfName('MobileNumber')).toBe('phone');
    expect(personalKindOfName('موبایل')).toBe('phone');
    expect(personalKindOfName('تلفن')).toBe('phone');
    expect(personalKindOfName('Email')).toBe('email');
    expect(personalKindOfName('HomeAddress')).toBe('address');
    expect(personalKindOfName('آدرس')).toBe('address');
    expect(personalKindOfName('birth_date')).toBe('birth_date');
    expect(personalKindOfName('IBAN')).toBe('bank_account');
    expect(personalKindOfName('passport_no')).toBe('passport');
    expect(personalKindOfName('ip_address')).toBeNull();
    expect(personalKindOfName('Status')).toBeNull();
    expect(personalKindOfName('title')).toBeNull();
    expect(personalKindOfName('total')).toBeNull();
  });

  it('collects semantic personal marks by data source, table or model', () => {
    expect([...personalColumnsFromModels(MODELS)].sort()).toEqual(['fullname', 'nickname']);
    expect([...personalColumnsFromModels(MODELS, { dataSourceId: 'ds_crm' })]).toEqual(['fullname']);
    expect([...personalColumnsFromModels(MODELS, { dataSourceId: 'ds_crm', objectName: 'customers' })]).toEqual(['fullname']);
    expect([...personalColumnsFromModels(MODELS, { dataSourceId: 'ds_crm', objectName: 'Orders' })]).toEqual([]);
    expect([...personalColumnsFromModels(MODELS, { edgeModelId: 'em_staff' })]).toEqual(['nickname']);
  });
});

describe('maskPersonalValues', () => {
  const context = { personalColumns: personalColumnsFromModels(MODELS, { dataSourceId: 'ds_crm' }) };

  it('masks semantic and heuristic personal keys at any depth; nulls stay null; the input is not changed', () => {
    const payload = {
      rows: [
        { Id: 1, FullName: 'Sara Ahmadi', Mobile: '09121234567', NationalCode: '0012345678', Status: 'A', Email: null },
        { Id: 2, FullName: 'Reza Karimi', Mobile: '', nested: { Address: 'Tehran, Valiasr St.' } },
      ],
      count: 2,
    };
    const masked = maskPersonalValues(payload, context);
    expect(masked.rows[0]).toEqual({
      Id: 1,
      FullName: '«masked:personal»',
      Mobile: '«masked:phone»',
      NationalCode: '«masked:national_id»',
      Status: 'A',
      Email: null,
    });
    expect(masked.rows[1]).toEqual({ Id: 2, FullName: '«masked:personal»', Mobile: '', nested: { Address: '«masked:address»' } });
    expect(masked.count).toBe(2);
    expect(payload.rows[0]!.FullName).toBe('Sara Ahmadi');
  });

  it('masks personal values written as JSON inside text, also a cut-off one', () => {
    const text = 'Rows (2): [{"FullName":"Sara","phone":"0912","total":12},{"کد ملی":"0012345678","national_code":12345';
    expect(maskPersonalValuesInText(text, context)).toBe(
      'Rows (2): [{"FullName":"«masked:personal»","phone":"«masked:phone»","total":12},{"کد ملی":"«masked:national_id»","national_code":"«masked:national_id»"',
    );
  });

  it('does not mask a semantic mark of another data source', () => {
    expect(maskPersonalValues({ Nickname: 'Sam' }, context)).toEqual({ Nickname: 'Sam' });
  });
});

describe('local or cloud', () => {
  it('treats Ollama and OpenAI-compatible on this machine or the local network as local, everything else as cloud', () => {
    expect(isLocalAiModel(entry({ provider: 'ollama' }))).toBe(true);
    expect(isLocalAiModel(entry({ provider: 'ollama', baseUrl: 'http://192.168.1.20:11434' }))).toBe(true);
    expect(isLocalAiModel(entry({ provider: 'ollama', baseUrl: 'https://ollama.com' }))).toBe(false);
    expect(isLocalAiModel(entry({ provider: 'openai-compatible', baseUrl: 'http://localhost:8000/v1' }))).toBe(true);
    expect(isLocalAiModel(entry({ provider: 'openai-compatible' }), 'http://10.0.0.5:8000/v1')).toBe(true);
    expect(isLocalAiModel(entry({ provider: 'openai-compatible', baseUrl: 'https://api.together.xyz/v1' }))).toBe(false);
    expect(isLocalAiModel(entry({ provider: 'openai', baseUrl: 'http://localhost:1234' }))).toBe(false);
    expect(isLocalAiModel(entry({ provider: 'anthropic' }))).toBe(false);
  });

  it('resolves the policy from settings: unknown models are cloud; samples follow the switch for cloud models only', () => {
    const settings = {
      defaultModelId: 'cloud',
      models: [entry({ id: 'cloud' }), entry({ id: 'local', provider: 'ollama' })],
      providers: [],
      agent: { sendSampleDataToCloudModels: false },
    } as unknown as AiSettings;
    expect(isLocalAiModelId(settings, 'missing')).toBe(false);
    expect(resolveModelPrivacyPolicy(settings)).toEqual({ local: false, sampleDataAllowed: false });
    expect(resolveModelPrivacyPolicy(settings, 'local')).toEqual({ local: true, sampleDataAllowed: true });
    const defaultOn = { ...settings, agent: {} } as unknown as AiSettings;
    expect(resolveModelPrivacyPolicy(defaultOn, 'cloud')).toEqual({ local: false, sampleDataAllowed: true });
  });
});

describe('createModelBoundToolResultGuard', () => {
  const result: ToolResult = {
    ok: true,
    summary: 'Query returned 1 row(s).',
    data: { rowsSummary: { previewRows: [{ FullName: 'Sara', Nickname: 'S', mobile: '0912' }] } },
    uiAttachment: { kind: 'table', columns: ['FullName'], rows: [{ FullName: 'Sara' }], rowCount: 1, truncated: false },
  };
  const deps = { listModels: () => MODELS };

  it('masks a cloud model copy, scoped by the call data source, and leaves the UI attachment', () => {
    const guard = createModelBoundToolResultGuard({ local: false }, deps);
    const masked = guard('query_readonly', { dataSourceId: 'ds_crm' }, result);
    expect(masked.data).toEqual({ rowsSummary: { previewRows: [{ FullName: '«masked:personal»', Nickname: 'S', mobile: '«masked:phone»' }] } });
    expect(masked.uiAttachment?.rows).toEqual([{ FullName: 'Sara' }]);
    // Without a data source, every model's marks apply.
    expect(guard('run_operation', {}, result).data).toEqual({
      rowsSummary: { previewRows: [{ FullName: '«masked:personal»', Nickname: '«masked:personal»', mobile: '«masked:phone»' }] },
    });
  });

  it('covers any tool, but not code tools, and never masks for a local model', () => {
    const guard = createModelBoundToolResultGuard({ local: false }, deps);
    const fileResult: ToolResult = { ok: true, summary: 'read', data: { content: '{"email": "dev@example.test"}' } };
    expect(guard('some_new_package_tool', {}, { ok: true, summary: 'x', data: { email: 'a@b.test' } }).data).toEqual({ email: '«masked:email»' });
    expect(guard('read_file', {}, fileResult)).toBe(fileResult);
    const local = createModelBoundToolResultGuard({ local: true }, deps);
    expect(local('query_readonly', { dataSourceId: 'ds_crm' }, result)).toBe(result);
  });
});

describe('maskPromptBlockForModel', () => {
  it('masks the attached record block (e.g. a Work Item input JSON) for a cloud model only', () => {
    const block = '## Attached record — Work Item #4\nInput (JSON):\n{"applicant":{"FullName":"Sara","phone":"0912"},"amount":40}';
    const settings = {
      defaultModelId: 'cloud',
      models: [entry({ id: 'cloud' }), entry({ id: 'local', provider: 'ollama' })],
      providers: [],
    } as unknown as AiSettings;
    expect(maskPromptBlockForModel(block, settings, 'cloud', () => MODELS)).toBe(
      '## Attached record — Work Item #4\nInput (JSON):\n{"applicant":{"FullName":"«masked:personal»","phone":"«masked:phone»"},"amount":40}',
    );
    expect(maskPromptBlockForModel(block, settings, 'local', () => MODELS)).toBe(block);
    expect(maskPromptBlockForModel(undefined, settings, 'cloud', () => MODELS)).toBeUndefined();
  });
});
