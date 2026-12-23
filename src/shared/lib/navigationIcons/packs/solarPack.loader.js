// @ts-nocheck
/** @typedef {import('../types').NavigationIconPackModule} NavigationIconPackModule */

import { createLazyNavigationIconMap } from '../lazyNavigationIconMap.js';
import { wrapSolarIcon } from './packIconWrappers.js';

/** @type {NavigationIconPackModule | null} */
let cachedPack = null;

export default async function loadSolarPack() {
  if (cachedPack) {
    return cachedPack;
  }

  // One component per icon with a `weight`; the package root has one per icon and style.
  const SolarIcons = await import('@solar-icons/react/dynamic');
  // Saved references use the name without the suffix (`solar:Home`).
  const iconNames = Object.keys(SolarIcons)
    .filter((name) => /^[A-Z]\w*Icon$/.test(name))
    .map((name) => name.slice(0, -'Icon'.length))
    .sort((left, right) => left.localeCompare(right));

  cachedPack = {
    iconNames,
    entries: [],
    map: createLazyNavigationIconMap(iconNames, (name) => wrapSolarIcon(SolarIcons[`${name}Icon`])),
  };

  return cachedPack;
}
