/** @typedef {import('../types').NavigationIconPackModule} NavigationIconPackModule */
/** @typedef {import('../types').NavigationIconComponent} NavigationIconComponent */

import React, { useEffect, useState } from 'react';
import { createLazyNavigationIconMap } from '../lazyNavigationIconMap.js';

/**
 * Per-icon loaders. Vite emits each icon as its own async chunk (grouped by
 * leading character in vite.config.ts) instead of one ~4 MB namespace import.
 *
 * @type {Record<string, () => Promise<Record<string, NavigationIconComponent>>>}
 */
const iconLoaders = import.meta.glob(
  '../../../../../node_modules/@tabler/icons-react/dist/esm/icons/Icon*.mjs',
);

/**
 * @param {string} path
 * @returns {string}
 */
function iconNameFromPath(path) {
  const file = path.split('/').pop() || '';
  return file.replace(/\.mjs$/, '');
}

const loaderByName = new Map(
  Object.entries(iconLoaders).map(([path, loader]) => [iconNameFromPath(path), loader]),
);

const iconNames = [...loaderByName.keys()].sort((left, right) => left.localeCompare(right));

/** @type {Map<string, NavigationIconComponent>} */
const resolvedIcons = new Map();

/**
 * @param {string} iconName
 * @returns {Promise<NavigationIconComponent | null>}
 */
export async function importTablerIcon(iconName) {
  const cached = resolvedIcons.get(iconName);
  if (cached) {
    return cached;
  }
  const loader = loaderByName.get(iconName);
  if (!loader) {
    return null;
  }
  const module = await loader();
  const component = module.default ?? module[iconName] ?? null;
  if (component) {
    resolvedIcons.set(iconName, component);
  }
  return component;
}

/**
 * @param {string} iconName
 * @returns {NavigationIconComponent}
 */
function createTablerIcon(iconName) {
  /** @type {NavigationIconComponent} */
  function TablerIcon(props) {
    const [Icon, setIcon] = useState(() => resolvedIcons.get(iconName) ?? null);

    useEffect(() => {
      if (Icon) {
        return undefined;
      }
      let cancelled = false;
      void importTablerIcon(iconName).then((loaded) => {
        if (!cancelled && loaded) {
          setIcon(() => loaded);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [Icon]);

    if (!Icon) {
      return null;
    }
    return React.createElement(Icon, props);
  }

  return TablerIcon;
}

/** @type {NavigationIconPackModule | null} */
let cachedPack = null;

export default async function loadTablerPack() {
  if (cachedPack) {
    return cachedPack;
  }

  cachedPack = {
    iconNames,
    entries: [],
    map: createLazyNavigationIconMap(iconNames, createTablerIcon),
  };

  return cachedPack;
}
