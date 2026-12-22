import React, { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Minus, Plus } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { AppButton } from './AppButton';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from './neutralTones';
import { APP_TABLE_GRID_ROW_CLASS } from './surfaceClasses';
import { TYPE_EYEBROW_CLASS } from './typographyRoles';

export type SideBySideTransferColumn = {
  key: string;
  label: string;
  className?: string;
};

export type SideBySideTransferItem = {
  id: string;
  cells: React.ReactNode[];
  /** The row has to stay in its panel, so it gets no move button. */
  locked?: boolean;
};

export type SideBySideTransferListProps = {
  listId: string;
  leftTitle: string;
  rightTitle: string;
  leftHint?: string;
  rightHint?: string;
  columns: SideBySideTransferColumn[];
  leftItems: SideBySideTransferItem[];
  rightItems: SideBySideTransferItem[];
  onMoveToRight: (id: string) => void;
  onMoveToLeft: (id: string) => void;
  leftEmptyMessage?: string;
  rightEmptyMessage?: string;
  className?: string;
  /** Shorter panels for height-constrained wizard steps. */
  compact?: boolean;
};

type TransferPanel = 'left' | 'right';

/** The visible text of a cell, to name the row in its button label. */
const readNodeText = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(readNodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return readNodeText(node.props.children);
  return '';
};

/** Keeps a press on the button from starting a row drag. */
const stopPropagation = (event: React.SyntheticEvent) => event.stopPropagation();

type TransferRowProps = {
  item: SideBySideTransferItem;
  columns: SideBySideTransferColumn[];
  panel: TransferPanel;
  onMoveOut: () => void;
};

function TransferRow({
  item,
  columns,
  panel,
  onMoveOut,
}: TransferRowProps) {
  const t = useOptionalCultureT();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: item.id,
    data: { panel, item },
  });

  const name = item.cells.map((cell) => readNodeText(cell).trim()).filter(Boolean).join(' ') || item.id;
  const moveLabel = interpolateOperationsTemplate(
    t(panel === 'left' ? 'sharedUi.transfer.add' : 'sharedUi.transfer.remove'),
    { name },
  );
  const MoveIcon = panel === 'left' ? Plus : Minus;

  const style = {
    transform: CSS.Transform.toString(transform),
  };

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={cn(
        'group cursor-pointer select-none',
        APP_TABLE_GRID_ROW_CLASS,
        isDragging && 'opacity-40',
      )}
      onDoubleClick={onMoveOut}
      {...attributes}
      // The row holds a button, so it stays a plain table row for screen readers.
      role={undefined}
      aria-roledescription={undefined}
      {...listeners}
    >
      {item.cells.map((cell, index) => (
        <td key={`${item.id}-${index}`} className={cn('px-2 py-1.5', TEXT_DEFAULT_CLASS)}>
          {cell}
        </td>
      ))}
      {columns.length > item.cells.length
        ? Array.from({ length: columns.length - item.cells.length }).map((_, index) => (
          <td key={`${item.id}-pad-${index}`} className="px-2 py-1.5" />
        ))
        : null}
      <td className={cn('sticky end-0 w-px py-0.5 pe-1.5 ps-1 text-end', SURFACE_BG_CLASS)}>
        {item.locked ? null : (
          <AppButton
            type="button"
            intent="cancel"
            size="icon-sm"
            className="h-6 min-h-6 w-6"
            title={moveLabel}
            aria-label={moveLabel}
            onPointerDown={stopPropagation}
            onKeyDown={stopPropagation}
            onDoubleClick={stopPropagation}
            onClick={onMoveOut}
          >
            <MoveIcon className="h-3.5 w-3.5" aria-hidden />
          </AppButton>
        )}
      </td>
    </tr>
  );
}

type TransferPanelProps = {
  panel: TransferPanel;
  droppableId: string;
  title: string;
  hint?: string;
  count: number;
  columns: SideBySideTransferColumn[];
  items: SideBySideTransferItem[];
  emptyMessage: string;
  onMoveOut: (id: string) => void;
  compact?: boolean;
};

function TransferPanel({
  panel,
  droppableId,
  title,
  hint,
  count,
  columns,
  items,
  emptyMessage,
  onMoveOut,
  compact = false,
}: TransferPanelProps) {
  const t = useOptionalCultureT();
  const { setNodeRef, isOver } = useDroppable({ id: droppableId });

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={cn('rounded-t-md border border-b-0 px-3 py-2 bg-slate-50', BORDER_DEFAULT_CLASS, TEXT_DEFAULT_CLASS)}>
        <div className="flex items-center justify-between gap-2">
          <span className={TYPE_EYEBROW_CLASS}>{title}</span>
          <span className="text-xs tabular-nums">{count}</span>
        </div>
        {hint ? (
          <p className="mt-[2px] text-xs font-normal ps-[4px]">
            {hint}
          </p>
        ) : null}
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex-1 overflow-auto rounded-b-md border transition-colors',
          BORDER_DEFAULT_CLASS,
          SURFACE_BG_CLASS,
          compact ? 'min-h-0' : 'min-h-[10rem]',
          isOver && 'border-slate-400 bg-slate-50/80 ring-1 ring-slate-300/60',
        )}
      >
        {items.length === 0 ? (
          <div className={cn(
            'flex h-full items-center justify-center px-4 py-4 text-center text-xs',
            TEXT_MUTED_CLASS,
            compact ? 'min-h-[5rem]' : 'min-h-[10rem]',
          )}>
            {emptyMessage}
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className={cn('sticky top-0 border-b bg-slate-50', BORDER_DEFAULT_CLASS)}>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={column.className ?? `px-2 py-2 text-start ${TYPE_EYEBROW_CLASS} ${TEXT_MUTED_CLASS}`}
                  >
                    {column.label}
                  </th>
                ))}
                <th className="w-px">
                  <span className="sr-only">{t('sharedUi.transfer.action')}</span>
                </th>
              </tr>
            </thead>
            <tbody className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
              {items.map((item) => (
                <TransferRow
                  key={item.id}
                  item={item}
                  columns={columns}
                  panel={panel}
                  onMoveOut={() => onMoveOut(item.id)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function SideBySideTransferList({
  listId,
  leftTitle,
  rightTitle,
  leftHint,
  rightHint,
  columns,
  leftItems,
  rightItems,
  onMoveToRight,
  onMoveToLeft,
  leftEmptyMessage,
  rightEmptyMessage,
  className,
  compact = false,
}: SideBySideTransferListProps) {
  const t = useOptionalCultureT();
  const [activeItem, setActiveItem] = useState<SideBySideTransferItem | null>(null);

  const leftDroppableId = `${listId}-left`;
  const rightDroppableId = `${listId}-right`;

  const itemLookup = useMemo(() => {
    const map = new Map<string, SideBySideTransferItem>();
    leftItems.forEach((item) => map.set(item.id, item));
    rightItems.forEach((item) => map.set(item.id, item));
    return map;
  }, [leftItems, rightItems]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const handleDragStart = (event: DragStartEvent) => {
    const item = itemLookup.get(String(event.active.id));
    setActiveItem(item ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveItem(null);
    const { active, over } = event;
    if (!over) return;

    const fromPanel = active.data.current?.panel as TransferPanel | undefined;
    const overId = String(over.id);
    let toPanel: TransferPanel | null = overId === leftDroppableId
      ? 'left'
      : overId === rightDroppableId
        ? 'right'
        : (over.data.current?.panel as TransferPanel | undefined) ?? null;

    if (!fromPanel || !toPanel || fromPanel === toPanel) return;

    const itemId = String(active.id);
    if (toPanel === 'right') {
      onMoveToRight(itemId);
    } else {
      onMoveToLeft(itemId);
    }
  };

  const handleDragCancel = () => {
    setActiveItem(null);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className={cn('grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2', className)}>
        <TransferPanel
          panel="left"
          droppableId={leftDroppableId}
          title={leftTitle}
          hint={leftHint}
          count={leftItems.length}
          columns={columns}
          items={leftItems}
          emptyMessage={leftEmptyMessage ?? t('sharedUi.transfer.empty')}
          onMoveOut={onMoveToRight}
          compact={compact}
        />
        <TransferPanel
          panel="right"
          droppableId={rightDroppableId}
          title={rightTitle}
          hint={rightHint}
          count={rightItems.length}
          columns={columns}
          items={rightItems}
          emptyMessage={rightEmptyMessage ?? t('sharedUi.transfer.empty')}
          onMoveOut={onMoveToLeft}
          compact={compact}
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {activeItem ? (
          <div className={cn('cursor-pointer rounded-md border px-3 py-2 text-xs shadow-md', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
            <span className={cn('truncate', TEXT_DEFAULT_CLASS)}>{activeItem.cells[0] ?? activeItem.id}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
