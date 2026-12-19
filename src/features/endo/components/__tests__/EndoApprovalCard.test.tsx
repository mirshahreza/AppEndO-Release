// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { EndoApprovalForm } from '../../../../shared/api/contracts/ai/agentTypes';

const apiFetch = vi.hoisted(() => vi.fn(async () => ({ ok: true, status: 200 })));
vi.mock('../../../../shared/api/client', () => ({ apiFetch }));
vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

const { approvalFormArguments, approvalFormIncomplete, EndoApprovalCard, humanizeFieldName, initialApprovalFormValues, pickOperationTitle } = await import('../EndoApprovalCard');

const fieldInput = (name: string): HTMLInputElement => {
  const node = screen.getByTestId(`endo-approval-field-${name}`);
  return (node.tagName === 'INPUT' ? node : node.querySelector('input')) as HTMLInputElement;
};

/** #31 (decision 18) — the approval card shows an API call's arguments as a form. */
const form: EndoApprovalForm = {
  fields: [
    { name: 'userId', type: 'integer', description: 'User id.', required: true },
    { name: 'status', type: 'string', description: 'Status.', required: true, enum: ['active', 'locked'] },
    { name: 'notify', type: 'boolean', description: 'Send an email.', required: false },
    { name: 'apiKey', type: 'string', description: 'Key.', required: true, secret: true },
  ],
  values: { userId: 4, status: 'active' },
};

describe('EndoApprovalCard form', () => {
  afterEach(() => {
    cleanup();
    apiFetch.mockClear();
  });

  it('titles a runtime API by its own text in the user culture, else the translated key (#31 decision 13)', () => {
    const t = (key: string) => `t:${key}`;
    expect(pickOperationTitle({ titleKey: 'k', titleTexts: { us: 'Add', ir: 'افزودن' } }, 'ir', t)).toBe('افزودن');
    expect(pickOperationTitle({ titleKey: 'k', titleTexts: { us: 'Add' } }, 'iq', t)).toBe('Add');
    expect(pickOperationTitle({ titleKey: 'k' }, 'ir', t)).toBe('t:k');
    expect(pickOperationTitle({}, 'ir', t)).toBeUndefined();
  });

  it('humanizes field names', () => {
    expect(humanizeFieldName('firstName')).toBe('First name');
    expect(humanizeFieldName('user_id')).toBe('User id');
  });

  it('pre-fills from the model, leaves secrets empty and sends typed values', () => {
    const values = initialApprovalFormValues(form);
    expect(values).toEqual({ userId: '4', status: 'active', notify: undefined, apiKey: '' });
    expect(approvalFormIncomplete(form, values)).toBe(false);
    expect(approvalFormArguments(form, { ...values, userId: '9', notify: true })).toEqual({ userId: 9, status: 'active', notify: true });
    expect(approvalFormIncomplete(form, { ...values, userId: '' })).toBe(true);
    expect(approvalFormIncomplete({ ...form, missing: ['apiKey'] }, values)).toBe(true);
  });

  it('renders the form and approves with the edited arguments', async () => {
    render(<EndoApprovalCard approval={{ approvalId: 'ap-1', kind: 'api', subject: 'core.users.update', form }} />);
    expect(screen.getByTestId('endo-approval-form')).toBeTruthy();
    const input = fieldInput('userId');
    expect(input.value).toBe('4');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByText('endo.approval.approve'));
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    const body = JSON.parse(String((apiFetch.mock.calls[0] as unknown as [string, { body: string }])[1].body));
    expect(body).toEqual({ approvalId: 'ap-1', decision: 'approved', arguments: { userId: 12, status: 'active' } });
  });

  it('asks for missing fields with Continue, disabled until they are filled', () => {
    render(<EndoApprovalCard approval={{ approvalId: 'ap-2', kind: 'api', subject: 'core.users.read', form: { ...form, values: { status: 'active' }, missing: ['userId'] } }} />);
    expect(screen.getByText('endo.approval.missingTitle')).toBeTruthy();
    const button = screen.getByText('endo.approval.continue').closest('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(fieldInput('userId'), { target: { value: '3' } });
    expect(button.disabled).toBe(false);
  });
});
