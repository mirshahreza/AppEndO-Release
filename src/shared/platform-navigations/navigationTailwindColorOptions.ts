type NavigationTailwindColorOption = {
  value: string;
  /** Translation key, or the raw class name for a colour outside the list. */
  labelKey: string;
};

const NAV_TAILWIND_COLOR_OPTIONS: NavigationTailwindColorOption[] = [
  { value: 'text-text-nav', labelKey: 'iconColor.navText' },
  { value: 'text-text-nav-icon', labelKey: 'iconColor.navIcon' },
  { value: 'text-slate-500', labelKey: 'iconColor.slate' },
  { value: 'text-indigo-500', labelKey: 'iconColor.indigo' },
  { value: 'text-emerald-500', labelKey: 'iconColor.emerald' },
  { value: 'text-blue-500', labelKey: 'iconColor.blue' },
  { value: 'text-cyan-500', labelKey: 'iconColor.cyan' },
  { value: 'text-cyan-600', labelKey: 'iconColor.cyanDark' },
  { value: 'text-violet-500', labelKey: 'iconColor.violet' },
  { value: 'text-purple-500', labelKey: 'iconColor.purple' },
  { value: 'text-amber-500', labelKey: 'iconColor.amber' },
  { value: 'text-rose-500', labelKey: 'iconColor.rose' },
];

export const normalizeNavColor = (
  raw: string,
  defaultColor: string,
): string | undefined => {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === defaultColor) {
    return undefined;
  }
  return trimmed;
};

export const resolveNavColor = (
  value: string | undefined | null,
  defaultColor: string,
): string => String(value ?? '').trim() || defaultColor;

/** Translation key of a listed colour; the class name without its prefix for any other. */
export const resolveNavigationColorLabelKey = (value: string): string => {
  const match = NAV_TAILWIND_COLOR_OPTIONS.find((option) => option.value === value);
  if (match) {
    return match.labelKey;
  }
  return value.replace(/^text-/, '');
};

export const resolveNavigationColorOptions = (
  currentValue: string,
): NavigationTailwindColorOption[] => {
  if (NAV_TAILWIND_COLOR_OPTIONS.some((option) => option.value === currentValue)) {
    return NAV_TAILWIND_COLOR_OPTIONS;
  }

  return [
    { value: currentValue, labelKey: resolveNavigationColorLabelKey(currentValue) },
    ...NAV_TAILWIND_COLOR_OPTIONS,
  ];
};
