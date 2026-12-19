import React, { useMemo, useState } from 'react';
import { Activity, Database, Shield } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { FormField, FormSection, UiSelect } from '../../../shared/ui';
import {
  APP_TABLE_GRID_CARD_CLASS,
  RESPONSIVE_CARD_GRID_AUTO_FILL_INFORMATIONAL_CLASS,
  RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS,
  RESPONSIVE_CARD_GRID_AUTO_FIT_SIMPLE_CLASS,
  type ResponsiveCardGridColumnMode,
  type ResponsiveCardGridDensity,
  responsiveCardGridClass,
} from '../../../shared/ui/surfaceClasses';
import { BaseComponentsConfigAccordion } from '../components/BaseComponentsConfigAccordion';
import { BaseComponentsConfigToolbarControls, BaseComponentsResetButton } from '../components/BaseComponentsConfigDialog';
import { BaseComponentsHeaderActions } from '../components/BaseComponentsPageHeaderContext';
import { BaseComponentsPreviewFrame, BASE_COMPONENTS_WORKSPACE_INSET_CLASS } from '../components/BaseComponentsWorkspacePanel';
import {
  BASE_COMPONENTS_CONFIG_COLUMN_CLASS,
  BASE_COMPONENTS_CONFIG_FIELD_CLASS,
  BASE_COMPONENTS_CONFIG_FIELDS_STACK_CLASS,
  BASE_COMPONENTS_CONFIG_SECTION_TONE,
  BASE_COMPONENTS_CONFIG_SPLIT_SELECT_CLASS,
  BASE_COMPONENTS_PREVIEW_BODY_CLASS,
  BASE_COMPONENTS_SPLIT_WORKSPACE_CLASS,
} from '../baseComponentsConfiguratorLayout';

type ResponsiveCardGridHost = 'full' | 'narrow';

export type ResponsiveCardGridBaseComponentsConfig = {
  density: ResponsiveCardGridDensity;
  mode: ResponsiveCardGridColumnMode;
  host: ResponsiveCardGridHost;
  cardCount: 3 | 6;
};

export const DEFAULT_RESPONSIVE_CARD_GRID_BASE_COMPONENTS_CONFIG: ResponsiveCardGridBaseComponentsConfig = {
  density: 'informational',
  mode: 'auto-fit',
  host: 'full',
  cardCount: 6,
};

const DEMO_CARDS = [
  { title: 'Culture packs', meta: '128 keys synced', tone: 'bg-emerald-50 text-emerald-800', icon: Database },
  { title: 'Record policy', meta: '12 rules active', tone: 'bg-indigo-50 text-indigo-800', icon: Shield },
  { title: 'Workflow engine', meta: '4 drafts', tone: 'bg-amber-50 text-amber-900', icon: Activity },
] as const;

export function resolveResponsiveCardGridHostClass(config: ResponsiveCardGridBaseComponentsConfig): string {
  return responsiveCardGridClass({ density: config.density, mode: config.mode });
}

export function resolveResponsiveCardGridOptionLiveness(config: ResponsiveCardGridBaseComponentsConfig) {
  return {
    visibleOptions: ['density', 'mode', 'host', 'cardCount'],
    hostClass: resolveResponsiveCardGridHostClass(config),
    constants: {
      simpleAutoFit: RESPONSIVE_CARD_GRID_AUTO_FIT_SIMPLE_CLASS,
      informationalAutoFit: RESPONSIVE_CARD_GRID_AUTO_FIT_INFORMATIONAL_CLASS,
      informationalAutoFill: RESPONSIVE_CARD_GRID_AUTO_FILL_INFORMATIONAL_CLASS,
    },
  };
}

export const ResponsiveCardGridBaseComponentsWorkspace: React.FC = () => {
  const [config, setConfig] = useState<ResponsiveCardGridBaseComponentsConfig>(
    DEFAULT_RESPONSIVE_CARD_GRID_BASE_COMPONENTS_CONFIG,
  );
  const liveness = resolveResponsiveCardGridOptionLiveness(config);
  const configJson = useMemo(
    () => JSON.stringify({ hostClass: liveness.hostClass, ...config }, null, 2),
    [config, liveness.hostClass],
  );

  const cards = useMemo(() => {
    if (config.cardCount === 3) {
      return [...DEMO_CARDS];
    }
  return Array.from({ length: 6 }, (_, index) => {
      const seed = DEMO_CARDS[index % DEMO_CARDS.length];
      return index < DEMO_CARDS.length ? seed : { ...seed, title: `${seed.title} ${index + 1}` };
    });
  }, [config.cardCount]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <BaseComponentsHeaderActions>
        <BaseComponentsConfigToolbarControls sectionId="responsive-card-grid" json={configJson}>
          <BaseComponentsResetButton
            onClick={() => setConfig(DEFAULT_RESPONSIVE_CARD_GRID_BASE_COMPONENTS_CONFIG)}
          />
        </BaseComponentsConfigToolbarControls>
      </BaseComponentsHeaderActions>
      <div className={cn(BASE_COMPONENTS_SPLIT_WORKSPACE_CLASS, BASE_COMPONENTS_WORKSPACE_INSET_CLASS)}>
        <div className={BASE_COMPONENTS_CONFIG_COLUMN_CLASS}>
          <BaseComponentsConfigAccordion>
            <FormSection title="Responsive card grid" tone={BASE_COMPONENTS_CONFIG_SECTION_TONE}>
              <div className={BASE_COMPONENTS_CONFIG_FIELDS_STACK_CLASS}>
                <FormField label="Density" className={BASE_COMPONENTS_CONFIG_FIELD_CLASS} reserveHintSlot={false}>
                  <UiSelect
                    size="sm"
                    className={BASE_COMPONENTS_CONFIG_SPLIT_SELECT_CLASS}
                    value={config.density}
                    onChange={(event) => {
                      setConfig((current) => ({
                        ...current,
                        density: event.target.value as ResponsiveCardGridDensity,
                      }));
                    }}
                  >
                    <option value="simple">Simple (16rem)</option>
                    <option value="informational">Informational (20rem)</option>
                  </UiSelect>
                </FormField>
                <FormField label="Column mode" className={BASE_COMPONENTS_CONFIG_FIELD_CLASS} reserveHintSlot={false}>
                  <UiSelect
                    size="sm"
                    className={BASE_COMPONENTS_CONFIG_SPLIT_SELECT_CLASS}
                    value={config.mode}
                    onChange={(event) => {
                      setConfig((current) => ({
                        ...current,
                        mode: event.target.value as ResponsiveCardGridColumnMode,
                      }));
                    }}
                  >
                    <option value="auto-fit">auto-fit (fill row)</option>
                    <option value="auto-fill">auto-fill (fixed column width)</option>
                  </UiSelect>
                </FormField>
                <FormField label="Host width" className={BASE_COMPONENTS_CONFIG_FIELD_CLASS} reserveHintSlot={false}>
                  <UiSelect
                    size="sm"
                    className={BASE_COMPONENTS_CONFIG_SPLIT_SELECT_CLASS}
                    value={config.host}
                    onChange={(event) => {
                      setConfig((current) => ({
                        ...current,
                        host: event.target.value as ResponsiveCardGridHost,
                      }));
                    }}
                  >
                    <option value="full">Full preview</option>
                    <option value="narrow">Narrow panel (~280px)</option>
                  </UiSelect>
                </FormField>
                <FormField label="Card count" className={BASE_COMPONENTS_CONFIG_FIELD_CLASS} reserveHintSlot={false}>
                  <UiSelect
                    size="sm"
                    className={BASE_COMPONENTS_CONFIG_SPLIT_SELECT_CLASS}
                    value={String(config.cardCount)}
                    onChange={(event) => {
                      setConfig((current) => ({
                        ...current,
                        cardCount: Number(event.target.value) === 3 ? 3 : 6,
                      }));
                    }}
                  >
                    <option value="3">3 cards</option>
                    <option value="6">6 cards</option>
                  </UiSelect>
                </FormField>
              </div>
            </FormSection>
          </BaseComponentsConfigAccordion>
        </div>
        <BaseComponentsPreviewFrame sectionId="responsive-card-grid" fill>
          <div
            data-bc-preview-root="responsive-card-grid"
            className={cn(
              BASE_COMPONENTS_PREVIEW_BODY_CLASS,
              config.host === 'narrow' && 'mx-auto max-w-[17.5rem] border border-dashed border-slate-200 p-2',
            )}
          >
            <p className="mb-3 text-xs text-slate-500">
              Host class: <code className="text-[11px] text-slate-700">{liveness.hostClass}</code>
            </p>
            <div className={liveness.hostClass}>
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <article key={card.title} className={cn(APP_TABLE_GRID_CARD_CLASS, 'flex min-w-0 flex-col gap-2')}>
                    <div className="flex items-center gap-2">
                      <span className={cn('inline-flex rounded-md p-1.5', card.tone)}>
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-800">{card.title}</h3>
                        <p className="text-xs text-slate-500">{card.meta}</p>
                      </div>
                    </div>
                    <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Sample
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400">Reflow</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </BaseComponentsPreviewFrame>
      </div>
    </div>
  );
};