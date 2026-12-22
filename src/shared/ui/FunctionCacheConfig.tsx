import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { UiCheckboxChoice } from './FormChoiceFields';
import { FormField, FormSection } from './FormSection';
import { UiInput } from './HeroFieldControls';

export type FunctionCacheConfigTarget = {
  method: string;
  cacheEnabled?: boolean | null;
  cacheTtlMs?: number | null;
  cacheByParam?: boolean | null;
  cacheByUser?: boolean | null;
};

export type FunctionCacheConfigProps = {
  targetFn: FunctionCacheConfigTarget;
  updateTarget: (updates: Partial<FunctionCacheConfigTarget>) => void;
  disabled?: boolean;
};

const DEFAULT_CACHE_TTL_MS = 180_000;

export const FunctionCacheConfig: React.FC<FunctionCacheConfigProps> = ({
  targetFn,
  updateTarget,
  disabled = false,
}) => {
  const t = useOptionalCultureT();
  const canCache = targetFn.method === 'GET';
  const isCached = canCache && Boolean(targetFn.cacheEnabled);
  const optionsDisabled = disabled || !isCached;

  const updateVariation = (updates: Partial<FunctionCacheConfigTarget>) => updateTarget({
    ...updates,
    ...(targetFn.cacheTtlMs ? {} : { cacheTtlMs: DEFAULT_CACHE_TTL_MS }),
  });

  return (
    <FormSection title={t('functionCache.title')} divided>
      <div className="flex flex-col gap-3">
        <UiCheckboxChoice
          id="cacheEnabled"
          disabled={disabled || !canCache}
          checked={isCached}
          onChange={(checked) => updateTarget({
            cacheEnabled: checked,
            ...(checked ? {} : { cacheByParam: false, cacheByUser: false }),
          })}
        >
          {t(canCache ? 'functionCache.enable' : 'functionCache.getOnly')}
        </UiCheckboxChoice>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <FormField label={t('functionCache.ttlSeconds')} reserveHintSlot={false} className="w-40">
            <UiInput
              size="sm"
              type="number"
              dir="ltr"
              autoDir={false}
              disabled={optionsDisabled}
              value={isCached ? (targetFn.cacheTtlMs || DEFAULT_CACHE_TTL_MS) / 1000 : ''}
              onChange={(event) => updateTarget({ cacheTtlMs: Number(event.target.value) * 1000 })}
              ariaLabel={t('functionCache.ttl')}
              placeholder={String(DEFAULT_CACHE_TTL_MS / 1000)}
            />
          </FormField>
          <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
            <UiCheckboxChoice
              id="cacheByParam"
              disabled={optionsDisabled}
              checked={canCache && Boolean(targetFn.cacheByParam)}
              onChange={(checked) => updateVariation({ cacheByParam: checked })}
            >
              {t('functionCache.byParam')}
            </UiCheckboxChoice>
            <UiCheckboxChoice
              id="cacheByUser"
              disabled={optionsDisabled}
              checked={canCache && Boolean(targetFn.cacheByUser)}
              onChange={(checked) => updateVariation({ cacheByUser: checked })}
            >
              {t('functionCache.byUser')}
            </UiCheckboxChoice>
          </div>
        </div>
      </div>
    </FormSection>
  );
};
