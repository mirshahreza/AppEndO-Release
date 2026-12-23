/** Translation keys for the track labels of `resolveLayoutStructureHint` (domain text is English). */
const LAYOUT_TRACK_LABEL_KEYS: Record<string, string> = {
  'Add column': 'designer.live.addColumn',
  'Add row': 'designer.live.addRow',
  'Split horizontally': 'designer.live.splitHorizontally',
  'Split vertically': 'designer.live.splitVertically',
};

export const translateLayoutTrackLabel = (label: string, t: (key: string) => string): string => {
  const key = LAYOUT_TRACK_LABEL_KEYS[label];
  return key ? t(key) : label;
};
