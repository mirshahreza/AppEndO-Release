// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { VerifiedQueryToolStep } from '../../lib/verifiedQueryFromTurn';

/** #31 decision 16 — "Save as verified query" under an assistant answer. */

const mutate = vi.fn();

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

vi.mock('../../../../shared/api/queries/verifiedQueries', () => ({
  useSaveVerifiedQueryMutation: () => ({ mutate, isPending: false }),
}));

const { SaveVerifiedQueryAction } = await import('../SaveVerifiedQueryAction');
const { verifiedAnswerFromToolSteps } = await import('../../lib/verifiedQueryFromTurn');

const steps: VerifiedQueryToolStep[] = [
  { name: 'find_operations', args: { query: 'sales' }, status: 'done', result: { ok: true } },
  { name: 'run_operation', args: { operationId: 'data.sales.pivot', arguments: { year: 2026 } }, status: 'done', result: { ok: true } },
  { name: 'run_operation', args: { operationId: 'data.sales.pivot', arguments: { year: 'x' } }, status: 'error', result: { ok: false } },
];

afterEach(() => {
  cleanup();
  mutate.mockReset();
});

describe('verifiedAnswerFromToolSteps', () => {
  it('takes the last successful run_operation or query_readonly', () => {
    expect(verifiedAnswerFromToolSteps(steps)).toEqual({ answerKind: 'operation', operationId: 'data.sales.pivot', operationArguments: { year: 2026 } });
    expect(verifiedAnswerFromToolSteps([
      ...steps,
      { name: 'query_readonly', args: { dataSourceId: 'ds-main', sql: 'SELECT 1' }, status: 'done', result: { ok: true } },
    ])).toEqual({ answerKind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT 1' });
    expect(verifiedAnswerFromToolSteps([steps[0]!, steps[2]!])).toBeNull();
    expect(verifiedAnswerFromToolSteps(undefined)).toBeNull();
  });
});

describe('SaveVerifiedQueryAction', () => {
  it('saves the question with the turn\'s answer', () => {
    mutate.mockImplementation((_input, options: { onSuccess: () => void }) => options.onSuccess());
    render(<SaveVerifiedQueryAction question="  فروش ماهانه امسال " culture="ir" toolSteps={steps} />);
    fireEvent.click(screen.getByRole('button', { name: /endo\.verifiedQuery\.save/ }));
    expect(mutate).toHaveBeenCalledWith(
      { questionText: 'فروش ماهانه امسال', culture: 'ir', answerKind: 'operation', operationId: 'data.sales.pivot', operationArguments: { year: 2026 } },
      expect.any(Object),
    );
    expect(screen.getByRole('status').textContent).toContain('endo.verifiedQuery.saved');
  });

  it('shows why it was not saved', () => {
    mutate.mockImplementation((_input, options: { onError: (error: Error) => void }) => options.onError(new Error('changes data')));
    render(<SaveVerifiedQueryAction question="new order" toolSteps={steps} />);
    fireEvent.click(screen.getByRole('button', { name: /endo\.verifiedQuery\.save/ }));
    expect(screen.getByRole('alert').textContent).toContain('changes data');
  });

  it('is hidden when the turn ran nothing savable', () => {
    const { container } = render(<SaveVerifiedQueryAction question="hello" toolSteps={[steps[0]!]} />);
    expect(container.innerHTML).toBe('');
  });
});
