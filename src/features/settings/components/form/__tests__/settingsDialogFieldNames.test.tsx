// @vitest-environment jsdom
/** The visible label of a settings field is the accessible name of its control (#116). */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithQueryClient } from '../../../../../test-support/renderWithProviders';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { PRESET_AI_MODELS } from '../../../../../shared/api/contracts/ai/constants';
import { ChannelEditorDialog } from '../../messaging/ChannelEditorDialog';
import { MessagingTestModal } from '../../messaging/MessagingTestModal';
import { SmsRoutingModal } from '../../messaging/SmsRoutingModal';
import type { ChannelDraft, MessagingChannelsSectionModel } from '../../messaging/useMessagingChannelsSection';
import { AiModelFormModal } from '../../aiModels/AiModelFormModal';
import { CultureTranslationsModal } from '../../cultures/CultureTranslationsModal';
import type { CultureTranslationsModalModel } from '../../cultures/useCultureTranslationsModal';
import { EMPTY_SETTINGS_ATTRIBUTE_FORM } from '../../settingsAttributes/constants';
import { SettingsAttributeFormModal } from '../../settingsAttributes/SettingsAttributeFormModal';

vi.mock('../../../../../shared/api/queries/base-info', async (importOriginal) => ({
  ...await importOriginal<object>(),
  useBaseInfoChildrenQuery: () => ({ data: [], isLoading: false }),
}));

const show = (ui: React.ReactElement) => renderWithQueryClient(
  <CultureProvider cultureId="us" translationBundleSource="embedded">{ui}</CultureProvider>,
);
const noop = () => undefined;

const draft = (kind: 'EMAIL' | 'PUSH' | 'HTTP'): ChannelDraft => ({
  kind,
  name: 'Main',
  enabled: true,
  topicNamespace: 'app',
  serviceAccountJson: '',
  smtp: { host: '', port: 587, secure: false, user: '', fromEmail: '', fromName: '' },
  smtpPass: '',
  smtpHasPassword: false,
  smtpClearPassword: false,
  method: 'POST',
  urlTemplate: 'https://',
  headers: [{ name: 'X-Api-Key', valueTemplate: '' }],
  bodyFormat: 'json',
  bodyTemplate: '{}',
  recipientField: 'mobile',
  success: { jsonPath: '', equals: '' },
  timeoutMs: 1000,
  secrets: [],
} as unknown as ChannelDraft);

const page = (over: object) => ({
  closeEditor: noop, closeTest: noop, closeSms: noop, setDraft: noop, setTestDraft: noop, setSmsDraft: noop, ...over,
} as unknown as MessagingChannelsSectionModel);

/** Every text box, number box and list in the open dialog, by accessible name. */
const expectNoGenericNames = () => {
  const controls = Array.from(document.querySelectorAll('[role="dialog"] input:not([type="hidden"]):not([aria-hidden="true"]), [role="dialog"] textarea, [role="dialog"] [data-slot="select"]'));
  const names = controls.map((control) => control.getAttribute('aria-label')).filter(Boolean);
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) expect(name).not.toMatch(/^(input|select|text area|textarea|optional)$/i);
};

describe('settings dialog field names', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it.each(['EMAIL', 'PUSH', 'HTTP'] as const)('names the %s channel fields', (kind) => {
    show(<ChannelEditorDialog page={page({ editor: { mode: 'edit', key: 'c1', step: 1, draft: draft(kind), error: '' } })} />);
    expect(screen.getByLabelText('Name', { selector: 'input' })).toBeTruthy();
    expectNoGenericNames();
    if (kind === 'HTTP') expect(screen.getByRole('button', { name: /^Remove header: .*X-Api-Key/ })).toBeTruthy();
  });

  it('names the test message fields', () => {
    show(
      <MessagingTestModal
        page={page({
          testOpen: true,
          testDraft: { channels: [], targets: {}, title: '', body: '' },
          testableChannels: [],
          testTargetKinds: ['email'],
        })}
      />,
    );
    expectNoGenericNames();
  });

  it('names the default SMS channel list', () => {
    show(<SmsRoutingModal page={page({ smsOpen: true, settings: {}, smsDraft: { channelKey: '', prefixRoutes: [] }, smsCapableChannels: [] })} />);
    // The info button beside the label shares the name; the list is the one that opens a listbox.
    const lists = screen.getAllByRole('button', { name: /SMS channel/ }).filter((node) => node.getAttribute('aria-haspopup') === 'listbox');
    expect(lists).toHaveLength(1);
  });

  it('names the attribute fields, and never calls one "Optional"', () => {
    show(
      <SettingsAttributeFormModal
        open title="Add" submitLabel="Add" form={{ ...EMPTY_SETTINGS_ATTRIBUTE_FORM }} onFormChange={noop}
        formError={null} isSaving={false} scope="USER" onClose={noop} onSubmit={noop}
      />,
    );
    const names = Array.from(document.querySelectorAll('[role="dialog"] [aria-label]')).map((node) => node.getAttribute('aria-label') ?? '');
    for (const expected of [/^Key \*$/, /^Label$/, /^Data type/i, /^Cardinality \*$/, /^Min/i, /^Max/i]) {
      expect(names.some((name) => expected.test(name)), String(expected)).toBe(true);
    }
    expectNoGenericNames();
  });

  it('names the model picker button with its value', () => {
    const form = PRESET_AI_MODELS.find((entry) => entry.modelId === 'gemini-2.5-flash')!;
    show(<AiModelFormModal open mode="edit" form={form} formError={null} isSaving={false} onClose={noop} onSubmit={noop} onFormChange={noop} />);
    expect(screen.getByRole('button', { name: 'Model: gemini-2.5-flash' })).toBeTruthy();
  });
});

describe('culture translations on a phone', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  const cultures = [
    { id: 'ir', name: 'Persian', translationBundleId: 'ir' },
    { id: 'iq', name: 'Arabic', translationBundleId: 'iq' },
  ];
  const model = {
    open: true, mode: 'all', close: noop, search: '', setSearch: noop, activeTitle: 'Translations',
    activeCultureColumns: cultures,
    resolvedTranslationsData: { masterBundle: { 'actions.save': 'Save' }, defaultBundles: {}, cultures, keys: ['actions.save'] },
    translationsQuery: { isLoading: false, isError: false },
    presentation: { totalCount: 1, safePage: 1, totalPages: 1, pageNumbers: [1], setPage: noop, handleScrollEnd: noop, visibleInfiniteCount: 1 },
    visibleKeys: ['actions.save'], draft: {}, updateTranslation: noop,
    pageSize: 20, setPageSize: noop, sortBy: 'key', sortOptions: [{ value: 'key', label: 'Key' }], setSortBy: noop,
    sortDirection: 'asc', toggleSortDirection: noop, listMode: 'paged', setListMode: noop,
    formError: null, isSaving: false, isDirty: false, toast: null,
  } as unknown as CultureTranslationsModalModel;
  const stubWidth = (below: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
    matches: below && query.includes('639'), media: query, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop,
  }));

  it('stacks one block per key with an input for every culture', () => {
    stubWidth(true);
    show(<CultureTranslationsModal page={model} />);
    expect(document.querySelector('table')).toBeNull();
    expect(screen.getAllByRole('textbox', { name: /actions\.save/ })).toHaveLength(2);
  });

  it('keeps the table on wider screens', () => {
    stubWidth(false);
    show(<CultureTranslationsModal page={model} />);
    expect(document.querySelectorAll('table th')).toHaveLength(4);
  });
});
