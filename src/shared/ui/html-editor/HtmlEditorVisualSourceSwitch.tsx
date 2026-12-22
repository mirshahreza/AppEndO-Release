import React from 'react';
import { Code2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton } from '../AppButton';

type HtmlEditorSourceToggleProps = {
  sourceActive: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
};

/** Single source-mode toggle (off = visual, on = HTML source). */
export const HtmlEditorSourceToggle: React.FC<HtmlEditorSourceToggleProps> = ({
  sourceActive,
  onToggle,
  disabled = false,
  className,
}) => {
  const t = useOptionalCultureT();
  return (
  <AppButton
    type="button"
    intent={sourceActive ? 'toggle-on' : 'toggle-off'}
    size="icon-sm"
    className={cn('h-7 w-7 min-h-7 min-w-7 p-0', className)}
    aria-label={sourceActive ? t('contentEditor.html.sourceOn') : t('contentEditor.html.sourceOff')}
    aria-pressed={sourceActive}
    title={sourceActive ? t('contentEditor.html.toVisual') : t('contentEditor.html.toSource')}
    disabled={disabled}
    onClick={(event) => {
      event.preventDefault();
      event.stopPropagation();
      onToggle();
    }}
  >
    <Code2 className="h-3.5 w-3.5" />
  </AppButton>
  );
};
