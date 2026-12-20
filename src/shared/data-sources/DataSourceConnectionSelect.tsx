import React, { useMemo } from 'react';
import type { DataSourceRecord } from '../api/contracts/data-sources/types';
import {
  HEROUI_FIELD_RADIUS_CLASS,
  resolveHeroUiFieldSelectTriggerClass,
  resolveHeroUiFieldSelectValueClass,
} from '../ui/heroFieldChrome';
import type { HeroUiFieldSize } from '../ui/heroFieldSize';
import { PAGE_GUIDE_EN } from '../../core/culture/translations/pageGuideEn';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { pageGuideLocalProps } from '../ui/shell/pageGuide/pageGuideChrome';
import { UiSelectMenu, type UiSelectMenuOption } from '../ui/UiSelectMenu';
import { DataSourceTypeIcon } from './DataSourceTypeIcon';

function formatConnectionLabel(source: DataSourceRecord, defaultLabel: string): string {
  return `${source.name}${source.isDefault ? ` (${defaultLabel})` : ''}`;
}

type ConnectionOptionContentProps = {
  source: DataSourceRecord;
  /** Shown in the option list; the closed trigger shows the name alone so it never half-clips. */
  defaultLabel?: string;
};

const ConnectionOptionContent: React.FC<ConnectionOptionContentProps> = ({ source, defaultLabel }) => (
  <span className="flex min-w-0 items-center gap-2">
    <DataSourceTypeIcon type={source.type} className="h-3.5 w-3.5 shrink-0" />
    <span className="min-w-0 truncate" dir="ltr">{source.name}</span>
    {defaultLabel && source.isDefault ? (
      <span className="shrink-0">({defaultLabel})</span>
    ) : null}
  </span>
);

type DataSourceConnectionSelectProps = {
  dataSources: DataSourceRecord[];
  value: string;
  onChange: (dataSourceId: string) => void;
  disabled?: boolean;
  className?: string;
  size?: HeroUiFieldSize;
  ariaLabel?: string;
};

export const DataSourceConnectionSelect: React.FC<DataSourceConnectionSelectProps> = ({
  dataSources,
  value,
  onChange,
  disabled = false,
  className,
  size = 'sm',
  ariaLabel,
}) => {
  const t = useOptionalCultureT();
  const defaultLabel = t('grid.badge.default');
  const placeholder = t('dataSources.select.placeholder');
  const valueClassName = resolveHeroUiFieldSelectValueClass(size);
  const triggerClassName = resolveHeroUiFieldSelectTriggerClass({
    size,
    className,
  });

  const selectedKey = value.trim() === '' ? undefined : value.trim();
  const selectedSource = dataSources.find((source) => source.id === selectedKey);

  const options: UiSelectMenuOption[] = useMemo(
    () => dataSources.map((source) => ({
      id: source.id,
      textValue: formatConnectionLabel(source, defaultLabel),
      content: <ConnectionOptionContent source={source} defaultLabel={defaultLabel} />,
    })),
    [dataSources, defaultLabel],
  );

  return (
    <div
      className="w-full min-w-0"
      {...pageGuideLocalProps(
        PAGE_GUIDE_EN['pageGuide.page.connection.title'],
        PAGE_GUIDE_EN['pageGuide.page.connection.hint'],
        16,
      )}
    >
    <UiSelectMenu
      ariaLabel={ariaLabel ?? t('dataStudio.toolbar.connectionAriaLabel')}
      selectedKey={selectedKey}
      isDisabled={disabled}
      size={size}
      className="w-full"
      triggerClassName={triggerClassName}
      popoverClassName={HEROUI_FIELD_RADIUS_CLASS}
      listBoxClassName={HEROUI_FIELD_RADIUS_CLASS}
      onSelectionChange={onChange}
      options={options}
      placeholder={placeholder}
      renderValue={(selected) => (
        <span className={valueClassName}>
          {selected && selectedSource ? <ConnectionOptionContent source={selectedSource} /> : placeholder}
        </span>
      )}
    />
    </div>
  );
};
