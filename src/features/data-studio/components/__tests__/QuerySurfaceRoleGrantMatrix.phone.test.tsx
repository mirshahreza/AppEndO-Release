// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuerySurfaceRoleGrantMatrix } from '../QuerySurfaceRoleGrantMatrix';

vi.mock('../../../../shared/lib/useViewportTier', () => ({ useViewportTier: () => 'phone' }));
vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCultureT: () => (key: string) => key,
}));

describe('QuerySurfaceRoleGrantMatrix on a phone', () => {
  afterEach(cleanup);

  it('lists the roles under each filter instead of a wide table', () => {
    const onToggle = vi.fn();
    render(
      <QuerySurfaceRoleGrantMatrix
        rows={[{ key: 'preset:open', kind: 'preset', title: 'Open orders' }]}
        roles={[{ name: 'VIEWER' }, { name: 'EDITOR' }]}
        getGrant={() => ({ mode: 'roles', roleIds: ['EDITOR'] })}
        onToggle={onToggle}
        onSetRowRoles={vi.fn()}
      />,
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('checkbox', { name: /EDITOR/ })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: /VIEWER/ }));
    expect(onToggle).toHaveBeenCalledWith('preset:open', 'VIEWER', true);
  });
});
