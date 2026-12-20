/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { SqlConsoleSampleList } from '../SqlConsoleSampleList';

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => {
  const { EMBEDDED_ENGLISH_BUNDLE } = await import('../../../core/culture/embeddedTranslationBundles');
  return {
    ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
    useCultureT: () => (key: string) => EMBEDDED_ENGLISH_BUNDLE[key] ?? key,
  };
});

afterEach(cleanup);

describe('SqlConsoleSampleList', () => {
  it('renders sample titles and loads SQL on click', () => {
    const onPick = vi.fn();
    render(
      <SqlConsoleSampleList
        samples={[
          { id: 'list-tables', titleKey: 'sqlConsole.samples.listTables.title', hintKey: 'sqlConsole.samples.listTables.hint', sql: 'SELECT 1;' },
          { id: 'platform-users', titleKey: 'sqlConsole.samples.platformUsers.title', hintKey: 'sqlConsole.samples.platformUsers.hint', sql: 'SELECT 2;' },
        ]}
        onPick={onPick}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load sample: List tables' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('SELECT 1;');
    expect(screen.getByText('Tables in this database')).toBeTruthy();
  });

  it('renders nothing when there are no samples', () => {
    const { container } = render(<SqlConsoleSampleList samples={[]} onPick={() => undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});
