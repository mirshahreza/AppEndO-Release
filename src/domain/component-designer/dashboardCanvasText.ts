/**
 * Dashboard pages that ship with the platform store plain English labels in a pinned published version.
 * Their translations live under `dashboardCanvas.text.*`, keyed by the stored label; any other label is shown as stored.
 */
export const dashboardCanvasTextKey = (text: string): string => (
  `dashboardCanvas.text.${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
);

export const translateDashboardCanvasText = (t: (key: string) => string, text: string | undefined): string => {
  if (!text) {
    return '';
  }
  const key = dashboardCanvasTextKey(text);
  const translated = t(key);
  return translated === key ? text : translated;
};

const slugOf = (text: string): string => (
  text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
);

/** A chart or table member, e.g. a status. Members joined as `A / B` are translated one by one. */
export const translateDashboardCanvasValue = (t: (key: string) => string, value: string): string => (
  value.split(' / ').map((part) => {
    const key = `dashboardCanvas.value.${slugOf(part)}`;
    const translated = t(key);
    return translated === key ? part : translated;
  }).join(' / ')
);

/** A column of the page's data: its translation, or its name in plain words. */
export const translateDashboardCanvasField = (t: (key: string) => string, field: string): string => {
  const key = `dashboardCanvas.field.name.${field}`;
  const translated = t(key);
  if (translated !== key) {
    return translated;
  }
  const words = field.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
