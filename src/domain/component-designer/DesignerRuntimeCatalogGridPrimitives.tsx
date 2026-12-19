import * as React from 'react';

import type { DesignerNode } from './types';
import { mergeClassNames, readBoolean, readNumber, readString, resolveRuntimeNodeClassName } from './runtimeShared';
import type { RuntimeRenderOptions } from './runtimeTypes';
import {
  AvatarWithCaption,
  FieldRowsFilterStack,
  FilterPanelSection,
  CollapsibleFieldFilterPanel,
  GridThreadAffordance,
  StatusChipWithNestedDate,
  type StatusChipTone,
  GridCountBadgeButton,
  GridNewlineStackedLinesCell,
  GridStackedLinesCell,
  InlineBreadcrumbLinks,
  GridDualColumnHeader,
  GridTwoPaneCell,
  type GridCountBadgeChrome,
  type GridStackedLinesTextAlign,
  type InlineBreadcrumbSegment,
} from '../../shared/ui';
import { ToolbarFieldFiltersModeToggle } from '../../shared/ui/ToolbarFieldFiltersModeToggle';
import { CATALOG_INTERACTION_MARKER_APP_BUTTON } from '../../shared/ui/catalog/catalogInteractionState';
import { useVerticalLegacyFieldFilterBarMode } from './designerGridVerticalExtension';

const readStackedLines = (node: DesignerNode): string[] => {
  const primary = readString(node.props.primaryLine).trim();
  const secondary = readString(node.props.secondaryLine).trim();
  const lines = [primary, secondary].filter((line) => line.length > 0);
  if (lines.length > 0) {
    return lines;
  }
  const bundled = readString(node.props.lines);
  if (!bundled.trim()) {
    return ['Primary line', 'Secondary meta'];
  }
  return bundled.split('\n').map((line) => line.trim()).filter(Boolean);
};

const readTextAlign = (node: DesignerNode): GridStackedLinesTextAlign => (
  readString(node.props.textAlign) === 'center' ? 'center' : 'start'
);

const readCountChrome = (node: DesignerNode): GridCountBadgeChrome => (
  readString(node.props.chrome) === 'plainUntilHover' ? 'plainUntilHover' : 'badge'
);

export const DesignerRuntimeGridStackedLinesCell: React.FC<{
  node: DesignerNode;
  options: RuntimeRenderOptions;
}> = ({ node, options }) => (
  <GridStackedLinesCell
    lines={readStackedLines(node)}
    textAlign={readTextAlign(node)}
    className={resolveRuntimeNodeClassName(node)}
    style={options.style}
  />
);

export const DesignerRuntimeGridNewlineStackedLinesCell: React.FC<{
  node: DesignerNode;
  options: RuntimeRenderOptions;
}> = ({ node, options }) => {
  const value = readString(node.props.value, 'Line one\nLine two');
  return (
    <GridNewlineStackedLinesCell
      value={value}
      textAlign={readTextAlign(node)}
      className={resolveRuntimeNodeClassName(node)}
    />
  );
};

const parseDesignerBreadcrumbLine = (raw: string): InlineBreadcrumbSegment[] => (
  raw.split('|').map((part) => part.trim()).filter(Boolean).map((text) => ({ text }))
);

export const DesignerRuntimeInlineBreadcrumbLinks: React.FC<{
  node: DesignerNode;
  options: RuntimeRenderOptions;
}> = ({ node, options }) => {
  const line1 = parseDesignerBreadcrumbLine(readString(node.props.line1, 'Province | District'));
  const line2 = parseDesignerBreadcrumbLine(readString(node.props.line2, 'Circle | School'));
  const clickableCount = Math.max(0, Math.floor(readNumber(node.props.clickableSegmentCount, 2)));
  let segmentIndex = 0;
  const applyClicks = (segments: InlineBreadcrumbSegment[]) => segments.map((segment) => {
    const onClick = segmentIndex < clickableCount ? () => {} : undefined;
    segmentIndex += 1;
    return { ...segment, onClick };
  });
  const lines = [
    applyClicks(line1),
    applyClicks(line2),
  ].filter((line) => line.length > 0);

  return (
    <InlineBreadcrumbLinks
      lines={lines}
      lineClassNames={['text-slate-500', 'font-semibold text-slate-800']}
      className={resolveRuntimeNodeClassName(node)}
      catalogPreviewState={options.mode === 'design' ? 'applied' : undefined}
    />
  );
};

export const DesignerRuntimeGridCountBadgeButton: React.FC<{
  node: DesignerNode;
  options: RuntimeRenderOptions;
}> = ({ node, options }) => {
  const count = readNumber(node.props.count, 3);
  const label = readString(node.props.ariaLabel, 'Participant count');
  return (
    <div className={resolveRuntimeNodeClassName(node)} style={options.style}>
      <GridCountBadgeButton
        count={Number.isFinite(count) ? count : 0}
        ariaLabel={label}
        chrome={readCountChrome(node)}
        onActivate={() => {}}
      />
    </div>
  );
};

export const DesignerRuntimeToolbarFieldFiltersModeToggle: React.FC<{
  node: DesignerNode;
  options: RuntimeRenderOptions;
}> = ({ node, options }) => {
  const [catalogActive, setCatalogActive] = React.useState(false);
  const presentation = readString(node.props.presentation) === 'labeled' ? 'labeled' : 'icon';
  const separatorBefore = node.props.separatorBefore === true;
  const storageKey = readString(node.props.fieldFiltersStorageKey).trim();
  const bindVerticalLegacy = readBoolean(node.props.bindVerticalLegacyFieldFilterBar);
  const wireVerticalStorage = bindVerticalLegacy && storageKey.length > 0 && options.mode !== 'design';
  const {
    legacyFieldFiltersVisible,
    toggleLegacyFieldFilters,
  } = useVerticalLegacyFieldFilterBarMode(storageKey || 'designer-catalog-toggle');
  const active = wireVerticalStorage ? legacyFieldFiltersVisible : catalogActive;
  const onToggle = wireVerticalStorage
    ? toggleLegacyFieldFilters
    : () => setCatalogActive((value) => !value);
  return (
    <ToolbarFieldFiltersModeToggle
      active={active}
      onToggle={onToggle}
      presentation={presentation}
      separatorBefore={separatorBefore}
      className={mergeClassNames(
        resolveRuntimeNodeClassName(node),
        options.mode === 'design' ? CATALOG_INTERACTION_MARKER_APP_BUTTON : undefined,
      )}
      catalogPreviewState={options.mode === 'design' ? 'applied' : undefined}
    />
  );
};

export const renderCatalogGridPrimitivePaletteNode = (
  paletteItemId: string,
  node: DesignerNode,
  options: RuntimeRenderOptions,
): React.ReactNode | null => {
  switch (paletteItemId) {
    case 'content.grid-stacked-lines-cell':
      return <DesignerRuntimeGridStackedLinesCell node={node} options={options} />;
    case 'content.grid-newline-stacked-lines-cell':
      return <DesignerRuntimeGridNewlineStackedLinesCell node={node} options={options} />;
    case 'content.grid-count-badge-button':
      return <DesignerRuntimeGridCountBadgeButton node={node} options={options} />;
    case 'content.toolbar-field-filters-mode-toggle':
      return <DesignerRuntimeToolbarFieldFiltersModeToggle node={node} options={options} />;
    case 'content.field-rows-filter-stack':
      return (
        <FieldRowsFilterStack
          rows={[
            { key: 'sample-a', content: <span className="text-xs text-slate-600">Filter row A</span> },
            { key: 'sample-b', content: <span className="text-xs text-slate-600">Filter row B</span> },
          ]}
          className={resolveRuntimeNodeClassName(node)}
        />
      );
    case 'content.collapsible-field-filter-panel':
      return (
        <CollapsibleFieldFilterPanel
          fieldFilterRow={(
            <FieldRowsFilterStack
              rows={[
                { key: 'sample', content: <span className="text-xs text-slate-600">Filter fields</span> },
              ]}
            />
          )}
          className={resolveRuntimeNodeClassName(node)}
        />
      );
    case 'content.filter-panel-section':
      return (
        <FilterPanelSection
          sectionKey={readString(node.props.sectionKey, 'identity')}
          className={resolveRuntimeNodeClassName(node)}
        >
          <span className="text-xs text-slate-600">Filter fields</span>
        </FilterPanelSection>
      );
    case 'content.avatar-with-caption':
      return (
        <AvatarWithCaption
          caption={readString(node.props.caption, '123456')}
          captionTone={readString(node.props.captionTone) === 'danger' ? 'danger' : 'info'}
          captionMaxWidthClass={readString(node.props.captionMaxWidthClass, 'max-w-[3.75rem]')}
          avatarSizePx={readNumber(node.props.avatarSizePx, 43)}
          genderFallback="unknown"
        />
      );
    case 'content.grid-thread-affordance': {
      const count = readNumber(node.props.messageCount, 2);
      return (
        <GridThreadAffordance
          messageCount={Number.isFinite(count) ? count : 0}
          previewText={readString(node.props.previewText, 'Latest thread preview line')}
          previewMuted={readBoolean(node.props.previewMuted)}
          composeHint={readString(node.props.composeHint, 'Start thread')}
          openThreadLabel={readString(node.props.openThreadLabel, 'Open thread')}
          openThreadAriaLabel={readString(node.props.openThreadAriaLabel, 'Open message thread')}
          onOpenThread={() => {}}
          className={resolveRuntimeNodeClassName(node)}
          catalogPreviewState={options.mode === 'design' ? 'applied' : undefined}
        />
      );
    }
    case 'content.inline-breadcrumb-links':
      return <DesignerRuntimeInlineBreadcrumbLinks node={node} options={options} />;
    case 'content.grid-dual-column-header':
      return (
        <GridDualColumnHeader
          primaryLabel={readString(node.props.primaryLabel, 'Requester')}
          secondaryLabel={readString(node.props.secondaryLabel, 'Request')}
          className={resolveRuntimeNodeClassName(node)}
        />
      );
    case 'content.grid-two-pane-cell':
      return (
        <GridTwoPaneCell
          gridTemplateColumns={readString(node.props.gridTemplateColumns, 'minmax(0,1fr) minmax(0,1.2fr)')}
          startPane={(
            <span className="text-xs text-slate-600">
              {readString(node.props.startPaneLabel, 'Requester')}
            </span>
          )}
          endPane={(
            <span className="text-xs font-medium text-slate-800">
              {readString(node.props.endPaneLabel, 'Request body')}
            </span>
          )}
          className={resolveRuntimeNodeClassName(node)}
        />
      );
    case 'content.status-chip-with-nested-date': {
      const toneRaw = readString(node.props.tone, 'emerald');
      const tone: StatusChipTone = (
        toneRaw === 'amber'
        || toneRaw === 'emerald'
        || toneRaw === 'rose'
        || toneRaw === 'slate'
        || toneRaw === 'sky'
        || toneRaw === 'violet'
      ) ? toneRaw : 'slate';
      const nestedDateText = readString(node.props.nestedDateText).trim();
      return (
        <StatusChipWithNestedDate
          statusLabel={readString(node.props.statusLabel, 'Approved')}
          tone={tone}
          nestedContent={nestedDateText.length > 0 ? (
            <span className="font-mono">{nestedDateText}</span>
          ) : undefined}
          className={resolveRuntimeNodeClassName(node)}
        />
      );
    }
    default:
      return null;
  }
};

export const isCatalogGridPrimitivePaletteItemId = (paletteItemId: string): boolean =>
  paletteItemId === 'content.grid-stacked-lines-cell'
  || paletteItemId === 'content.grid-newline-stacked-lines-cell'
  || paletteItemId === 'content.grid-count-badge-button'
  || paletteItemId === 'content.toolbar-field-filters-mode-toggle'
  || paletteItemId === 'content.field-rows-filter-stack'
  || paletteItemId === 'content.filter-panel-section'
  || paletteItemId === 'content.collapsible-field-filter-panel'
  || paletteItemId === 'content.avatar-with-caption'
  || paletteItemId === 'content.grid-thread-affordance'
  || paletteItemId === 'content.status-chip-with-nested-date'
  || paletteItemId === 'content.inline-breadcrumb-links'
  || paletteItemId === 'content.grid-dual-column-header'
  || paletteItemId === 'content.grid-two-pane-cell';