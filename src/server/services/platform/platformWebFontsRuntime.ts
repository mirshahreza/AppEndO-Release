import { setPlatformWebFonts } from '../../../core/culture/platformWebFontRegistry';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { ensureBundledWorkspaceWebFontsInSettings } from './platformWebFonts.service';

export function applyPlatformWebFontsRuntime(settingsPath: string = SETTINGS_PATH): void {
  // Returns the stored config with any missing bundled workspace fonts added. Use it directly:
  // without the platform settings cache (no control-plane database) the write is not persisted,
  // so reading the settings again would drop the bundled fonts.
  const config = ensureBundledWorkspaceWebFontsInSettings(settingsPath);
  setPlatformWebFonts(config.fonts);
}
