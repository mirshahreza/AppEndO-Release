import React from 'react';
import { Plus } from 'lucide-react';
import type { RecordPolicyDocument } from '../../../shared/api/contracts/record-policy';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton } from '../../../shared/ui';
import { SURFACE_BG_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { RecordPolicyPredicateBuilder } from './RecordPolicyPredicateBuilder';

type RecordPolicyTreeEditorProps = {
  activePolicy: RecordPolicyDocument | null;
  fields: string[];
  dimensionKeys: string[];
  contextKeys: string[];
  onSavePolicy: (policy: RecordPolicyDocument) => Promise<void>;
  onRequestCreatePolicy: () => void;
};

const persistPolicy = (
  policy: RecordPolicyDocument,
  patch: Partial<RecordPolicyDocument>,
): RecordPolicyDocument => ({
  ...policy,
  ...patch,
  version: policy.version + 1,
});

/** White-canvas predicate editor for the active policy. */
export const RecordPolicyTreeEditor: React.FC<RecordPolicyTreeEditorProps> = ({
  activePolicy,
  fields,
  dimensionKeys,
  contextKeys,
  onSavePolicy,
  onRequestCreatePolicy,
}) => {
  const t = useOptionalCultureT();

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col', SURFACE_BG_CLASS)}>
      <div className="min-h-56 flex-1 overflow-auto">
        {activePolicy ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            <RecordPolicyPredicateBuilder
              key={activePolicy.id}
              predicate={activePolicy.predicate}
              fields={fields}
              dimensionKeys={dimensionKeys}
              contextKeys={contextKeys}
              onChange={(predicate) => {
                void onSavePolicy(persistPolicy(activePolicy, { predicate }));
              }}
            />
          </div>
        ) : (
          <div className="flex min-h-[16rem] flex-col items-center justify-center gap-3 p-6 text-center">
            <p className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)}>{t('recordPolicy.emptyTitle')}</p>
            <p className={cn('max-w-sm text-xs', TEXT_SECONDARY_CLASS)}>{t('recordPolicy.emptyHint')}</p>
            <AppButton intent="secondary" size="sm" onClick={onRequestCreatePolicy}>
              <Plus className="h-3.5 w-3.5" />
              {t('recordPolicy.add')}
            </AppButton>
          </div>
        )}
      </div>
    </div>
  );
};
