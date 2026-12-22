import { describe, expect, it } from 'vitest';
import { isolateCode } from '../isolateCode';

const show = (text: string): string => isolateCode(text).replace(/\u2066/g, '<').replace(/\u2069/g, '>');

describe('isolateCode', () => {
  it('isolates backtick code and drops the backticks', () => {
    expect(show('Use `{{path.to.value}}` here.')).toBe('Use <{{path.to.value}}> here.');
  });

  it('isolates a whole template run without backticks', () => {
    expect(show('Repeat {{#each items}}...{{.}}/{{@index}}...{{/each}} or {{x}}.'))
      .toBe('Repeat <{{#each items}}...{{.}}/{{@index}}...{{/each}}> or <{{x}}>.');
  });

  it('isolates a reference but not the full stop after it', () => {
    expect(show('For example @NODE:previous.list.')).toBe('For example <@NODE:previous.list>.');
    expect(show('Type @ to pick one, or a@example.com')).toBe('Type @ to pick one, or a@example.com');
  });

  it('isolates an object example', () => {
    expect(show('Like { "sku": "Code" }.')).toBe('Like <{ "sku": "Code" }>.');
  });
});
