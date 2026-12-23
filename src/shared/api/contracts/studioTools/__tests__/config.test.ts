import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG,
  STUDIO_TOOLS_ITEM_IDS,
  normalizePlatformStudioToolsConfig,
  resolveClosedBuilderPageKeys,
  resolveVisibleStudioTools,
} from '../config';

describe('studio tools config', () => {
  it('turns everything on when nothing valid is stored', () => {
    for (const raw of [undefined, null, [], 'off', {}, { enabled: 'no', items: { editComponent: 0 } }]) {
      expect(normalizePlatformStudioToolsConfig(raw)).toEqual(DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG);
    }
    expect(resolveVisibleStudioTools(DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG)).toEqual([...STUDIO_TOOLS_ITEM_IDS]);
  });

  it('hides only the items that are off', () => {
    const config = normalizePlatformStudioToolsConfig({ items: { inlineTranslations: false, pageLoadProfile: false } });
    expect(resolveVisibleStudioTools(config)).toEqual(['accessAssistant', 'editComponent']);
  });

  it('hides every item when the master switch is off, and keeps the item choices', () => {
    const config = normalizePlatformStudioToolsConfig({ enabled: false, items: { editComponent: false } });
    expect(resolveVisibleStudioTools(config)).toEqual([]);
    expect(config.items).toEqual({ ...DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items, editComponent: false });
  });

  it('closes only the pages of the builder area that is off, whatever the master switch says', () => {
    const closed = (raw: unknown) => [...resolveClosedBuilderPageKeys(normalizePlatformStudioToolsConfig(raw))];
    expect(closed({ enabled: false })).toEqual([]);
    expect(closed({ builders: { clientComponents: false } })).toEqual(['client-components', 'base-components']);
    expect(closed({ enabled: false, builders: { serverFunctions: false } })).toEqual(['server-functions', 'dev-reference']);
  });

  it('hides Edit component with Client Components', () => {
    const config = normalizePlatformStudioToolsConfig({ builders: { clientComponents: false } });
    expect(resolveVisibleStudioTools(config)).toEqual(['accessAssistant', 'inlineTranslations', 'pageLoadProfile']);
  });
});
