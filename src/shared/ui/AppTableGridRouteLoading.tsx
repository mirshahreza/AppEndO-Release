import React from 'react';

import { AppRouteLoading } from '../../components/AppRouteLoading';
import { useOptionalCulture } from '../../core/culture/CultureContext';

type AppTableGridRouteLoadingProps = {
  /** Screen-reader status only — never shown in the grid body. */
  label?: string;
  className?: string;
};

/** In-shell list/grid loading — same portal logo + orbital ring as platform route loading. */
export const AppTableGridRouteLoading: React.FC<AppTableGridRouteLoadingProps> = ({
  label = 'Loading…',
  className,
}) => {
  const culture = useOptionalCulture();
  let resolved = label;
  if (label === 'Loading...' || label === 'Loading…') {
    const translated = culture?.t?.('grid.loading', { missing: 'silent' });
    const text = translated != null ? String(translated).trim() : '';
    if (text !== '' && text !== 'grid.loading') resolved = text;
  }
  return (
    <AppRouteLoading
      variant="embedded"
      label={resolved}
      className={className ?? 'h-full min-h-[10rem] w-full'}
    />
  );
};