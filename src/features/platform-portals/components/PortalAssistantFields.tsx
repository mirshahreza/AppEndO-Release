import React from 'react';
import type { PortalAssistantBrand, PortalBrand } from '../../../shared/api/contracts/platform/portalBrand';
import { FormField, FormSection, UiImageField, UiInput, UiSwitch } from '../../../shared/ui';
import { mergePortalBrand } from './PortalBrandFields';

const CONTROL_CLASS = 'min-w-0 w-full !h-8 !min-h-8';

/** #32 — patch `brand.assistant` and keep the rest of the identity as it is. */
export function mergePortalAssistant(
  brand: PortalBrand | null | undefined,
  patch: Partial<PortalAssistantBrand>,
): PortalBrand {
  return mergePortalBrand(brand, {
    assistant: {
      ...brand?.assistant,
      ...patch,
    },
  });
}

type PortalAssistantFieldsProps = {
  brand: PortalBrand | null | undefined;
  disabled: boolean;
  labels: {
    section: string;
    helper: string;
    enabled: string;
    icon: string;
    iconAria: string;
    iconEmpty: string;
    iconHint: string;
    name: string;
    nameAria: string;
    namePlaceholder: string;
    nameHint: string;
  };
  onBrandChange: (brand: PortalBrand) => void;
  onIconFile: (file: File | null) => void;
};

/** #32 — the portal's in-app assistant identity: on/off, name, icon. Empty fields use the platform AI settings. */
export const PortalAssistantFields: React.FC<PortalAssistantFieldsProps> = ({
  brand,
  disabled,
  labels,
  onBrandChange,
  onIconFile,
}) => {
  const assistant = brand?.assistant;
  const enabled = assistant?.enabled !== false;
  const detailsDisabled = disabled || !enabled;

  return (
    <FormSection
      title={labels.section}
      hint={labels.helper}
      ink="complement"
      divided
      className={disabled ? 'opacity-60' : undefined}
    >
      <UiSwitch
        isSelected={enabled}
        isDisabled={disabled}
        label={labels.enabled}
        onChange={(selected) => onBrandChange(mergePortalAssistant(brand, { enabled: selected }))}
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
        <FormField label={labels.icon} hint={labels.iconHint} className="sm:w-[7.5rem] sm:shrink-0">
          <UiImageField
            size={80}
            previewSrc={assistant?.iconUrl}
            ariaLabel={labels.iconAria}
            emptyHint={labels.iconEmpty}
            disabled={detailsDisabled}
            enableAiPanel={false}
            showFileName={false}
            onChange={(file) => {
              if (!file) {
                onIconFile(null);
                onBrandChange(mergePortalAssistant(brand, { iconUrl: null }));
                return;
              }
              onIconFile(file);
            }}
          />
        </FormField>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <FormField label={labels.name} hint={labels.nameHint}>
            <UiInput
              size="sm"
              className={CONTROL_CLASS}
              value={assistant?.displayName ?? ''}
              onChange={(event) => onBrandChange(mergePortalAssistant(brand, { displayName: event.target.value }))}
              ariaLabel={labels.nameAria}
              placeholder={labels.namePlaceholder}
              disabled={detailsDisabled}
              autoDir
            />
          </FormField>
        </div>
      </div>
    </FormSection>
  );
};
