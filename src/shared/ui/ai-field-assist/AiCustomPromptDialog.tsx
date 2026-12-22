import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { ConfirmDialogShell } from '../ConfirmDialogShell';
import { FormField } from '../FormSection';
import { UiTextareaCore } from '../HeroFieldControls';

export type AiCustomPromptDialogProps = {
  open: boolean;
  isRunning?: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (prompt: string) => void;
};

export const AiCustomPromptDialog: React.FC<AiCustomPromptDialogProps> = ({
  open,
  isRunning = false,
  error,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();
  const [prompt, setPrompt] = useState('');

  React.useEffect(() => {
    if (open) {
      setPrompt('');
    }
  }, [open]);

  return (
    <ConfirmDialogShell
      open={open}
      title={t('aiAssist.prompt.title')}
      icon={<Sparkles className="h-4 w-4" />}
      iconToneClassName="text-indigo-600"
      size="md"
      onClose={onClose}
      onConfirm={() => onSubmit(prompt.trim())}
      confirmIntent="primary"
      confirmLabel={t('aiAssist.prompt.run')}
      confirmIcon={<Sparkles className="h-3.5 w-3.5" />}
      initialFocus="none"
      isConfirming={isRunning}
      confirmingLabel={t('aiAssist.working')}
      confirmDisabled={!prompt.trim()}
      error={error}
      bodyClassName="w-full min-w-0"
    >
      <FormField label={t('aiAssist.prompt.label')} className="w-full min-w-0">
        <UiTextareaCore
          id="eua-custom-prompt"
          className="block w-full min-w-0"
          rows={5}
          autoFocus
          disabled={isRunning}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={t('aiAssist.prompt.placeholder')}
        />
      </FormField>
    </ConfirmDialogShell>
  );
};
