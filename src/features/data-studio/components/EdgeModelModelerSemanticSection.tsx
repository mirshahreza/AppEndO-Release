import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  EDGE_MODEL_SEMANTIC_LANGUAGES,
  type EdgeModelDefinition,
} from '../../../shared/api/contracts/data-api';
import { AppButton, DirectionalText, FormSection } from '../../../shared/ui';
import { EdgeModelSemanticDialog } from './EdgeModelSemanticDialog';

/** #31 Phase 4 (decision 16) — side-panel summary of the model's meaning for the assistant. */

type EdgeModelModelerSemanticSectionProps = {
  model: EdgeModelDefinition;
  peerModels: readonly EdgeModelDefinition[];
};

export const EdgeModelModelerSemanticSection: React.FC<EdgeModelModelerSemanticSectionProps> = ({
  model,
  peerModels,
}) => {
  const t = useCultureT();
  const [open, setOpen] = useState(false);
  const semantic = model.semantic;
  const synonyms = EDGE_MODEL_SEMANTIC_LANGUAGES.flatMap((language) => semantic?.synonyms?.[language] ?? []);
  const describedColumns = Object.keys(semantic?.columns ?? {}).length;
  const personalColumns = Object.values(semantic?.columns ?? {}).filter((column) => column.personal).length;
  const relationships = semantic?.relationships?.length ?? 0;

  return (
    <>
      <FormSection
        title={t('dataStudio.semantic.title')}
        ink="accent"
        hint={t('dataStudio.semantic.hint')}
        headerExtra={(
          <AppButton
            intent="secondary"
            size="icon-sm"
            aria-label={t('dataStudio.semantic.edit')}
            title={t('dataStudio.semantic.edit')}
            onClick={() => setOpen(true)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </AppButton>
        )}
      >
        {semantic ? (
          <div className="flex flex-col gap-1.5 ps-[4px] text-xs text-slate-700">
            {semantic.description ? (
              <DirectionalText as="p" className="line-clamp-3 text-sm font-medium text-slate-800" text={semantic.description} />
            ) : null}
            {synonyms.length > 0 ? (
              <DirectionalText as="p" className="truncate text-slate-500" text={synonyms.join(' · ')} />
            ) : null}
            <p className="text-[11px] text-slate-500">
              {`${t('dataStudio.semantic.columnsSection')}: ${describedColumns}/${model.columns.length}`}
              {personalColumns > 0 ? ` · ${t('dataStudio.semantic.personalShort')}: ${personalColumns}` : ''}
              {` · ${t('dataStudio.semantic.relationshipsSection')}: ${relationships}`}
            </p>
          </div>
        ) : (
          <p className="ps-[4px] text-xs text-slate-400">{t('dataStudio.semantic.empty')}</p>
        )}
      </FormSection>

      <EdgeModelSemanticDialog
        open={open}
        onClose={() => setOpen(false)}
        model={model}
        peerModels={peerModels}
      />
    </>
  );
};
