import React from 'react';
import { Link2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { SchemaObjectDependencyItem } from '../../../shared/api/contracts/data-sources/schemaObjectDependencies';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import type { DataStudioExplorerObjectKind } from '../types';
import { DialogHeaderTitle } from './DialogParts';
import { SchemaObjectDependenciesSection } from './SchemaObjectDependenciesSection';

type EdgeModelModelerDependenciesDialogProps = {
  open: boolean;
  onClose: () => void;
  dataSourceId: string;
  objectName: string;
  objectKind: DataStudioExplorerObjectKind;
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
};

export const EdgeModelModelerDependenciesDialog: React.FC<EdgeModelModelerDependenciesDialogProps> = ({
  open,
  onClose,
  dataSourceId,
  objectName,
  objectKind,
  onOpenObject,
  resolveObjectHref,
}) => {
  const t = useOptionalCultureT();

  if (!open) {
    return null;
  }

  const title = t('dataStudio.modeler.dependencies');

  return (
    <CreateEditModalShell
      size="maximized"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Link2} title={title} name={objectName} />}
      onClose={onClose}
      onBackdropClick={onClose}
      shellClassName={`flex min-h-0 flex-col overflow-hidden ${CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}`}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <SchemaObjectDependenciesSection
        chrome="none"
        layout="columns"
        dataSourceId={dataSourceId}
        objectName={objectName}
        objectKind={objectKind}
        resolveObjectHref={resolveObjectHref}
        onOpenObject={(item) => {
          onClose();
          onOpenObject(item);
        }}
      />
    </CreateEditModalShell>
  );
};
