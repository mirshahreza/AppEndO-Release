/** Date and time for a detail view. Some browsers join the two parts with a Latin comma in Persian; this uses «،». */
export const formatLocaleDateTime = (value: string, locale?: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const text = date.toLocaleString(locale);
  return /^(fa|ar)\b/.test(locale ?? '') ? text.replace(/,\s*/, '، ') : text;
};
