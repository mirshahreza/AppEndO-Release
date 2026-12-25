/** @vitest-environment jsdom */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NavigationIcon } from '../NavigationIcon';
import { LUCIDE_MENU_ICONS } from '../packs/lucideMenuIcons';
import { TABLER_MENU_ICONS } from '../packs/tablerMenuIcons.js';

const registry = path.resolve('src/config/platform-registry');
const jsonFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? jsonFiles(file) : file.endsWith('.json') ? [file] : [];
});

const usedIcons = (pattern: RegExp): string[] => [...new Set(jsonFiles(registry).flatMap((file) => (
  [...fs.readFileSync(file, 'utf8').matchAll(pattern)].map((match) => match[1]!)
)))].sort();

describe('built-in menu icons', () => {
  it.each([
    ['Tabler', /"tabler:(Icon\w+)"/g, TABLER_MENU_ICONS],
    ['Lucide', /"icon":\s*"([A-Z]\w+)"/g, LUCIDE_MENU_ICONS],
  ])('ship with the shell: the list equals the %s icons in the platform registry', (_pack, pattern, shipped) => {
    const used = usedIcons(pattern);
    expect(used.length).toBeGreaterThan(5);
    expect(Object.keys(shipped).sort()).toEqual(used);
  });

  it.each([
    ['tabler:IconPackages', 'tabler-icon-packages'],
    ['Workflow', 'lucide-workflow'],
  ])('draw %s on the first render, without the icon pack', (iconRef, className) => {
    const { container } = render(<NavigationIcon iconRef={iconRef} className="size-4" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain(className);
  });
});
