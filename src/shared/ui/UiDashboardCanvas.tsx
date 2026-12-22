import * as React from 'react';
import {
  GridLayout,
  horizontalCompactor,
  noCompactor,
  useContainerWidth,
  verticalCompactor,
} from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import { cn } from '../../lib/utils';
import { useOptionalCulture } from '../../core/culture/CultureContext';

const STACKED_MAX_WIDTH = 640;
/** Number cards are this short and have no controls in their header. */
const CONTROLLESS_MAX_ROWS = 4;

export type UiDashboardCanvasItem = {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  static?: boolean;
};

export type UiDashboardCanvasProps = {
  className?: string;
  cols?: number;
  rowHeight?: number;
  margin?: [number, number];
  layout: UiDashboardCanvasItem[];
  isDraggable?: boolean;
  isResizable?: boolean;
  compactType?: 'vertical' | 'horizontal' | null;
  onLayoutChange?: (layout: UiDashboardCanvasItem[]) => void;
  /** Only after the user finished dragging or resizing; `onLayoutChange` also reports the first layout. */
  onUserLayoutChange?: (layout: UiDashboardCanvasItem[]) => void;
  children: React.ReactNode;
};

const compactors = {
  vertical: verticalCompactor,
  horizontal: horizontalCompactor,
} as const;

const asCanvasItems = (value: unknown): UiDashboardCanvasItem[] => (
  Array.isArray(value) ? value as UiDashboardCanvasItem[] : []
);

export const UiDashboardCanvas: React.FC<UiDashboardCanvasProps> = ({
  className,
  cols = 12,
  rowHeight = 48,
  margin = [12, 12],
  layout,
  isDraggable = true,
  isResizable = true,
  compactType = 'vertical',
  onLayoutChange,
  onUserLayoutChange,
  children,
}) => {
  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 1280 });
  const isRtl = useOptionalCulture()?.direction === 'rtl';
  /** Below this width a 12-column grid leaves no room for a widget: show one widget per row. */
  const stacked = width < STACKED_MAX_WIDTH;
  const mirror = (items: UiDashboardCanvasItem[]): UiDashboardCanvasItem[] => (
    isRtl ? items.map((item) => ({ ...item, x: Math.max(0, cols - item.x - item.w) })) : items
  );
  const shownLayout = stacked
    ? [...layout].sort((a, b) => a.y - b.y || a.x - b.x).reduce<UiDashboardCanvasItem[]>((rows, item) => {
      const last = rows[rows.length - 1];
      // A card with controls puts them under its title at this width, which takes one more row.
      const h = item.h > CONTROLLESS_MAX_ROWS ? item.h + 1 : item.h;
      rows.push({ ...item, x: 0, w: cols, h, y: last ? last.y + last.h : 0 });
      return rows;
    }, [])
    : mirror(layout);
  // `Children.map` would rewrite the keys the grid matches its layout with, so collect the clones instead.
  const gridChildren: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    if (React.isValidElement<{ dir?: string }>(child)) {
      gridChildren.push(React.cloneElement(child, { dir: isRtl ? 'rtl' : 'ltr' }));
    }
  });
  const reportUserLayout = (next: unknown) => {
    if (!stacked) onUserLayoutChange?.(mirror(asCanvasItems(next)));
  };
  const compactor = compactType === null
    ? noCompactor
    : compactors[compactType];

  return (
    <div
      ref={containerRef}
      dir="ltr"
      className={cn('min-h-[12rem] w-full', className)}
      data-base-component="dashboard-canvas"
    >
      {mounted ? (
        <GridLayout
          className="layout"
          width={width}
          layout={shownLayout}
          gridConfig={{ cols, rowHeight, margin }}
          dragConfig={{ enabled: isDraggable && !stacked, handle: '.dashboard-canvas-drag-handle' }}
          resizeConfig={{ enabled: isResizable && !stacked }}
          compactor={compactor}
          onLayoutChange={(next) => {
            if (!stacked) onLayoutChange?.(mirror(asCanvasItems(next)));
          }}
          onDragStop={(next) => reportUserLayout(next)}
          onResizeStop={(next) => reportUserLayout(next)}
        >
          {gridChildren}
        </GridLayout>
      ) : null}
    </div>
  );
};
