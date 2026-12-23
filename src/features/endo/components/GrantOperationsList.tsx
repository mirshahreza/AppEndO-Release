import React from 'react';
import { Eye, PencilLine } from 'lucide-react';
import { useCultureT, useOptionalCulture } from '../../../core/culture/CultureContext';
import { DELEGATED_GRANT_MAX_UNASKED_WRITES, type GrantOperationView } from '../../../shared/api/contracts/ai/delegatedGrant';
import { humanizeFieldName, pickOperationTitle } from './EndoApprovalCard';

/**
 * #243 — what a permission covers, all of it: each operation, whether it asks, and for one that
 * does not ask the exact values that are fixed and the texts the assistant writes itself.
 */
export const GrantOperationsList: React.FC<{ operations: readonly GrantOperationView[] }> = ({ operations }) => {
  const t = useCultureT();
  const cultureId = useOptionalCulture()?.cultureId ?? 'us';
  return (
    <ul className="flex flex-col gap-1" data-testid="grant-operations">
      {operations.map((operation) => {
        const Icon = operation.risk === 'read' ? Eye : PencilLine;
        const mode = operation.risk === 'read' ? 'read' : operation.preApproval ? 'preApproved' : 'ask';
        return (
          <li key={operation.operationId} className="flex items-start gap-1.5" data-testid="grant-operation">
            <Icon className={`mt-0.5 h-3 w-3 shrink-0 ${mode === 'read' ? 'text-sky-600' : 'text-amber-600'}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{pickOperationTitle(operation, cultureId, t) ?? operation.operationId}</p>
              <p className="text-xs">{t(`endo.grants.mode.${mode}`).replace('{max}', String(DELEGATED_GRANT_MAX_UNASKED_WRITES))}</p>
              {operation.preApproval ? (
                <ul className="text-xs">
                  {Object.entries(operation.preApproval.fixed).map(([name, value]) => (
                    <li key={name} className="break-words">
                      <bdi>{humanizeFieldName(name)}</bdi>{': '}<bdi className="font-semibold">{String(value)}</bdi>
                    </li>
                  ))}
                  {Object.entries(operation.preApproval.free).map(([name, max]) => (
                    <li key={name} className="break-words">
                      <bdi>{humanizeFieldName(name)}</bdi>{': '}{t('endo.grants.freeText').replace('{max}', String(max))}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
