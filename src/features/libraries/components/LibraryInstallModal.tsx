import React from 'react';
import { Download, Loader2, Package, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell, FormField, UiInput } from '../../../shared/ui';
import { isNpmPackageName } from '../../../core/packages/developerLibraries';

type LibraryInstallModalProps = {
  open: boolean;
  name: string;
  versionRange: string;
  error: string | null;
  isSaving: boolean;
  onNameChange: (value: string) => void;
  onVersionRangeChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const LibraryInstallModal: React.FC<LibraryInstallModalProps> = ({
  open,
  name,
  versionRange,
  error,
  isSaving,
  onNameChange,
  onVersionRangeChange,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();

  if (!open) return null;

  const trimmedName = name.trim();
  const nameInvalid = Boolean(trimmedName) && !isNpmPackageName(trimmedName);

  const canSubmit = !isSaving && Boolean(trimmedName) && !nameInvalid;
  const title = t('libraries.install.title');
  const submitOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || !canSubmit) return;
    event.preventDefault();
    onSubmit();
  };

  return (
    <CreateEditModalShell
      size="sm"
      title={(
        <span className="inline-flex min-w-0 items-center gap-2">
          <Package className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {title}
        </span>
      )}
      ariaLabel={title}
      onClose={onClose}
      closeOnEscape={!isSaving}
      showCloseButton={!isSaving}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="create"
            size="sm"
            onClick={onSubmit}
            disabled={!canSubmit}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {isSaving ? t('libraries.install.busy') : t('actions.install')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField
          label={t('libraries.install.nameLabel')}
          required
          invalid={nameInvalid}
          error={nameInvalid ? t('libraries.install.nameInvalid') : undefined}
          hint={t('libraries.install.nameHint')}
        >
          <UiInput
            size="sm"
            autoDir={false}
            dir={name ? 'ltr' : undefined}
            value={name}
            autoFocus
            onChange={(event) => onNameChange(event.target.value)}
            onKeyDown={submitOnEnter}
            placeholder={t('libraries.install.namePlaceholder')}
            ariaLabel={t('libraries.install.nameLabel')}
            className="font-mono"
            isRequired
            isInvalid={nameInvalid}
          />
        </FormField>
        <FormField label={t('packages.install.versionRange')} hint={t('libraries.install.versionHint')}>
          <UiInput
            size="sm"
            autoDir={false}
            dir={versionRange ? 'ltr' : undefined}
            value={versionRange}
            onChange={(event) => onVersionRangeChange(event.target.value)}
            onKeyDown={submitOnEnter}
            placeholder={t('libraries.install.versionPlaceholder')}
            ariaLabel={t('packages.install.versionRange')}
            className="font-mono"
          />
        </FormField>
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
      </div>
    </CreateEditModalShell>
  );
};
