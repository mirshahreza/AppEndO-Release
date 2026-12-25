import React, { useEffect, useMemo, useSyncExternalStore } from 'react';
import { cn } from '../../lib/utils';
import {
  CultureContext,
  type CultureContextValue,
  useOptionalCulture,
} from './CultureContext';
import { lookupEmbeddedEnglish } from './embeddedTranslationBundles';
import { isEnglishCatalogLoaded, loadEnglishCatalog, subscribeEnglishCatalog } from './englishCatalog';
import { TECHNICAL_LTR_CLASS } from './technicalCultureLabels';

type EnglishOnlyCultureScopeProps = {
  children: React.ReactNode;
  className?: string;
};

/**
 * Forces English copy and LTR layout for developer-facing surfaces (sandbox, builders, editors)
 * regardless of the active culture pack.
 */
export const EnglishOnlyCultureScope: React.FC<EnglishOnlyCultureScopeProps> = ({
  children,
  className,
}) => {
  const parent = useOptionalCulture();
  const loaded = useSyncExternalStore(subscribeEnglishCatalog, isEnglishCatalogLoaded, isEnglishCatalogLoaded);
  useEffect(() => {
    if (!loaded) void loadEnglishCatalog().catch(() => undefined);
  }, [loaded]);

  const value = useMemo<CultureContextValue>(
    () => ({
      cultureId: 'us',
      locale: 'en-US',
      language: 'en',
      calendar: 'gregorian',
      direction: 'ltr',
      directionScoped: true,
      timezone: parent?.timezone,
      typography: parent?.typography,
      fontFamily: parent?.fontFamily,
      // A new function once English arrives, so memoized children translate again.
      t: (key) => lookupEmbeddedEnglish(key),
      ready: true,
    }),
    [loaded, parent?.fontFamily, parent?.timezone, parent?.typography],
  );

  return (
    <CultureContext.Provider value={value}>
      <div dir="ltr" lang="en" className={cn(TECHNICAL_LTR_CLASS, className)}>
        {children}
      </div>
    </CultureContext.Provider>
  );
};
