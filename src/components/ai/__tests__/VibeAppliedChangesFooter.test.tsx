// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { VibeAppliedChangesFooter } from '../VibeAppliedChangesFooter';
import type { AppliedChangeItem } from '../../../shared/api/contracts/ai/agentTypes';

const fileItem: AppliedChangeItem = {
  changeSetId: 'cs-file',
  label: 'src/example.ts',
  kind: 'file_patch',
  diffZones: [{ startLine: 2, endLine: 4 }],
};

describe('VibeAppliedChangesFooter', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows per-zone revert controls when handler provided', () => {
    const onRevertZone = vi.fn();
    render(
      <VibeAppliedChangesFooter
        items={[fileItem]}
        onReject={vi.fn()}
        onRevertZone={onRevertZone}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Applied changes/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Revert$/i }));
    expect(onRevertZone).toHaveBeenCalledWith('cs-file', { startLine: 2, endLine: 4 });
  });
  it('#331: rejects a file with or without a reason from its menu', () => {
    const onReject = vi.fn();
    render(<VibeAppliedChangesFooter items={[fileItem]} onReject={onReject} />);

    fireEvent.click(screen.getByRole('button', { name: /Applied changes/i }));
    fireEvent.click(screen.getByRole('button', { name: /Reject all changes in this file/i }));
    fireEvent.click(screen.getByTestId('proposal-reject-reason-none'));
    expect(onReject).toHaveBeenLastCalledWith('cs-file', undefined);

    fireEvent.click(screen.getByRole('button', { name: /Reject all changes in this file/i }));
    fireEvent.click(screen.getByTestId('proposal-reject-reason-breaks_something'));
    expect(onReject).toHaveBeenLastCalledWith('cs-file', 'breaks_something');
  });
});
