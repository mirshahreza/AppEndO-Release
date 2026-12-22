import React from 'react';
import {
  Code2,
  Columns2,
  Copy,
  Eye,
  Maximize2,
  Monitor,
  PencilLine,
  Smartphone,
  Tablet,
  WandSparkles,
} from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../operations/operationsI18n';
import type { HtmlEditorStats } from '../../lib/htmlEditorStats';
import { AppButton } from '../AppButton';
import type { HtmlEditorMode, HtmlEditorPreviewDevice } from './types';

const MODE_BUTTONS: Array<{
  mode: HtmlEditorMode;
  labelKey: string;
  icon: React.ReactNode;
}> = [
  { mode: 'visual', labelKey: 'contentEditor.html.mode.visual', icon: <PencilLine className="h-3.5 w-3.5" /> },
  { mode: 'source', labelKey: 'contentEditor.html.mode.source', icon: <Code2 className="h-3.5 w-3.5" /> },
  { mode: 'split', labelKey: 'contentEditor.html.mode.split', icon: <Columns2 className="h-3.5 w-3.5" /> },
  { mode: 'preview', labelKey: 'contentEditor.html.mode.preview', icon: <Eye className="h-3.5 w-3.5" /> },
];

const DEVICE_BUTTONS: Array<{
  device: HtmlEditorPreviewDevice;
  labelKey: string;
  icon: React.ReactNode;
}> = [
  { device: 'fluid', labelKey: 'contentEditor.html.width.fluid', icon: <Maximize2 className="h-3.5 w-3.5" /> },
  { device: 'desktop', labelKey: 'contentEditor.html.width.desktop', icon: <Monitor className="h-3.5 w-3.5" /> },
  { device: 'tablet', labelKey: 'contentEditor.html.width.tablet', icon: <Tablet className="h-3.5 w-3.5" /> },
  { device: 'mobile', labelKey: 'contentEditor.html.width.mobile', icon: <Smartphone className="h-3.5 w-3.5" /> },
];

export type HtmlEditorModeBarProps = {
  mode: HtmlEditorMode;
  onModeChange: (mode: HtmlEditorMode) => void;
  previewDevice: HtmlEditorPreviewDevice;
  onPreviewDeviceChange: (device: HtmlEditorPreviewDevice) => void;
  stats: HtmlEditorStats;
  readOnly?: boolean;
  formatting?: boolean;
  showStats?: boolean;
  onFormat?: () => void;
  onCopy?: () => void;
  className?: string;
};

export const HtmlEditorModeBar: React.FC<HtmlEditorModeBarProps> = ({
  mode,
  onModeChange,
  previewDevice,
  onPreviewDeviceChange,
  stats,
  readOnly = false,
  formatting = false,
  showStats = true,
  onFormat,
  onCopy,
  className,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const count = (key: string, value: number) => (
    interpolateOperationsTemplate(t(key), { count: value.toLocaleString(locale) })
  );
  const showDeviceControls = mode === 'preview' || mode === 'split';

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/80 px-2 py-1.5',
        className,
      )}
      data-html-editor-mode-bar="true"
    >
      <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={t('contentEditor.html.modes')}>
        {MODE_BUTTONS.map((item) => (
          <AppButton
            key={item.mode}
            type="button"
            intent={mode === item.mode ? 'toggle-on' : 'toggle-off'}
            size="sm"
            aria-label={t(item.labelKey)}
            title={t(item.labelKey)}
            onClick={() => onModeChange(item.mode)}
          >
            {item.icon}
            {t(item.labelKey)}
          </AppButton>
        ))}
      </div>

      <span className="mx-0.5 hidden h-5 w-px shrink-0 bg-slate-200 sm:block" aria-hidden="true" />

      <div className="flex flex-wrap items-center gap-1">
        {!readOnly && onFormat ? (
          <AppButton
            type="button"
            intent="utility"
            size="sm"
            disabled={formatting || (mode !== 'source' && mode !== 'split')}
            title={`${t('contentEditor.html.formatHint')} (Ctrl+Shift+F)`}
            aria-label={t('contentEditor.html.formatHint')}
            onClick={onFormat}
          >
            <WandSparkles className="h-3.5 w-3.5" />
            {t('contentEditor.html.format')}
          </AppButton>
        ) : null}
        {onCopy ? (
          <AppButton
            type="button"
            intent="utility"
            size="sm"
            title={t('contentEditor.html.copyHint')}
            aria-label={t('contentEditor.html.copyHint')}
            onClick={onCopy}
          >
            <Copy className="h-3.5 w-3.5" />
            {t('contentEditor.html.copy')}
          </AppButton>
        ) : null}
      </div>

      {showDeviceControls ? (
        <>
          <span className="mx-0.5 hidden h-5 w-px shrink-0 bg-slate-200 sm:block" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('contentEditor.html.widths')}>
            {DEVICE_BUTTONS.map((item) => (
              <AppButton
                key={item.device}
                type="button"
                intent={previewDevice === item.device ? 'toggle-on' : 'toggle-off'}
                size="icon-sm"
                className="h-7 w-7 min-h-7 min-w-7 p-0"
                aria-label={t(item.labelKey)}
                title={t(item.labelKey)}
                onClick={() => onPreviewDeviceChange(item.device)}
              >
                {item.icon}
              </AppButton>
            ))}
          </div>
        </>
      ) : null}

      {showStats ? (
        <div className="ms-auto flex items-center gap-2 ps-[4px] text-[11px] tabular-nums text-slate-500">
          <span title={t('contentEditor.html.charsHint')}>{count('contentEditor.html.chars', stats.characters)}</span>
          <span aria-hidden="true">·</span>
          <span title={t('contentEditor.html.wordsHint')}>{count('contentEditor.html.words', stats.words)}</span>
        </div>
      ) : null}
    </div>
  );
};
