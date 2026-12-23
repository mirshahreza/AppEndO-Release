import { readSettingsObject, writeSettingsObject } from '../config/settingsFile';
import {
  normalizePlatformStudioToolsConfig,
  type PlatformStudioToolsConfig,
} from '../../shared/api/contracts/studioTools/config';
import { readPlatformBlob, writePlatformBlob } from '../services/settings/platformSettingsStore';

const STUDIO_TOOLS_CONFIG_KEY = 'platformStudioTools';

export const getPlatformStudioToolsConfig = (settingsPath: string): PlatformStudioToolsConfig =>
  readPlatformBlob(
    settingsPath,
    STUDIO_TOOLS_CONFIG_KEY,
    (path) => normalizePlatformStudioToolsConfig(readSettingsObject(path)[STUDIO_TOOLS_CONFIG_KEY]),
    normalizePlatformStudioToolsConfig,
  );

export const savePlatformStudioToolsConfig = (
  settingsPath: string,
  config: unknown,
): PlatformStudioToolsConfig =>
  writePlatformBlob(
    settingsPath,
    STUDIO_TOOLS_CONFIG_KEY,
    normalizePlatformStudioToolsConfig(config),
    (path, value) => {
      const settings = readSettingsObject(path);
      settings[STUDIO_TOOLS_CONFIG_KEY] = value;
      writeSettingsObject(path, settings);
      return value;
    },
  );
