import React, { useEffect, useRef, useState } from 'react';
import { Pencil, SlidersHorizontal } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { PAGE_GUIDE_EN } from '../../../core/culture/translations/pageGuideEn';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { isCompactChromeTier } from '../../../shared/lib/viewportTokens';
import type { ProductIdeaRecord } from '../../../shared/api/contracts/idea-foundry/types';
import {
  AppButton,
  FormSection,
  MarkdownEditDialog,
  MarkdownPreview,
  PAGE_HEADER_ICON_SLOT_CLASS,
  PAGE_HEADER_ICON_TITLE_CLUSTER_CLASS,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  FORM_SECTION_DIVIDED_CLASS,
  UiInputCore,
  WorkspaceBackIcon,
  WorkspaceVerticalSplitHandle,
  WORKSPACE_SPLIT_PANEL_KEYS,
  useInspectorRailSplit,
} from '../../../shared/ui';
import { pageGuideLocalProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import {
  IDEA_MATURITY_LABEL_KEYS,
  resolveIdeaCardChrome,
  resolveIdeaIconRef,
} from '../ideaFoundryCatalog';
import { IdeaFoundryViewRail } from './IdeaFoundryViewRail';

export type IdeaMarkdownField = 'description' | 'frontOffice' | 'backOffice';

type IdeaFoundryViewProps = {
  idea: ProductIdeaRecord;
  onBack: () => void;
  onReconfigure: () => void;
  onSaveTitle: (value: string) => void;
  onSaveMarkdown: (field: IdeaMarkdownField, value: string) => void;
};

const EDITABLE_MARKDOWN_CLASS = cn(
  'w-full min-w-0 cursor-pointer rounded-md px-1 py-1 text-start',
  'transition-colors hover:bg-slate-50/80',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300',
);

const EMPTY_MARKDOWN_CLASS = cn(
  'flex w-full min-w-0 flex-col items-start gap-1 rounded-md',
  'border border-dashed px-2.5 py-3 text-start',
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  'transition-colors hover:border-slate-300 hover:bg-slate-50/80',
);

/** Translation keys for each Markdown field: dialog title, placeholder, empty label. */
const MARKDOWN_FIELDS: Record<IdeaMarkdownField, {
  dialogTitle: string;
  placeholder: string;
  emptyLabel: string;
}> = {
  description: {
    dialogTitle: 'ideaFoundry.view.editSpark',
    placeholder: 'ideaFoundry.view.sparkPlaceholder',
    emptyLabel: 'ideaFoundry.view.sparkEmpty',
  },
  frontOffice: {
    dialogTitle: 'ideaFoundry.view.editFrontOffice',
    placeholder: 'ideaFoundry.view.frontOfficePlaceholder',
    emptyLabel: 'ideaFoundry.view.frontOfficeEmpty',
  },
  backOffice: {
    dialogTitle: 'ideaFoundry.view.editBackOffice',
    placeholder: 'ideaFoundry.view.backOfficePlaceholder',
    emptyLabel: 'ideaFoundry.view.backOfficeEmpty',
  },
};

const IdeaHeaderTitle: React.FC<{
  title: string;
  canEdit: boolean;
  onSave: (value: string) => void;
}> = ({ title, canEdit, onSave }) => {
  const t = useOptionalCultureT();
  const [draft, setDraft] = useState<string | null>(null);
  const editingRef = useRef(false);

  useEffect(() => {
    editingRef.current = false;
    setDraft(null);
  }, [title]);

  const startEdit = () => {
    editingRef.current = true;
    setDraft(title);
  };

  const finish = (raw: string, save: boolean) => {
    if (!editingRef.current) return;
    editingRef.current = false;
    setDraft(null);
    if (!save) return;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === title) return;
    onSave(trimmed);
  };

  if (draft !== null) {
    return (
      <UiInputCore
        size="sm"
        value={draft}
        ariaLabel={t('ideaFoundry.view.titleAria')}
        autoDir
        autoFocus
        maxLength={255}
        className="min-w-0 max-w-full flex-1"
        placeholder={t('ideaFoundry.view.titlePlaceholder')}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => {
          const node = event.target as HTMLInputElement;
          if (typeof node.select === 'function') node.select();
        }}
        onBlur={() => finish(draft, true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            finish(draft, true);
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            finish(draft, false);
          }
        }}
      />
    );
  }

  if (!canEdit) {
    return (
      <span
        dir="auto"
        data-testid="idea-foundry-view-title"
        className={cn(
          'min-w-0 max-w-full flex-1 truncate text-start text-lg font-bold tracking-tight leading-none',
          TEXT_STRONG_CLASS,
        )}
        title={title}
      >
        {title}
      </span>
    );
  }

  return (
    <button
      type="button"
      dir="auto"
      data-testid="idea-foundry-view-title"
      className={cn(
        'm-0 min-w-0 max-w-full flex-1 truncate rounded-sm bg-transparent text-start',
        'cursor-text text-lg font-bold tracking-tight leading-none',
        TEXT_STRONG_CLASS,
        'hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300',
      )}
      title={interpolateOperationsTemplate(t('ideaFoundry.view.titleEditHint'), { title })}
      aria-label={title}
      onDoubleClick={startEdit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'F2') {
          event.preventDefault();
          startEdit();
        }
      }}
    >
      {title}
    </button>
  );
};

const HOVER_EDIT_BUTTON_CLASS =
  'transition-opacity [@media(hover:hover)]:opacity-0 group-hover:!opacity-100 group-focus-within:!opacity-100';

const EditMarkdownButton: React.FC<{
  label: string;
  onClick: () => void;
}> = ({ label, onClick }) => (
  <span className={HOVER_EDIT_BUTTON_CLASS}>
    <AppButton
      intent="secondary"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Pencil className="h-3.5 w-3.5" />
    </AppButton>
  </span>
);

const ClickableMarkdown: React.FC<{
  field: IdeaMarkdownField;
  content: string;
  canEdit: boolean;
  onEdit: () => void;
  className?: string;
}> = ({ field, content, canEdit, onEdit, className }) => {
  const t = useOptionalCultureT();
  const copy = MARKDOWN_FIELDS[field];
  const open = (event: React.MouseEvent | React.KeyboardEvent) => {
    if ('target' in event && (event.target as HTMLElement).closest('a')) {
      return;
    }
    onEdit();
  };

  const preview = (
    <MarkdownPreview
      content={content}
      emptyFallback={(
        <span className={EMPTY_MARKDOWN_CLASS}>
          <span className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{t(copy.emptyLabel)}</span>
        </span>
      )}
    />
  );

  if (!canEdit) {
    return <div dir="auto" className={cn('w-full min-w-0 px-1 py-1 text-start', className)}>{preview}</div>;
  }

  return (
    <div
      role="button"
      tabIndex={0}
      dir="auto"
      aria-label={t(copy.dialogTitle)}
      className={cn(EDITABLE_MARKDOWN_CLASS, className)}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open(event);
        }
      }}
    >
      {preview}
    </div>
  );
};

export const IdeaFoundryView: React.FC<IdeaFoundryViewProps> = ({
  idea,
  onBack,
  onReconfigure,
  onSaveTitle,
  onSaveMarkdown,
}) => {
  const t = useOptionalCultureT();
  const chrome = resolveIdeaCardChrome(idea);
  const { canEdit } = idea;
  const [editingField, setEditingField] = useState<IdeaMarkdownField | null>(null);
  const editingCopy = editingField ? MARKDOWN_FIELDS[editingField] : null;
  const { containerRef, split } = useInspectorRailSplit(WORKSPACE_SPLIT_PANEL_KEYS.ideaFoundryInspector);
  const compact = isCompactChromeTier(useViewportTier());

  return (
    <div className={cn('flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden', SURFACE_BG_CLASS)} data-testid="idea-foundry-view">
      <div className={cn('flex shrink-0 items-center justify-between gap-3 border-b px-3 py-2.5 sm:px-5', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <WorkspaceBackIcon
            ariaLabel={t('ideaFoundry.view.backAria')}
            title={t('ideaFoundry.view.backTitle')}
            onClick={onBack}
          />
          <div className={PAGE_HEADER_ICON_TITLE_CLUSTER_CLASS}>
            <span className={PAGE_HEADER_ICON_SLOT_CLASS} aria-hidden>
              <NavigationIcon
                iconRef={resolveIdeaIconRef(idea.icon)}
                className={chrome.titleClass}
              />
            </span>
            <IdeaHeaderTitle
              title={idea.title}
              canEdit={canEdit}
              onSave={onSaveTitle}
            />
            <span className={cn('shrink-0', chrome.maturityChipClass)} aria-label={t('ideaFoundry.filter.stage')}>
              {IDEA_MATURITY_LABEL_KEYS[idea.maturity] ? t(IDEA_MATURITY_LABEL_KEYS[idea.maturity]) : idea.maturity}
            </span>
          </div>
        </div>
        <div className={cn(PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS, 'w-auto')}>
          {canEdit && (
            <AppButton
              intent="secondary"
              size="sm"
              onClick={onReconfigure}
              {...pageGuideLocalProps(
                t('ideaFoundry.view.reconfigure'),
                PAGE_GUIDE_EN['pageGuide.page.ideaFoundry.reconfigure.hint'],
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              <span className="max-sm:sr-only">{t('ideaFoundry.view.reconfigure')}</span>
            </AppButton>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className={cn('flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row', SURFACE_BG_CLASS, split.isResizing && 'select-none')}
      >
        <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden', SURFACE_BG_CLASS)}>
          <div className="min-h-0 flex-1 overflow-auto px-5 py-4" data-testid="idea-foundry-view-body">
            <FormSection
              title={t('ideaFoundry.view.spark')}
              hint={t('ideaFoundry.view.sparkHint')}
              className="group"
              headerExtra={canEdit && (
                <EditMarkdownButton label={t('ideaFoundry.view.editSpark')} onClick={() => setEditingField('description')} />
              )}
            >
              <ClickableMarkdown
                field="description"
                content={idea.description}
                canEdit={canEdit}
                onEdit={() => setEditingField('description')}
              />
            </FormSection>
            <div className={cn('grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2', FORM_SECTION_DIVIDED_CLASS)}>
              <div className="group min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className={cn('ps-[4px] text-xs font-semibold uppercase tracking-wider', TEXT_SECONDARY_CLASS)}>
                    {t('ideaFoundry.view.frontOffice')}
                  </p>
                  {canEdit && (
                    <EditMarkdownButton
                      label={t('ideaFoundry.view.editFrontOffice')}
                      onClick={() => setEditingField('frontOffice')}
                    />
                  )}
                </div>
                <ClickableMarkdown
                  field="frontOffice"
                  content={idea.frontOffice}
                  canEdit={canEdit}
                  onEdit={() => setEditingField('frontOffice')}
                  className="mt-1"
                />
              </div>
              <div className="group min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className={cn('ps-[4px] text-xs font-semibold uppercase tracking-wider', TEXT_SECONDARY_CLASS)}>
                    {t('ideaFoundry.view.backOffice')}
                  </p>
                  {canEdit && (
                    <EditMarkdownButton
                      label={t('ideaFoundry.view.editBackOffice')}
                      onClick={() => setEditingField('backOffice')}
                    />
                  )}
                </div>
                <ClickableMarkdown
                  field="backOffice"
                  content={idea.backOffice}
                  canEdit={canEdit}
                  onEdit={() => setEditingField('backOffice')}
                  className="mt-1"
                />
              </div>
            </div>
          </div>
        </div>

        <WorkspaceVerticalSplitHandle {...split.splitHandleProps} appearance="ghost" displayClassName="hidden lg:block" />
        <IdeaFoundryViewRail idea={idea} widthPx={compact ? undefined : split.size} compact={compact} />
      </div>

      <MarkdownEditDialog
        open={canEdit && Boolean(editingField)}
        title={t(editingCopy?.dialogTitle ?? 'ideaFoundry.view.editMarkdown')}
        initialValue={editingField ? idea[editingField] : ''}
        placeholder={editingCopy ? t(editingCopy.placeholder) : undefined}
        onClose={() => setEditingField(null)}
        onSave={(value) => {
          if (!editingField) return;
          onSaveMarkdown(editingField, value);
        }}
      />
    </div>
  );
};
