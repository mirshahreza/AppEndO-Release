import { describe, expect, it } from 'vitest';
import type { TranslationFn } from '../../../../core/culture/TranslationRuntime';
import iqBundle from '../../../../core/system-extensions/culture-packs/iq/bundle';
import irBundle from '../../../../core/system-extensions/culture-packs/ir/bundle';
import usBundle from '../../../../core/system-extensions/culture-packs/us/bundle';
import { registerCoreActionPack } from '../../../../server/domain/workflow/actions/corePack';
import { listAvailableActionDefinitions } from '../../../../server/domain/workflow/actions/registry';
import {
  actionFieldDescription,
  actionFieldDescriptionKey,
  actionFieldLabel,
  actionFieldLabelKey,
  actionName,
  actionNameKey,
} from '../actionCatalogText';

type SchemaProperty = { description?: string };

const schemaProperties = (ref: unknown): [string, SchemaProperty][] =>
  Object.entries((ref as { schema?: { properties?: Record<string, SchemaProperty> } }).schema?.properties ?? {});

describe('actionCatalogText', () => {
  it('has a text in every culture for each corePack Action name, field and field description', () => {
    registerCoreActionPack();
    const definitions = listAvailableActionDefinitions();
    expect(definitions.length).toBeGreaterThan(50);

    const keys = new Set<string>();
    for (const definition of definitions) {
      keys.add(actionNameKey(definition.key));
      for (const schema of [definition.configSchema, definition.inputSchema]) {
        for (const [field, property] of schemaProperties(schema)) {
          keys.add(actionFieldLabelKey(definition.key, field));
          if (property.description) keys.add(actionFieldDescriptionKey(definition.key, field));
        }
      }
    }

    for (const [culture, bundle] of Object.entries({ us: usBundle, ir: irBundle, iq: iqBundle })) {
      const texts = bundle as Record<string, string>;
      expect([...keys].filter((key) => !texts[key]), `keys missing in ${culture}`).toEqual([]);
    }
  });

  it('uses the translated text, and the schema text when there is none', () => {
    const texts: Record<string, string> = {
      [actionNameKey('text.join')]: 'Name',
      [actionFieldLabelKey('text.join', 'parts')]: 'Label',
      [actionFieldDescriptionKey('text.join', 'parts')]: 'Description',
    };
    const t: TranslationFn = (key) => texts[key] ?? key;

    expect(actionName(t, 'text.join')).toBe('Name');
    expect(actionFieldLabel(t, 'text.join', 'parts', 'Schema')).toBe('Label');
    expect(actionFieldDescription(t, 'text.join', 'parts', 'Schema')).toBe('Description');

    expect(actionName(t, 'shop.content-get')).toBe('Content get');
    expect(actionFieldLabel(t, 'shop.content-get', 'id', 'Schema')).toBe('Schema');
    expect(actionFieldLabel(t, undefined, 'parts', 'Schema')).toBe('Schema');
    expect(actionFieldDescription(t, 'shop.content-get', 'id', undefined)).toBeUndefined();
  });
});
