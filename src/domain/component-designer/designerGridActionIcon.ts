import * as LucideIcons from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toLucidePascalCase } from '../../shared/lib/lucideIconRegistry';

/**
 * Looks an icon up by the name stored in a page, so it keeps the whole icon set (about 1 MB). Kept
 * apart from `designerGridActionColumns`, which the shell loads for its parsers on every first open.
 */
export const resolveDesignerGridActionIcon = (iconName: string): LucideIcon => {
  const trimmed = iconName.trim();
  if (!trimmed) {
    return LucideIcons.Settings;
  }

  const pascal = toLucidePascalCase(trimmed);
  const icon = (LucideIcons as Record<string, LucideIcon | undefined>)[pascal]
    ?? (LucideIcons as Record<string, LucideIcon | undefined>)[trimmed];
  return icon ?? LucideIcons.Settings;
};
