// @ts-nocheck
/** @typedef {import('../types').NavigationIconPackModule} NavigationIconPackModule */
/** @typedef {import('../types').NavigationIconComponent} NavigationIconComponent */

import React, { useEffect, useState } from 'react';
// Built by scripts/vite/tablerIconBucketsPlugin.ts: small files of icons that share a name prefix.
import { iconNames, loadTablerIcon } from 'virtual:tabler-icons';
import { createLazyNavigationIconMap } from '../lazyNavigationIconMap.js';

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
  const component = await loadTablerIcon(iconName);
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
