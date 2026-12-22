import * as React from 'react';
import { Tags } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { SURFACE_BG_CLASS } from '../../../../shared/ui/neutralTones';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './DesignerDialog';
import { CatalogTagsField, type CatalogTagsFieldHandle } from '../../../../shared/ui';

export type DesignerTagsDialogProps = {
  open: boolean;
  error: string | null;
  componentName: string;
  tags: string[];
  suggestions?: readonly string[];
  onTagsChange: (tags: string[]) => void;
  onClose: () => void;
};

export const DesignerTagsDialog: React.FC<DesignerTagsDialogProps> = ({
  open,
  error,
  componentName,
  tags,
  suggestions = [],
  onTagsChange,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const tagsFieldRef = React.useRef<CatalogTagsFieldHandle>(null);

  const handleClose = React.useCallback(() => {
    tagsFieldRef.current?.flush();
    onClose();
  }, [onClose]);

  return (
    <DesignerDialog
      title={t('designer.tags.title')}
      titleExtra={componentName ? (
        <bdi className="min-w-0 truncate text-sm font-semibold text-indigo-700" title={componentName}>
          {componentName}
        </bdi>
      ) : null}
      titleIcon={<Tags className="h-4 w-4 text-indigo-600" />}
      open={open}
      onClose={handleClose}
      band={t('designer.tags.hint')}
      surfaceClassName="max-w-4xl"
      bodyClassName={DESIGNER_DIALOG_BODY_CLASS}
    >
      {open ? (
        <div
          className={`flex flex-col gap-2 p-[15px] ${SURFACE_BG_CLASS}`}
          data-dialog-initial-focus=""
        >
          <CatalogTagsField
            ref={tagsFieldRef}
            label=""
            ariaLabel={t('designer.tags.title')}
            placeholder={t('designer.tags.placeholder')}
            value={tags}
            onChange={onTagsChange}
            suggestions={suggestions}
          />
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </div>
      ) : null}
    </DesignerDialog>
  );
};
