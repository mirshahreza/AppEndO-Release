import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton, FormField, SectionEmptyState, UiCheckbox, UiInput } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import type { EdgeModelAssociation } from '../../../shared/api/contracts/data-api';
import {
  associationKindLabelKey,
  isBelongsToManyAssociation,
} from '../lib/edgeModelAssociations';
import type { ConfigureDataApiIncludeConfig } from '../lib/configureDataApiTypes';

const isCollectionAssociationKind = (kind: EdgeModelAssociation['kind']): boolean => (
  kind === 'hasMany' || kind === 'belongsToMany'
);

const associationKeyColumns = (association: EdgeModelAssociation): string => (
  isBelongsToManyAssociation(association)
    ? `${association.foreignKey} / ${association.otherKey}`
    : association.foreignKey
);

type DataApiIncludesEditorProps = {
  includeConfigs: ConfigureDataApiIncludeConfig[];
  associations: EdgeModelAssociation[];
  onChange: (includeConfigs: ConfigureDataApiIncludeConfig[]) => void;
};

const upsertConfig = (
  configs: ConfigureDataApiIncludeConfig[],
  as: string,
  patch: Partial<ConfigureDataApiIncludeConfig>,
): ConfigureDataApiIncludeConfig[] => {
  const existing = configs.find((item) => item.as === as);
  if (!existing) {
    return [...configs, { as, enabled: false, ...patch }];
  }

  return configs.map((item) => (
    item.as === as ? { ...item, ...patch } : item
  ));
};

export const DataApiIncludesEditor: React.FC<DataApiIncludesEditorProps> = ({
  includeConfigs,
  associations,
  onChange,
}) => {
  const t = useOptionalCultureT();
  if (associations.length === 0) {
    return (
      <SectionEmptyState>{t('dataStudio.dataApi.includes.empty')}</SectionEmptyState>
    );
  }

  const getConfig = (as: string): ConfigureDataApiIncludeConfig => (
    includeConfigs.find((item) => item.as === as) ?? {
      as,
      enabled: false,
      separate: isCollectionAssociationKind(
        associations.find((item) => item.as === as)?.kind ?? 'belongsTo',
      )
        ? true
        : undefined,
    }
  );

  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.dataApi.includes.intro')}</p>

      {associations.map((association) => {
        const config = getConfig(association.as);

        return (
          <div
            key={association.id}
            className={cn('border-b pb-3', BORDER_DEFAULT_CLASS)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className={cn('break-all font-mono text-sm font-semibold', TEXT_STRONG_CLASS)}>
                  <bdi>{association.as}</bdi>
                </p>
                <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
                  {t(associationKindLabelKey(association.kind))}
                  {' · '}
                  <bdi dir="ltr" className="font-mono">{associationKeyColumns(association)}</bdi>
                </p>
              </div>
              <UiCheckbox
                size="sm"
                checked={config.enabled}
                onChange={(event) => onChange(upsertConfig(includeConfigs, association.as, {
                  enabled: event.target.checked,
                }))}
              >
                {t('dataStudio.dataApi.includes.include')}
              </UiCheckbox>
            </div>

            {config.enabled ? (
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <FormField label={t('dataStudio.dataApi.includes.limit')}>
                  <UiInput
                    size="sm"
                    type="number"
                    value={config.limit?.toString() ?? ''}
                    ariaLabel={t('dataStudio.dataApi.includes.limit')}
                    placeholder={t('dataStudio.dataApi.includes.noLimit')}
                    onChange={(event) => {
                      const parsed = Number(event.target.value);
                      onChange(upsertConfig(includeConfigs, association.as, {
                        limit: Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined,
                      }));
                    }}
                  />
                </FormField>
                <FormField label={t('dataStudio.dataApi.includes.order')} hint={t('dataStudio.dataApi.includes.orderHint')}>
                  <UiInput
                    size="sm"
                    value={config.order ?? ''}
                    autoDir={false}
                    dir="ltr"
                    ariaLabel={t('dataStudio.dataApi.includes.order')}
                    placeholder="-createdAt"
                    onChange={(event) => onChange(upsertConfig(includeConfigs, association.as, {
                      order: event.target.value.trim() || undefined,
                    }))}
                  />
                </FormField>
                <FormField label={t('dataStudio.dataApi.includes.fields')} hint={t('dataStudio.dataApi.includes.commaHint')}>
                  <UiInput
                    size="sm"
                    value={(config.fields ?? []).join(', ')}
                    autoDir={false}
                    dir="ltr"
                    ariaLabel={t('dataStudio.dataApi.includes.fields')}
                    placeholder={t('dataStudio.dataApi.includes.allFields')}
                    onChange={(event) => onChange(upsertConfig(includeConfigs, association.as, {
                      fields: event.target.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean),
                    }))}
                  />
                </FormField>
                <FormField label={t('dataStudio.dataApi.includes.nested')} hint={t('dataStudio.dataApi.includes.commaHint')}>
                  <UiInput
                    size="sm"
                    value={(config.nestedIncludes ?? []).join(', ')}
                    autoDir={false}
                    dir="ltr"
                    ariaLabel={t('dataStudio.dataApi.includes.nested')}
                    placeholder="items"
                    onChange={(event) => onChange(upsertConfig(includeConfigs, association.as, {
                      nestedIncludes: event.target.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean),
                    }))}
                  />
                </FormField>
                <div className="md:col-span-2">
                  <UiCheckbox
                    size="sm"
                    checked={config.separate === true}
                    onChange={(event) => onChange(upsertConfig(includeConfigs, association.as, {
                      separate: event.target.checked,
                    }))}
                  >
                    {t('dataStudio.dataApi.includes.separate')}
                  </UiCheckbox>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}

      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        className="self-start"
        onClick={() => onChange(
          associations.map((association) => ({
            ...getConfig(association.as),
            enabled: true,
          })),
        )}
      >
        {t('dataStudio.dataApi.includes.enableAll')}
      </AppButton>
    </div>
  );
};
