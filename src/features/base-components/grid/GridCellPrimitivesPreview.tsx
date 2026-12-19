import React, { useState } from 'react';

import {
  AvatarWithCaption,
  FieldRowsFilterStack,
  GridCountBadge,
  GridCountBadgeButton,
  GridNewlineStackedLinesCell,
  GridStackedLinesCell,
  GridThreadAffordance,
  StatusChipWithNestedDate,
} from '../../../shared/ui';
import { FormSection } from '../../../shared/ui';
import { BASE_COMPONENTS_CONFIG_SECTION_TONE } from '../baseComponentsConfiguratorLayout';

export const GridCellPrimitivesPreview: React.FC = () => {
  const [countActivate, setCountActivate] = useState(0);

  return (
    <FormSection title="Grid cell primitives" tone={BASE_COMPONENTS_CONFIG_SECTION_TONE}>
      <div className="flex flex-col gap-4 text-start">
        <div className="max-w-xs rounded-md border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-slate-500">Stacked lines</p>
          <GridStackedLinesCell lines={['Primary line', 'Secondary meta']} />
        </div>
        <div className="max-w-xs rounded-md border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-slate-500">Newline value</p>
          <GridNewlineStackedLinesCell value={'Line one\nLine two'} />
        </div>
        <div className="max-w-[10rem] rounded-md border border-slate-200 bg-white p-3 text-center">
          <p className="mb-2 text-xs font-medium text-slate-500">Count badge</p>
          <GridCountBadge count={1284} chrome="badge" />
        </div>
        <div className="max-w-sm rounded-md border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-slate-500">Field rows filter stack</p>
          <FieldRowsFilterStack
            rows={[
              { key: 'membership', content: <span className="text-xs text-slate-600">Membership id</span> },
              { key: 'region', content: <span className="text-xs text-slate-600">Region</span> },
            ]}
          />
        </div>
        <div className="max-w-xs rounded-md border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-slate-500">Status + nested date</p>
          <StatusChipWithNestedDate
            statusLabel="Approved"
            tone="emerald"
            nestedContent={<span className="font-mono">1403/09/12</span>}
          />
        </div>
        <div className="max-w-xs rounded-md border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-medium text-slate-500">Thread affordance</p>
          <GridThreadAffordance
            messageCount={2}
            previewText="Latest note preview"
            composeHint="Start thread"
            openThreadLabel="Open thread"
            openThreadAriaLabel="Open message thread sample"
            onOpenThread={() => undefined}
          />
        </div>
        <div className="max-w-[6rem] rounded-md border border-slate-200 bg-white p-3 text-center">
          <p className="mb-2 text-xs font-medium text-slate-500">Avatar with caption</p>
          <AvatarWithCaption caption="123456" captionTone="info" genderFallback="unknown" />
        </div>
        <div className="max-w-[10rem] rounded-md border border-slate-200 bg-white p-3 text-center">
          <p className="mb-2 text-xs font-medium text-slate-500">Count button</p>
          <GridCountBadgeButton
            count={42}
            ariaLabel="Open participant list"
            onActivate={() => setCountActivate((value) => value + 1)}
          />
          <p className="mt-2 text-[11px] text-slate-500" data-testid="grid-cell-primitives-activate-count">
            Activations: {countActivate}
          </p>
        </div>
      </div>
    </FormSection>
  );
};