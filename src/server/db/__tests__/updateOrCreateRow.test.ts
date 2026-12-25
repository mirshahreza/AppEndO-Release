import { describe, expect, it, vi } from 'vitest';
import { UniqueConstraintError, type Model, type ModelStatic, type Transaction } from 'sequelize';
import { updateOrCreateRow } from '../controlPlaneTableModel';

const where = { userId: 7 };
const create = { valueText: 'new', createdBy: 7 };
const update = { valueText: 'new' };

const fakeModel = (options: { found: Array<object | null>; createError?: Error; updated?: number }) => {
  const found = [...options.found];
  const calls = {
    findOne: vi.fn(async () => found.shift() ?? null),
    create: vi.fn(async () => {
      if (options.createError) throw options.createError;
    }),
    update: vi.fn(async () => [options.updated ?? 1]),
  };
  return { calls, model: calls as unknown as ModelStatic<Model> };
};

describe('updateOrCreateRow', () => {
  it('creates a missing row and updates an existing one', async () => {
    const missing = fakeModel({ found: [null] });
    await expect(updateOrCreateRow(missing.model, where, create, update)).resolves.toBe('created');
    expect(missing.calls.update).not.toHaveBeenCalled();

    const existing = fakeModel({ found: [{}] });
    await expect(updateOrCreateRow(existing.model, where, create, update)).resolves.toBe('updated');
    expect(existing.calls.create).not.toHaveBeenCalled();
  });

  it('updates the row when another request created it first', async () => {
    const { model, calls } = fakeModel({ found: [null], createError: new UniqueConstraintError({}) });
    await expect(updateOrCreateRow(model, where, create, update)).resolves.toBe('updated');
    expect(calls.update).toHaveBeenCalledWith(update, { where });
  });

  it('accepts a matched row that MySQL reports as unchanged', async () => {
    const { model } = fakeModel({ found: [null, {}], createError: new UniqueConstraintError({}), updated: 0 });
    await expect(updateOrCreateRow(model, where, create, update)).resolves.toBe('updated');
  });

  it('throws when another unique key is broken, inside a transaction, and for other errors', async () => {
    const unique = new UniqueConstraintError({});
    await expect(updateOrCreateRow(
      fakeModel({ found: [null, null], createError: unique, updated: 0 }).model, where, create, update,
    )).rejects.toBe(unique);
    await expect(updateOrCreateRow(
      fakeModel({ found: [null], createError: unique }).model, where, create, update, {} as Transaction,
    )).rejects.toBe(unique);
    const other = new Error('connection lost');
    await expect(updateOrCreateRow(
      fakeModel({ found: [null], createError: other }).model, where, create, update,
    )).rejects.toBe(other);
  });
});
