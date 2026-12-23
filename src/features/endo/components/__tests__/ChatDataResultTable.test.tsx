// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ChatDataResultToolStep } from '../ChatDataResultTable';

/** #31 decision 17 — the rows a data tool returned are shown to the user as a table under the answer. */

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

const { ChatDataResultTables } = await import('../ChatDataResultTable');

afterEach(() => cleanup());

const tableStep = (id: string, truncated = false): ChatDataResultToolStep => ({
  id,
  status: 'done',
  result: {
    ok: true,
    uiAttachment: {
      kind: 'table',
      columns: ['city', 'total'],
      rows: [{ city: 'Tehran', total: 12 }, { city: 'Shiraz', total: null }],
      rowCount: 2,
      truncated,
    },
  },
});

describe('ChatDataResultTables', () => {
  it('renders one table per data tool step with its rows and row count', () => {
    render(<ChatDataResultTables toolSteps={[tableStep('q1')]} />);
    const table = screen.getByTestId('endo-data-result');
    expect(within(table).getByText('endo.dataResult.title')).toBeTruthy();
    expect(within(table).getByText('city')).toBeTruthy();
    expect(within(table).getByText('Tehran')).toBeTruthy();
    expect(within(table).getByText('12')).toBeTruthy();
    expect(within(table).getByText('Shiraz')).toBeTruthy();
    expect(within(table).queryByText('endo.dataResult.truncated')).toBeNull();
  });

  it('leaves out columns with no value in any row', () => {
    const step = tableStep('q2');
    step.result!.uiAttachment = {
      ...step.result!.uiAttachment!,
      columns: ['city', 'locked_by', 'locked'],
      rows: [{ city: 'Tehran', locked_by: null, locked: false }, { city: 'Shiraz', locked_by: '', locked: false }],
    };
    render(<ChatDataResultTables toolSteps={[step]} />);
    expect(screen.getByText('city')).toBeTruthy();
    expect(screen.getByText('locked')).toBeTruthy();
    expect(screen.queryByText('locked_by')).toBeNull();
  });

  it('notes a truncated result, and shows nothing for steps without a table, failed or still running', () => {
    render(
      <ChatDataResultTables
        toolSteps={[
          { id: 'a', status: 'done', result: { ok: true } },
          { id: 'b', status: 'running' },
          { ...tableStep('c'), status: 'error', result: { ...tableStep('c').result!, ok: false } },
          tableStep('d', true),
        ]}
      />,
    );
    expect(screen.getAllByTestId('endo-data-result')).toHaveLength(1);
    expect(screen.getByText('endo.dataResult.truncated')).toBeTruthy();
    cleanup();
    const empty = render(<ChatDataResultTables toolSteps={[{ id: 'x', status: 'done', result: { ok: true } }]} />);
    expect(empty.container.innerHTML).toBe('');
  });
});
