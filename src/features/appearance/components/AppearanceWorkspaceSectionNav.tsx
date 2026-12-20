import React from 'react';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { UiSegmentedControl } from '../../../shared/ui';
import { appearanceLabel } from '../lib/appearanceCulture';

/** `shell`: every user's own Studio prefs. `portal`: admins edit portal themes (#116 step 5c-2). */
export type AppearanceWorkspaceSection = 'shell' | 'portal';

type AppearanceWorkspaceSectionNavProps = {
  section: AppearanceWorkspaceSection;
  onSectionChange: (section: AppearanceWorkspaceSection) => void;
  /** Admins also see the portal themes section. */
  showPortalThemes: boolean;
};

export const AppearanceWorkspaceSectionNav: React.FC<AppearanceWorkspaceSectionNavProps> = ({
  section,
  onSectionChange,
  showPortalThemes,
}) => {
  const culture = useOptionalCulture();
  const t = culture?.t;

  return (
  <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur-sm">
    <UiSegmentedControl
      ariaLabel={appearanceLabel(t, 'sections.ariaLabel', 'Appearance sections')}
      width="fit"
      items={[
        { id: 'shell', label: appearanceLabel(t, 'sections.shell', 'Shell & layout') },
        ...(showPortalThemes
          ? [{ id: 'portal', label: appearanceLabel(t, 'sections.portal', 'Portal themes') }]
          : []),
      ]}
      selectedKey={section}
      onSelectionChange={(key) => {
        if (key === 'shell' || key === 'portal') {
          onSectionChange(key);
        }
      }}
    />
  </div>
  );
};
