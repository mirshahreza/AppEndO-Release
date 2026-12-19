import React, { useEffect, useState } from 'react';
import { EnglishOnlyCultureScope } from '../../core/culture/EnglishOnlyCultureScope';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { DesignerMarkdownEditorField } from './DesignerRichTextEditor';

export type FormHelpEditDialogProps = {
  open: boolean;
  title: string;
  initialValue: string;
  onSave: (value: string) => void | Promise<void>;
  onClose: () => void;
  saving?: boolean;
};

export const FormHelpEditDialog: React.FC<FormHelpEditDialogProps> = ({
  open,
  title,
  initialValue,
  onSave,
  onClose,
  saving = false,
}) => {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    if (open) {
      setDraft(initialValue);
    }
  }, [initialValue, open]);

  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      title={title}
      size="md"
      onClose={onClose}
      footer={(
        <>
          <AppButton type="button" intent="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </AppButton>
          <AppButton
            type="button"
            intent="primary"
            disabled={saving}
            onClick={() => void Promise.resolve(onSave(draft)).then(onClose)}
          >
            Save help
          </AppButton>
        </>
      )}
    >
      <EnglishOnlyCultureScope>
        <DesignerMarkdownEditorField
          value={draft}
          onChange={setDraft}
          ariaLabel={title}
          chromeVariant="flush"
          placeholder="Write end-user help in Markdown…"
        />
      </EnglishOnlyCultureScope>
    </CreateEditModalShell>
  );
};