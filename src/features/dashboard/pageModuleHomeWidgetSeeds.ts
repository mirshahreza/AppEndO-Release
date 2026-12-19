import type { HomeWidgetDefinition } from '../../shared/api/contracts/home-widgets';

type PageModuleHomeWidgetSeed = {
  pageKey: string;
  homeWidgets: HomeWidgetDefinition[];
};

/** Fallback when page-module JSON has no `homeWidgets` — filled from the installed package manifest. */
const PAGE_MODULE_HOME_WIDGET_SEEDS: PageModuleHomeWidgetSeed[] = [];

export function resolvePageModuleHomeWidgetSeed(pageKey: string): HomeWidgetDefinition[] | undefined {
  return PAGE_MODULE_HOME_WIDGET_SEEDS.find((seed) => seed.pageKey === pageKey)?.homeWidgets;
}