import type { Transaction } from 'sequelize';
import { toDbBigint } from '../../db/controlPlaneDbValues';

/**
 * Shared value helpers for the workflow repositories and engine. BIGINT ids are passed to
 * Sequelize as strings and come back as strings on SQL Server and PostgreSQL.
 */

/** The Sequelize transaction a workflow write runs in. */
export type WorkflowTransaction = Transaction;

export const toId = (id: number | bigint | string): string => toDbBigint(id);

export const fromId = (id: string | bigint | number): number => Number(id);

export const toIsoString = (value: Date | string | null | undefined): string | null =>
  value instanceof Date ? value.toISOString() : value ? String(value) : null;

export const toNullableId = (id: string | bigint | number | null | undefined): number | null =>
  id !== null && id !== undefined ? fromId(id) : null;
