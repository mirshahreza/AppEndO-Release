import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { BUILTIN_FILTER_NO, BUILTIN_FILTER_YES } from '../lib/builtInFilter';
import { ToolbarFilterSelect } from './ToolbarFilterSelect';

export type ToolbarBuiltInFilterProps = {
  value: string;
  onChange: (value: string) => void;
};

/** Shared Built-in origin filter — All / Built-in / Not built-in. Do not mix into Kind. */
export const ToolbarBuiltInFilter: React.FC<ToolbarBuiltInFilterProps> = ({
  value,
  onChange,
}) => {
  const t = useOptionalCultureT();
  return (
    <ToolbarFilterSelect
      value={value}
      onChange={onChange}
      ariaLabel={t('grid.filter.builtIn')}
      allLabel={t('grid.filter.all')}
      hint={t('grid.filter.builtInHint')}
      options={[
        { value: BUILTIN_FILTER_YES, label: t('grid.filter.builtInYes') },
        { value: BUILTIN_FILTER_NO, label: t('grid.filter.builtInNo') },
      ]}
    />
  );
};
