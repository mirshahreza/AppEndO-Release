import React from 'react';
import type { BaseComponentMeta } from '../../catalog/baseComponentOptionTypes';
import { getBaseComponentEvidence } from '../../catalog/baseComponentEvidenceRegistry';
import { BASE_COMPONENTS_BY_ID } from '../../catalog/baseComponentCatalog';
import { getBaseComponentUsageCard } from '../../catalog/usage/baseComponentUsageCards';
import { TYPE_EYEBROW_CLASS } from '../../../../shared/ui/typographyRoles';
import {
  BaseComponentsCatalogPanel,
  BaseComponentsMetadataBadge,
  BaseComponentsMetadataList,
} from './BaseComponentsCatalogPanel';

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h4 className={`mb-1 text-slate-600 ${TYPE_EYEBROW_CLASS}`}>{children}</h4>
);

/**
 * Usage card for the active component (#116 step 2a): use when / avoid when, required states,
 * UX, look, accessibility, examples and evidence — the touchstone rules for this widget.
 */
export const BaseComponentsDecisionPanel: React.FC<{
  component: BaseComponentMeta;
}> = ({ component }) => {
  const card = getBaseComponentUsageCard(component.id);
  return (
    <BaseComponentsCatalogPanel
      title="Usage"
      summary="Choose this component by task and the shape of the data, not by visual similarity."
      headerExtra={
        <div className="flex flex-wrap justify-end gap-1">
          <BaseComponentsMetadataBadge>{component.kind}</BaseComponentsMetadataBadge>
          <BaseComponentsMetadataBadge>{component.maturity}</BaseComponentsMetadataBadge>
        </div>
      }
    >
      {card ? (
        <>
          <div>
            <SectionTitle>Use when</SectionTitle>
            <BaseComponentsMetadataList items={card.useWhen} />
          </div>
          <div>
            <SectionTitle>Avoid when</SectionTitle>
            <BaseComponentsMetadataList
              items={card.avoidWhen.map((rule) => {
                const alternative = rule.instead ? BASE_COMPONENTS_BY_ID.get(rule.instead) : undefined;
                return alternative ? `${rule.when} Use ${rule.instead} instead.` : rule.when;
              })}
            />
          </div>
          <div>
            <SectionTitle>Must handle</SectionTitle>
            <div className="flex flex-wrap gap-1">
              {card.states.map((state) => (
                <BaseComponentsMetadataBadge key={state}>{state}</BaseComponentsMetadataBadge>
              ))}
            </div>
          </div>
          <div>
            <SectionTitle>Behavior</SectionTitle>
            <BaseComponentsMetadataList items={card.ux} />
          </div>
          <div>
            <SectionTitle>Look</SectionTitle>
            <BaseComponentsMetadataList items={card.look} />
          </div>
          <div>
            <SectionTitle>Accessibility</SectionTitle>
            <BaseComponentsMetadataList items={card.accessibility} />
          </div>
          <div>
            <SectionTitle>Do</SectionTitle>
            <BaseComponentsMetadataList items={card.examples.do} />
          </div>
          <div>
            <SectionTitle>Don't</SectionTitle>
            <BaseComponentsMetadataList items={card.examples.dont} />
          </div>
          <div>
            <SectionTitle>Sources</SectionTitle>
            <ul className="flex flex-wrap gap-x-3 gap-y-1">
              {card.evidence.map((id) => {
                const source = getBaseComponentEvidence(id);
                return (
                  <li key={id}>
                    {source ? (
                      <a className="text-slate-600 underline underline-offset-2 hover:text-slate-900" href={source.url} target="_blank" rel="noreferrer">
                        {source.label}
                      </a>
                    ) : (
                      id
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : (
        <p className="text-slate-500">No usage card yet.</p>
      )}
    </BaseComponentsCatalogPanel>
  );
};
