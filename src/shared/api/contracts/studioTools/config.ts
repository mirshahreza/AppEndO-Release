import type { NodeFeature } from '../../../nodeFeatures';

/** Entries of the Studio tools menu, in menu order. */
export const STUDIO_TOOLS_ITEM_IDS = [
  'accessAssistant',
  'inlineTranslations',
  'editComponent',
  'pageLoadProfile',
] as const;

export type StudioToolsItemId = (typeof STUDIO_TOOLS_ITEM_IDS)[number];

/** Studio areas where things are built. Independent of the menu's master switch. */
export const STUDIO_BUILDER_AREA_IDS = ['clientComponents', 'serverFunctions'] as const;

export type StudioBuilderAreaId = (typeof STUDIO_BUILDER_AREA_IDS)[number];

/** Pages that close with each area. */
const BUILDER_AREA_PAGE_KEYS: Record<StudioBuilderAreaId, readonly string[]> = {
  clientComponents: ['client-components', 'base-components'],
  serverFunctions: ['server-functions', 'dev-reference'],
};

/** Which Studio tools the platform offers. Roles are checked separately. */
export type PlatformStudioToolsConfig = {
  /** Master switch: off hides the whole menu, whatever the item switches say. */
  enabled: boolean;
  items: Record<StudioToolsItemId, boolean>;
  /** Off closes the area's pages and its authoring, in the UI and on the server. Running stays on. */
  builders: Record<StudioBuilderAreaId, boolean>;
};

export const DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG: PlatformStudioToolsConfig = {
  enabled: true,
  items: {
    accessAssistant: true,
    inlineTranslations: true,
    editComponent: true,
    pageLoadProfile: true,
  },
  builders: {
    clientComponents: true,
    serverFunctions: true,
  },
};

const readRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function normalizePlatformStudioToolsConfig(raw: unknown): PlatformStudioToolsConfig {
  const source = readRecord(raw);
  const items = readRecord(source.items);
  const builders = readRecord(source.builders);
  const read = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  return {
    enabled: read(source.enabled, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.enabled),
    items: {
      accessAssistant: read(items.accessAssistant, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items.accessAssistant),
      inlineTranslations: read(items.inlineTranslations, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items.inlineTranslations),
      editComponent: read(items.editComponent, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items.editComponent),
      pageLoadProfile: read(items.pageLoadProfile, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.items.pageLoadProfile),
    },
    builders: {
      clientComponents: read(builders.clientComponents, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.builders.clientComponents),
      serverFunctions: read(builders.serverFunctions, DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG.builders.serverFunctions),
    },
  };
}

/**
 * What the switches come to on this node (issue #316): they never open what the node leaves out.
 * `nodeFeatures` is undefined only until the boot payload arrives.
 */
export function limitStudioToolsToNode(
  config: PlatformStudioToolsConfig,
  nodeFeatures: readonly NodeFeature[] | undefined,
): PlatformStudioToolsConfig {
  if (!nodeFeatures) return config;
  const canBuild = nodeFeatures.includes('development');
  return {
    ...config,
    enabled: config.enabled && nodeFeatures.includes('administration'),
    builders: canBuild ? config.builders : { clientComponents: false, serverFunctions: false },
  };
}

/** Items to show, in menu order. Empty means the menu itself is hidden. */
export function resolveVisibleStudioTools(config: PlatformStudioToolsConfig): StudioToolsItemId[] {
  if (!config.enabled) return [];
  return STUDIO_TOOLS_ITEM_IDS.filter((id) => (
    config.items[id] && (id !== 'editComponent' || isBuilderAreaOpen(config, 'clientComponents'))
  ));
}

export function isBuilderAreaOpen(config: PlatformStudioToolsConfig, area: StudioBuilderAreaId): boolean {
  return config.builders[area];
}

export function resolveClosedBuilderPageKeys(config: PlatformStudioToolsConfig): Set<string> {
  return new Set(STUDIO_BUILDER_AREA_IDS
    .filter((area) => !isBuilderAreaOpen(config, area))
    .flatMap((area) => BUILDER_AREA_PAGE_KEYS[area]));
}
