import React, { useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { formatNavigationIconRefLabel } from '../../../shared/lib/navigationIcons/navigationIconRef';
import { AppButton, FormField, NavigationIconPickerDialog } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, TEXT_DEFAULT_CLASS } from '../../../shared/ui/neutralTones';
import { DEFAULT_IDEA_ICON, resolveIdeaIconRef } from '../ideaFoundryCatalog';

type IdeaIconPickerFieldProps = {
  value: string | null;
  onChange: (icon: string) => void;
};

export const IdeaIconPickerField: React.FC<IdeaIconPickerFieldProps> = ({
  value,
  onChange,
}) => {
  const t = useOptionalCultureT();
  const [open, setOpen] = useState(false);
  const resolved = resolveIdeaIconRef(value);
  const chosen = Boolean(value?.trim());
  const label = chosen
    ? formatNavigationIconRefLabel(resolved)
    : interpolateOperationsTemplate(t('ideaFoundry.wizard.icon.default'), {
      icon: `\u2068${formatNavigationIconRefLabel(DEFAULT_IDEA_ICON).replace(/^[a-z]+:/, '')}\u2069`,
    });

  return (
    <>
      <FormField
        label={t('ideaFoundry.wizard.icon')}
        layout="side"
        hint={t('ideaFoundry.wizard.icon.hint')}
        className="min-w-0 w-full flex-1"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
            <NavigationIcon iconRef={resolved} className={cn('h-4 w-4', TEXT_DEFAULT_CLASS)} />
          </span>
          <AppButton
            type="button"
            size="sm"
            intent="secondary"
            className="flex min-w-0 flex-1 justify-start"
            aria-label={t('ideaFoundry.wizard.icon.choose')}
            onClick={() => setOpen(true)}
          >
            <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <bdi className={cn('truncate text-xs', chosen && 'font-mono')}>{label}</bdi>
          </AppButton>
        </div>
      </FormField>
      <NavigationIconPickerDialog
        open={open}
        selectedIcon={value ?? undefined}
        onClose={() => setOpen(false)}
        onSelect={(icon) => {
          onChange(icon);
          setOpen(false);
        }}
      />
    </>
  );
};
