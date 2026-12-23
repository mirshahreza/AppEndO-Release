import * as React from 'react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import type { DesignerAction, DesignerDocument } from '../../../../domain/component-designer/types';
import { FooterLabelDropdown, ToolbarFilterSelect, UiCheckbox, UiSegmentedControl } from '../../../../shared/ui';
import {
  readShellBoundedEdge,
  readShellBoundedMaxWidth,
  readShellLayoutWidth,
  readShellLayoutWidthUserControl,
} from '../../../../shared/ui/shell-foundation/shellLayoutWidth';

const WIDTH_ITEMS = [
  { id: 'fluid', labelKey: 'designer.live.shell.fluid' },
  { id: 'bounded', labelKey: 'designer.live.shell.bounded' },
] as const;

const SHELL_BOUNDED_MAX_OPTIONS = [
  { value: 'sm', labelKey: 'designer.live.shell.sm' },
  { value: 'md', labelKey: 'designer.live.shell.md' },
  { value: 'lg', labelKey: 'designer.live.shell.lg' },
] as const;

const SHELL_BOUNDED_EDGE_OPTIONS = [
  { value: 'outset', labelKey: 'designer.live.shell.outset' },
  { value: 'hairline', labelKey: 'designer.live.shell.hairline' },
  { value: 'shadow', labelKey: 'designer.live.shell.shadow' },
] as const;

type LiveDesignerShellLayoutControlProps = {
  document: DesignerDocument;
  dispatch: React.Dispatch<DesignerAction>;
  variant?: 'toolbar' | 'footer' | 'properties';
};

function useShellLayoutPatch(
  document: DesignerDocument,
  dispatch: React.Dispatch<DesignerAction>,
) {
  const layoutWidth = readShellLayoutWidth(document);
  const boundedMaxWidth = readShellBoundedMaxWidth(document);
  const boundedEdge = readShellBoundedEdge(document);
  const layoutWidthUserControl = readShellLayoutWidthUserControl(document);

  return React.useCallback((partial: Partial<{
    layoutWidth: 'fluid' | 'bounded';
    boundedMaxWidth: 'sm' | 'md' | 'lg';
    boundedEdge: 'hairline' | 'shadow' | 'outset';
    layoutWidthUserControl: boolean;
  }>) => {
    dispatch({
      type: 'set-shell-layout-width',
      layoutWidth: partial.layoutWidth ?? layoutWidth,
      boundedMaxWidth: partial.boundedMaxWidth ?? boundedMaxWidth,
      boundedEdge: partial.boundedEdge ?? boundedEdge,
      layoutWidthUserControl: partial.layoutWidthUserControl ?? layoutWidthUserControl,
    });
  }, [boundedEdge, boundedMaxWidth, dispatch, layoutWidth, layoutWidthUserControl]);
}

export const LiveDesignerShellLayoutControl: React.FC<LiveDesignerShellLayoutControlProps> = ({
  document,
  dispatch,
  variant = 'toolbar',
}) => {
  const t = useOptionalCultureT();
  const widthItems = WIDTH_ITEMS.map(({ id, labelKey }) => ({ id, label: t(labelKey) }));
  const maxOptions = SHELL_BOUNDED_MAX_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }));
  const edgeOptions = SHELL_BOUNDED_EDGE_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }));
  const layoutWidth = readShellLayoutWidth(document);
  const boundedMaxWidth = readShellBoundedMaxWidth(document);
  const boundedEdge = readShellBoundedEdge(document);
  const layoutWidthUserControl = readShellLayoutWidthUserControl(document);
  const patch = useShellLayoutPatch(document, dispatch);

  if (variant === 'properties') {
    return (
      <div className="space-y-3" data-testid="live-designer-shell-layout-controls">
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">{t('designer.live.shell.defaultWidth')}</span>
          <UiSegmentedControl
            ariaLabel={t('designer.live.shell.defaultWidth')}
            items={widthItems}
            selectedKey={layoutWidth}
            onSelectionChange={(key) => {
              if (key === 'fluid' || key === 'bounded') {
                patch({ layoutWidth: key });
              }
            }}
            className="w-full max-w-md"
          />
        </div>
        {layoutWidth === 'bounded' ? (
          <>
            <ToolbarFilterSelect
              ariaLabel={t('designer.live.shell.columnWidth')}
              value={boundedMaxWidth}
              options={maxOptions}
              onChange={(value) => {
                if (value === 'sm' || value === 'md' || value === 'lg') {
                  patch({ boundedMaxWidth: value });
                }
              }}
              className="w-full max-w-md"
            />
            <ToolbarFilterSelect
              ariaLabel={t('designer.live.shell.columnEdge')}
              value={boundedEdge}
              options={edgeOptions}
              onChange={(value) => {
                if (value === 'hairline' || value === 'shadow' || value === 'outset') {
                  patch({ boundedEdge: value });
                }
              }}
              className="w-full max-w-md"
            />
            <UiCheckbox
              checked={layoutWidthUserControl}
              onChange={(event) => patch({ layoutWidthUserControl: event.target.checked })}
            >
              {t('designer.live.shell.userControl')}
            </UiCheckbox>
          </>
        ) : null}
      </div>
    );
  }

  if (variant === 'footer') {
    return (
      <FooterShellLayoutControl
        layoutWidth={layoutWidth}
        boundedMaxWidth={boundedMaxWidth}
        boundedEdge={boundedEdge}
        onPatch={patch}
      />
    );
  }

  return (
    <div
      className="flex min-w-0 flex-wrap items-center justify-center gap-2"
      data-testid="live-designer-shell-layout-controls"
    >
      <span className="text-xs font-semibold text-slate-600">{t('designer.live.shell.pageWidth')}</span>
      <UiSegmentedControl
        ariaLabel={t('designer.live.shell.pageWidth')}
        items={widthItems}
        selectedKey={layoutWidth}
        onSelectionChange={(key) => {
          if (key === 'fluid' || key === 'bounded') {
            patch({ layoutWidth: key });
          }
        }}
        className="shrink-0"
      />
      {layoutWidth === 'bounded' ? (
        <>
          <ToolbarFilterSelect
            ariaLabel={t('designer.live.shell.columnWidth')}
            value={boundedMaxWidth}
            options={maxOptions}
            onChange={(value) => {
              if (value === 'sm' || value === 'md' || value === 'lg') {
                patch({ boundedMaxWidth: value });
              }
            }}
            className="min-w-[9.5rem]"
          />
          <ToolbarFilterSelect
            ariaLabel={t('designer.live.shell.columnEdge')}
            value={boundedEdge}
            options={edgeOptions}
            onChange={(value) => {
              if (value === 'hairline' || value === 'shadow' || value === 'outset') {
                patch({ boundedEdge: value });
              }
            }}
            className="min-w-[8.5rem]"
          />
        </>
      ) : null}
    </div>
  );
};

const FooterShellLayoutControl: React.FC<{
  layoutWidth: 'fluid' | 'bounded';
  boundedMaxWidth: 'sm' | 'md' | 'lg';
  boundedEdge: 'hairline' | 'shadow' | 'outset';
  onPatch: ReturnType<typeof useShellLayoutPatch>;
}> = ({ layoutWidth, boundedMaxWidth, boundedEdge, onPatch }) => {
  const t = useOptionalCultureT();
  const widthOptions = [
    { value: 'fluid' as const, label: t('designer.live.shell.fluid') },
    { value: 'bounded' as const, label: t('designer.live.shell.bounded') },
  ];
  const maxOptions = SHELL_BOUNDED_MAX_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }));
  const edgeOptions = SHELL_BOUNDED_EDGE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }));

  return (
    <div className="flex min-w-0 items-center gap-1.5" data-testid="live-designer-shell-layout-controls">
      <span className="shrink-0 font-semibold uppercase tracking-wide text-slate-600">{t('designer.live.shell.page')}</span>
      <FooterLabelDropdown
        ariaLabel={t('designer.live.shell.pageWidth')}
        value={layoutWidth}
        options={widthOptions}
        onChange={(next) => onPatch({ layoutWidth: next })}
        triggerClassName="text-violet-700 hover:text-violet-800"
      />
      {layoutWidth === 'bounded' ? (
        <>
          <FooterLabelDropdown
            ariaLabel={t('designer.live.shell.columnWidth')}
            value={boundedMaxWidth}
            options={maxOptions}
            onChange={(next) => onPatch({ boundedMaxWidth: next })}
            triggerClassName="text-violet-700 hover:text-violet-800"
          />
          <FooterLabelDropdown
            ariaLabel={t('designer.live.shell.columnEdge')}
            value={boundedEdge}
            options={edgeOptions}
            onChange={(next) => onPatch({ boundedEdge: next })}
            triggerClassName="text-violet-700 hover:text-violet-800"
          />
        </>
      ) : null}
    </div>
  );
};
