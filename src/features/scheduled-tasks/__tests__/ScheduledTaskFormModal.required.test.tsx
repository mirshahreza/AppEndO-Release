// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ScheduledTaskEntry } from '../../../shared/api/contracts/scheduler/types';
import { ScheduledTaskFormModal } from '../components/ScheduledTaskFormModal';

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useOptionalCultureT: () => (key: string) => key,
}));

vi.mock('../../../shared/api/queries/scheduler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/queries/scheduler')>()),
  useCronPreviewQuery: () => ({ data: undefined }),
}));

const blank = { id: '', name: '', enabled: true, functionId: '', cron: '', payload: {}, note: '' } as ScheduledTaskEntry;

const renderForm = (mode: 'create' | 'edit', form: ScheduledTaskEntry) => {
  const onSubmit = vi.fn();
  render(
    <ScheduledTaskFormModal
      open
      mode={mode}
      form={form}
      functionCatalog={[]}
      schedulerTimezone="UTC"
      formError={null}
      isSaving={false}
      onClose={vi.fn()}
      onSubmit={onSubmit}
      onFormChange={vi.fn()}
    />,
  );
  return onSubmit;
};

describe('ScheduledTaskFormModal required fields', () => {
  afterEach(cleanup);

  it('shows an error on each empty mandatory field and does not submit', () => {
    const onSubmit = renderForm('create', blank);
    expect(screen.queryByText('operations.scheduler.validation.nameRequired')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'actions.save' }));
    for (const key of [
      'operations.scheduler.validation.taskIdRequired',
      'operations.scheduler.validation.nameRequired',
      'operations.jobs.validation.functionRequired',
      'operations.scheduler.validation.cronRequired',
    ]) {
      expect(screen.getAllByText(key).length).toBeGreaterThan(0);
    }
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a complete task', () => {
    const onSubmit = renderForm('edit', { ...blank, id: 'task-1', name: 'Sample task', functionId: 'general.sample', cron: '* * * * *' });
    fireEvent.click(screen.getByRole('button', { name: 'actions.save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
