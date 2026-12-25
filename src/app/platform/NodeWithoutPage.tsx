import React from 'react';
import { PowerOff } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { TEXT_SUBTLE_CLASS } from '../../shared/ui/neutralTones';
import { ViewportUnavailablePanel } from '../../shared/ui/ViewportUnavailablePanel';

/** Shown at the address of a core page this node leaves out (issue #316). No panel setting opens it. */
export const NodeWithoutPage: React.FC = () => {
  const t = useOptionalCultureT();
  return (
    <ViewportUnavailablePanel
      title={t('shell.nodeWithoutPage.title')}
      message={t('shell.nodeWithoutPage.message')}
      icon={<PowerOff className={`h-7 w-7 ${TEXT_SUBTLE_CLASS}`} aria-hidden />}
    />
  );
};
