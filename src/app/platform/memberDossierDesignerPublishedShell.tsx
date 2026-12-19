import React from 'react';

/** Reserved component path for member dossier designer pages (private-vertical package — not in platform repo). */
export const MEMBER_DOSSIER_DESIGNER_COMPONENT_PATH = 'general/member-dossier' as const;

export const MemberDossierDesignerPublishedShell: React.FC = () => (
  <div className="flex h-full min-h-0 w-full flex-1 items-center justify-center p-6 text-sm text-slate-500">
    Member dossier designer shell is provided by the private-vertical package when installed.
  </div>
);