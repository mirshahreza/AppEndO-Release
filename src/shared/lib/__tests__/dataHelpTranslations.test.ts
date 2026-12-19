import { describe, expect, it } from 'vitest';
import {
  dataHelpColumnKey,
  dataHelpGroupKey,
  dataHelpRelationKey,
  isDataHelpTranslationKey,
  resolveDataHelp,
  stripSimpleMarkdownForPageGuide,
} from '../dataHelpTranslations';

describe('dataHelpTranslations', () => {
  it('builds stable column keys from object and column names', () => {
    expect(dataHelpColumnKey('VERTICAL_Members', 'first_name')).toBe('data.help.vertical_members.column.first_name');
  });

  it('builds relation and group keys', () => {
    expect(dataHelpRelationKey('orders', 'customer')).toBe('data.help.orders.relation.customer');
    expect(dataHelpGroupKey('orders', 'Shipping Address')).toBe('data.help.orders.group.shipping-address');
  });

  it('recognizes data help keys', () => {
    expect(isDataHelpTranslationKey('data.help.orders.column.id')).toBe(true);
    expect(isDataHelpTranslationKey('settings.foo')).toBe(false);
  });

  it('resolves help with silent missing', () => {
    const t = (key: string, options?: { missing?: 'warn' | 'silent' }) => (
      key === 'data.help.orders.column.id' ? 'Order identifier' : key
    );
    expect(resolveDataHelp(t, 'data.help.orders.column.id')).toBe('Order identifier');
    expect(resolveDataHelp(t, 'data.help.orders.column.missing')).toBeUndefined();
    expect(resolveDataHelp(undefined, 'data.help.orders.column.id')).toBeUndefined();
  });

  it('strips simple markdown for page guide', () => {
    expect(stripSimpleMarkdownForPageGuide('**Bold** [link](https://x.test)')).toBe('Bold link');
  });
});