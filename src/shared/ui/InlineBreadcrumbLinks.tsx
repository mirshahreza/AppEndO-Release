import React from 'react';

import { cn } from '../../lib/utils';
import { catalogTextLinkSkyAppliedStateClass } from './catalog/catalogInteractionApplied';
import type { CatalogInteractionPreviewProps } from './catalog/catalogInteractionState';
import { CATALOG_INTERACTION_MARKER_TEXT_LINK } from './catalog/catalogInteractionState';

const DEFAULT_SEGMENT_SEPARATOR = ' | ';

const segmentLinkClassName = cn(
  'font-inherit cursor-pointer border-0 bg-transparent p-0 text-sky-600 no-underline underline-offset-2',
  'hover:underline hover:text-sky-700 active:text-sky-800 active:underline',
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-500',
  CATALOG_INTERACTION_MARKER_TEXT_LINK,
);

export type InlineBreadcrumbSegment = {
  text: string;
  onClick?: () => void;
};

export type InlineBreadcrumbLinksProps = CatalogInteractionPreviewProps & {
  /** Each inner array renders as one line (multiline breadcrumb layouts). */
  lines: InlineBreadcrumbSegment[][];
  separator?: string;
  /** Per-line class names; falls back to the last entry when shorter than `lines`. */
  lineClassNames?: readonly string[];
  className?: string;
  /** Single-line layout: truncate with nowrap (e.g. dossier header). */
  inlineTruncate?: boolean;
  inlineClassName?: string;
};

export const InlineBreadcrumbSegmentRow: React.FC<
  CatalogInteractionPreviewProps & {
    segments: InlineBreadcrumbSegment[];
    separator: string;
    className?: string;
  }
> = ({ segments, separator, className, catalogPreviewState }) => {
  if (segments.length === 0) {
    return null;
  }

  return (
    <span className={cn('min-w-0', className)}>
      {segments.map((segment, index) => {
        const key = `${index}-${segment.text}`;
        const separatorNode = index > 0 ? (
          <span key={`${key}-sep`} className="text-inherit">
            {separator}
          </span>
        ) : null;

        if (!segment.onClick) {
          return (
            <React.Fragment key={key}>
              {separatorNode}
              <span>{segment.text}</span>
            </React.Fragment>
          );
        }

        return (
          <React.Fragment key={key}>
            {separatorNode}
            <button
              type="button"
              className={cn(segmentLinkClassName, catalogTextLinkSkyAppliedStateClass(catalogPreviewState))}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                segment.onClick?.();
              }}
            >
              {segment.text}
            </button>
          </React.Fragment>
        );
      })}
    </span>
  );
};

/**
 * Multi-line inline breadcrumb path with optional sky link buttons per segment.
 */
export const InlineBreadcrumbLinks: React.FC<InlineBreadcrumbLinksProps> = ({
  lines,
  separator = DEFAULT_SEGMENT_SEPARATOR,
  lineClassNames,
  className,
  inlineTruncate = false,
  inlineClassName,
  catalogPreviewState,
}) => {
  const nonEmptyLines = lines.filter((line) => line.some((segment) => segment.text.trim().length > 0));
  if (nonEmptyLines.length === 0) {
    return null;
  }

  if (nonEmptyLines.length === 1 && inlineTruncate) {
    const flatTitle = nonEmptyLines[0].map((segment) => segment.text).join(separator);
    return (
      <span
        className={cn(
          'block min-w-0 truncate whitespace-nowrap text-sm font-bold text-slate-900',
          inlineClassName,
          className,
        )}
        title={flatTitle}
      >
        <InlineBreadcrumbSegmentRow
          segments={nonEmptyLines[0]}
          separator={separator}
          catalogPreviewState={catalogPreviewState}
        />
      </span>
    );
  }

  return (
    <div className={cn('flex min-w-0 w-full flex-col leading-snug text-start', className)}>
      {nonEmptyLines.map((line, lineIndex) => {
        const lineClass = lineClassNames?.[lineIndex]
          ?? lineClassNames?.[lineClassNames.length - 1]
          ?? 'text-xs text-slate-700';
        return (
          <InlineBreadcrumbSegmentRow
            key={`line-${lineIndex}`}
            segments={line}
            separator={separator}
            catalogPreviewState={catalogPreviewState}
            className={cn(
              'block min-w-0 w-full text-start',
              lineClass,
              lineIndex > 0 ? 'mt-0.5' : null,
            )}
          />
        );
      })}
    </div>
  );
};