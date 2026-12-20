import React, { useState } from 'react';
import { BookOpen, Pencil } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  FormSection,
  MarkdownEditDialog,
  MarkdownPreview,
} from '../../../shared/ui';
import type { EdgeModelModelerModel } from '../hooks/useEdgeModelModeler';
import {
  MODELER_CAPTION_CLASS,
  MODELER_EMPTY_STATE_CLASS,
  MODELER_NEUTRAL_ICON_CLASS,
} from '../../../shared/data-studio/modelerChipStyles';
import { isModelStoryEmpty } from '../../../shared/lib/edgeModelStory';

type EdgeModelModelerStorySectionProps = {
  modeler: EdgeModelModelerModel;
};

export const EdgeModelModelerStorySection: React.FC<EdgeModelModelerStorySectionProps> = ({
  modeler,
}) => {
  const t = useCultureT();
  const draft = modeler.draft!;
  const [storyEditOpen, setStoryEditOpen] = useState(false);
  const storyMarkdown = draft.studio.story.trim();
  const storyEmpty = isModelStoryEmpty(storyMarkdown);

  return (
    <>
      <FormSection
        title={t('dataStudio.modeler.story.title')}
        ink="complement"
        divided
        hint={t('dataStudio.modeler.story.hint')}
        headerExtra={(
          <AppButton
            intent="secondary"
            size="icon-sm"
            aria-label={t('dataStudio.modeler.story.edit')}
            title={t('dataStudio.modeler.story.edit')}
            onClick={() => setStoryEditOpen(true)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </AppButton>
        )}
      >
        {storyEmpty ? (
          <button
            type="button"
            className={MODELER_EMPTY_STATE_CLASS}
            onClick={() => setStoryEditOpen(true)}
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
              <BookOpen className={cn('h-3.5 w-3.5', MODELER_NEUTRAL_ICON_CLASS)} aria-hidden="true" />
              {t('dataStudio.modeler.story.emptyTitle')}
            </span>
            <span className={cn('ps-[4px]', MODELER_CAPTION_CLASS)}>
              {t('dataStudio.modeler.story.emptyHint')}
            </span>
          </button>
        ) : (
          // Story text is authored content: it takes its own direction, not the page's.
          <MarkdownPreview content={storyMarkdown} dir="auto" />
        )}
      </FormSection>

      <MarkdownEditDialog
        open={storyEditOpen}
        title={t('dataStudio.modeler.story.edit')}
        initialValue={draft.studio.story}
        onClose={() => setStoryEditOpen(false)}
        onSave={modeler.updateStudioStory}
        placeholder={t('dataStudio.modeler.story.placeholder')}
      />
    </>
  );
};
