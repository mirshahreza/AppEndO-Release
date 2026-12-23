import React from 'react';
import { PowerOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { buildSettingsSectionRelativePath } from '../../features/settings/settingsRoute';
import { AppButton } from '../../shared/ui/AppButton';
import { TEXT_SUBTLE_CLASS } from '../../shared/ui/neutralTones';
import { ViewportUnavailablePanel } from '../../shared/ui/ViewportUnavailablePanel';
import { useAuth } from '../../contexts/AuthContext';
import { isAdminUser } from '../guards/roleAccess';
import { usePlatformMount } from './PlatformMountContext';

/** Shown at the address of a page whose builder area is off in Settings → Studio tools. */
export const BuilderAreaClosedPage: React.FC = () => {
  const t = useOptionalCultureT();
  const navigate = useNavigate();
  const { mountId, toMountPath } = usePlatformMount();
  const canOpenSettings = isAdminUser(useAuth().currentUser);

  return (
    <ViewportUnavailablePanel
      title={t('shell.builderAreaClosed.title')}
      message={t('shell.builderAreaClosed.message')}
      icon={<PowerOff className={`h-7 w-7 ${TEXT_SUBTLE_CLASS}`} aria-hidden />}
      action={canOpenSettings ? (
        <AppButton
          intent="primary"
          onClick={() => navigate(toMountPath(buildSettingsSectionRelativePath('studio-tools', mountId)))}
        >
          {t('shell.builderAreaClosed.openSettings')}
        </AppButton>
      ) : undefined}
    />
  );
};
