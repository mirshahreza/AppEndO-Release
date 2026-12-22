import * as React from 'react';
import { Check, MoreHorizontal, Pencil, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { DesignerCodeEditorField } from '../../../shared/ui/DesignerFormFields';
import { AppButton, UiTextarea } from '../../../shared/ui';
import { SURFACE_BG_CLASS, TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './dialogs/DesignerDialog';
import { DesignerFieldRow } from './DesignerFieldRow';
import {
  INSPECTOR_TEXT_SM,
  INSPECTOR_TEXT_XS,
  NESTED_LAYER_DIVIDER_CLASS,
} from '../../../shared/component-designer/inspector/inspectorDesignTokens';

type InspectorPropDialogFieldProps = {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
  /** Returns the translation key of the problem in an invalid draft (e.g. malformed JSON) — Apply is disabled while set. */
  validate?: (draft: string) => string | null;
};

export const InspectorPropDialogField: React.FC<InspectorPropDialogFieldProps> = ({
  label,
  value,
  placeholder,
  onChange,
  hideLabel = false,
  validate,
}) => {
  const t = useOptionalCultureT();
  const editTitle = interpolateOperationsTemplate(t('designer.propDialog.editNamed'), { name: label });
  const [isOpen, setIsOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const validationErrorKey = validate ? validate(draft) : null;

  React.useEffect(() => {
    if (!isOpen) {
      setDraft(value);
    }
  }, [isOpen, value]);

  const preview = value.trim() || placeholder || t('designer.propDialog.notSet');

  const editorControl = (
    <div className="flex min-w-0 items-center gap-1.5">
      <div
        className={`min-w-0 flex-1 truncate rounded-md ${NESTED_LAYER_DIVIDER_CLASS} bg-slate-50/80 px-2 py-1 ${INSPECTOR_TEXT_XS} ${TEXT_SECONDARY_CLASS}`}
        title={value.trim() || undefined}
      >
        <bdi>{preview}</bdi>
      </div>
      <AppButton
        type="button"
        size="icon-sm"
        intent="utility"
        aria-label={editTitle}
        title={editTitle}
        onClick={() => setIsOpen(true)}
      >
        <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
      </AppButton>
    </div>
  );

  return (
    <>
      {hideLabel ? editorControl : (
        <DesignerFieldRow label={label}>
          {editorControl}
        </DesignerFieldRow>
      )}

      <DesignerDialog
        title={editTitle}
        titleIcon={<Pencil className="h-4 w-4 text-indigo-600" />}
        open={isOpen}
        onClose={() => setIsOpen(false)}
        surfaceClassName="max-w-xl"
        bodyClassName={DESIGNER_DIALOG_BODY_CLASS}
        footer={(
          <div className="flex items-center justify-end gap-2">
            <AppButton type="button" intent="cancel" size="sm" onClick={() => setIsOpen(false)}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton
              type="button"
              intent="primary"
              size="sm"
              disabled={Boolean(validationErrorKey)}
              onClick={() => {
                onChange(draft);
                setIsOpen(false);
              }}
            >
              <Check className="h-3.5 w-3.5" />
              {t('actions.apply')}
            </AppButton>
          </div>
        )}
      >
        <div className={`p-[15px] ${SURFACE_BG_CLASS}`} data-dialog-initial-focus="">
          {/*
            `validate` is only ever wired up for jsonEditor fields (InspectorPropFields /
            InspectorPropBindingControl both pass `validateJsonFieldDraft` here) — use it as the
            signal to upgrade to the Monaco JSON editor (syntax highlighting, bracket matching,
            inline parse-error squiggles) instead of a plain textarea. Non-JSON dialog usage
            (e.g. raw `className` editing) has no `validate` and keeps the plain textarea.
          */}
          {validate ? (
            <DesignerCodeEditorField
              ariaLabel={editTitle}
              language="json"
              editorHeight={180}
              lineNumbers={false}
              minimap={false}
              fontSize={12}
              placeholder={placeholder}
              value={draft}
              isInvalid={Boolean(validationErrorKey)}
              onChange={(nextValue) => setDraft(nextValue)}
            />
          ) : (
            <UiTextarea
              value={draft}
              placeholder={placeholder}
              onChange={(event) => setDraft(event.target.value)}
              autoDir={false}
              dir="ltr"
              aiAssist={false}
              className={`min-h-[180px] w-full resize-y font-mono ${INSPECTOR_TEXT_SM} ${TEXT_DEFAULT_CLASS}`}
              ariaLabel={editTitle}
              rows={8}
            />
          )}
          {validationErrorKey ? (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-600">{t(validationErrorKey)}</p>
          ) : null}
        </div>
      </DesignerDialog>
    </>
  );
};
