import { describe, expect, it } from 'vitest';
import { isTransientDatabaseConnectionError } from '../databaseDisconnectGuard';

const connectionError = (code: string, innerCode: string): Error => {
  const inner = Object.assign(new Error(`read ${innerCode}`), { code: innerCode });
  return Object.assign(new Error('Connection lost - read ECONNRESET'), {
    name: 'ConnectionError',
    code,
    originalError: Object.assign(new Error('Connection lost'), { code, cause: inner }),
  });
};

describe('isTransientDatabaseConnectionError', () => {
  it('keeps the server alive for a reset SQL Server socket', () => {
    expect(isTransientDatabaseConnectionError(connectionError('ESOCKET', 'ECONNRESET'))).toBe(true);
  });

  it('finds the code on a wrapped cause', () => {
    const wrapped = Object.assign(new Error('query failed'), { cause: { code: 'ETIMEOUT' } });
    expect(isTransientDatabaseConnectionError(wrapped)).toBe(true);
  });

  it('finds a dead socket on Sequelize parent/original', () => {
    const wrapped = Object.assign(new Error('ConnectionError'), {
      name: 'SequelizeConnectionError',
      parent: { code: 'ECONNCLOSED' },
    });
    expect(isTransientDatabaseConnectionError(wrapped)).toBe(true);
  });

  it('lets every other rejection end the process', () => {
    expect(isTransientDatabaseConnectionError(new TypeError('x is undefined'))).toBe(false);
    expect(isTransientDatabaseConnectionError(Object.assign(new Error('login failed'), { code: 'ELOGIN' }))).toBe(false);
    expect(isTransientDatabaseConnectionError(undefined)).toBe(false);
    expect(isTransientDatabaseConnectionError('ESOCKET')).toBe(false);
  });
});
