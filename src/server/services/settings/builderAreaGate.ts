import type { NextFunction, Request, Response } from 'express';
import {
  isBuilderAreaOpen,
  type StudioBuilderAreaId,
} from '../../../shared/api/contracts/studioTools/config';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { getPlatformStudioToolsConfig } from '../../db/studioToolsSettingsStore';
import { HttpError } from '../../errors/HttpError';
import { activeNodeHasFeature } from '../node/activeNode';

/**
 * Settings → Studio tools → Builder areas, enforced on the server. Only authoring by hand or by the
 * assistant is closed. Package installs, Data API publishing, shell setup and every run or read path
 * write or read through their own services and never pass here.
 */
const AREA_LABELS: Record<StudioBuilderAreaId, string> = {
  clientComponents: 'Client Components',
  serverFunctions: 'Server Functions',
};

/** Assistant tools that write in an area, or only teach how to. Reading and running stay available. */
const AREA_TOOL_NAMES: Record<StudioBuilderAreaId, readonly string[]> = {
  clientComponents: [
    'draft_component_layout',
    'draft_application_scaffold',
    'designer_insert_palette_item',
    'designer_set_prop',
    'get_base_component_guide',
  ],
  serverFunctions: ['draft_server_function', 'get_sandbox_reference'],
};

const AREA_WORKSPACE_PREFIXES: Record<StudioBuilderAreaId, string> = {
  clientComponents: 'workspace/designer/',
  serverFunctions: 'workspace/server-functions/',
};

const AREA_IDS = Object.keys(AREA_LABELS) as StudioBuilderAreaId[];

export const builderAreaClosedMessage = (area: StudioBuilderAreaId): string =>
  `${AREA_LABELS[area]} is turned off in Settings → Studio tools.`;

/** The message to show when the area is off, or null when it is open. */
export const builderAreaRefusal = (area: StudioBuilderAreaId | null | undefined): string | null => {
  if (!area) return null;
  if (!activeNodeHasFeature('development')) return `${AREA_LABELS[area]} is not part of this node.`;
  return isBuilderAreaOpen(getPlatformStudioToolsConfig(SETTINGS_PATH), area) ? null : builderAreaClosedMessage(area);
};

export const builderAreaForTool = (toolName: string): StudioBuilderAreaId | null =>
  AREA_IDS.find((area) => AREA_TOOL_NAMES[area].includes(toolName)) ?? null;

/** Area of a repo-relative workspace file, with either slash. */
export const builderAreaForPath = (relativePath: string): StudioBuilderAreaId | null => {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\.?\//, '');
  return AREA_IDS.find((area) => normalized.startsWith(AREA_WORKSPACE_PREFIXES[area])) ?? null;
};

export const assertBuilderAreaOpen = (area: StudioBuilderAreaId | null | undefined): void => {
  const refusal = builderAreaRefusal(area);
  if (refusal) throw new HttpError(403, refusal, { code: 'builder_area_off', area });
};

/** Route guard for the authoring endpoints of an area. */
export const requireBuilderArea = (area: StudioBuilderAreaId) =>
  (_req: Request, res: Response, next: NextFunction): void => {
    const refusal = builderAreaRefusal(area);
    if (refusal) {
      res.status(403).json({ success: false, error: refusal, code: 'builder_area_off', area });
      return;
    }
    next();
  };
