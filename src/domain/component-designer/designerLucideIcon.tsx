import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';

type IconLoader = () => Promise<{ default: LucideIcon }>;

const iconCache = new Map<string, LucideIcon>();
let browserIconLoaders: Promise<Record<string, IconLoader>> | null = null;

/**
 * `lucide-react/dynamic` is ESM-only (no package export map). A static import becomes
 * `require("lucide-react/dynamic")` in the CommonJS server bundle and crashes process
 * startup. Load it with a browser-only dynamic import so the server graph never
 * resolves that subpath. Vite leaves named icon imports with their callers and
 * groups only the dynamic catalog into short lazy buckets.
 */
function loadBrowserIconLoaders(): Promise<Record<string, IconLoader>> {
  if (typeof window === 'undefined') {
    return Promise.resolve({});
  }
  if (!browserIconLoaders) {
    browserIconLoaders = import('lucide-react/dynamic').then((module) => (
      module.dynamicIconImports as unknown as Record<string, IconLoader>
    ));
  }
  return browserIconLoaders;
}

let compactIconKeyIndex: { source: object; byCompact: Map<string, string> } | null = null;

/**
 * Lucide splits digits inconsistently (`building-2`, `grid-3x3`, `arrow-down-0-1`), so a
 * PascalCase name like `Building2` cannot always be turned into its key by rule. Match the
 * loader keys with hyphens removed instead.
 */
function resolveCompactIconKey(loaders: Record<string, unknown>, key: string): string | undefined {
  if (compactIconKeyIndex?.source !== loaders) {
    const byCompact = new Map<string, string>();
    for (const name of Object.keys(loaders)) {
      byCompact.set(name.replace(/-/g, ''), name);
    }
    compactIconKeyIndex = { source: loaders, byCompact };
  }
  return compactIconKeyIndex.byCompact.get(key.replace(/-/g, ''));
}

async function loadLucideIcon(key: string): Promise<LucideIcon | null> {
  const cached = iconCache.get(key);
  if (cached) {
    return cached;
  }
  const loaders = await loadBrowserIconLoaders();
  const loader = loaders[key] ?? loaders[resolveCompactIconKey(loaders, key) ?? ''];
  if (!loader) {
    return null;
  }
  const iconModule = await loader();
  iconCache.set(key, iconModule.default);
  return iconModule.default;
}

/** Lucide dynamic-import keys are kebab-case (`circle-x`, `chevron-down`). */
export function lucideIconImportName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.includes('-') || trimmed.includes('_') || trimmed.includes(' ')) {
    return trimmed.replace(/[\s_]+/g, '-').toLowerCase();
  }
  return trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

type DesignerLucideIconProps = {
  name?: string | null;
  fallback?: string | null;
  className?: string;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
  'aria-hidden'?: boolean | 'true' | 'false';
};

export function DesignerLucideIcon({
  name,
  fallback,
  className,
  size,
  strokeWidth,
  style,
  'aria-hidden': ariaHidden,
}: DesignerLucideIconProps): ReactElement | null {
  const key = lucideIconImportName(name || '') || lucideIconImportName(fallback || '');
  const [Icon, setIcon] = useState<LucideIcon | null>(() => (key ? iconCache.get(key) ?? null : null));

  useEffect(() => {
    if (!key || typeof window === 'undefined') {
      setIcon(null);
      return;
    }
    const cached = iconCache.get(key);
    if (cached) {
      setIcon(() => cached);
      return;
    }
    let cancelled = false;
    void loadLucideIcon(key)
      .then((icon) => {
        if (cancelled) {
          return;
        }
        setIcon(() => icon);
      })
      .catch(() => {
        if (!cancelled) {
          setIcon(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (!Icon) {
    return null;
  }
  return (
    <Icon
      className={className}
      size={size}
      strokeWidth={strokeWidth}
      style={style}
      aria-hidden={ariaHidden}
    />
  );
}
