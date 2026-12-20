import React, { useState } from 'react';
import { ListPageShell } from '../../../shared/ui';
import type { AppearancePageModel } from '../hooks/useAppearancePage';
import { useAppearanceShellHeader } from '../hooks/useAppearanceShellHeader';
import { AppearanceShellPreferencesPanel } from './AppearanceShellPreferencesPanel';
import {
  AppearanceWorkspaceSectionNav,
  type AppearanceWorkspaceSection,
} from './AppearanceWorkspaceSectionNav';
import { PortalThemeSection } from './PortalThemeSection';

type ThemeEditorWorkspaceProps = {
  page: AppearancePageModel;
};

/** Appearance: personal Studio prefs for everyone; portal themes for admins (#116 step 5c-2). */
export const ThemeEditorWorkspace: React.FC<ThemeEditorWorkspaceProps> = ({ page }) => {
  const [section, setSection] = useState<AppearanceWorkspaceSection>('shell');

  useAppearanceShellHeader({ enabled: true });

  const activeSection = section === 'portal' && !page.isAdmin ? 'shell' : section;

  return (
    <ListPageShell className="min-h-0 flex-1">
      <AppearanceWorkspaceSectionNav
        section={activeSection}
        onSectionChange={setSection}
        showPortalThemes={page.isAdmin}
      />

      {activeSection === 'shell' ? <AppearanceShellPreferencesPanel /> : null}

      {activeSection === 'portal' ? <PortalThemeSection page={page} /> : null}
    </ListPageShell>
  );
};
