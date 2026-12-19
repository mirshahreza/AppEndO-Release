export const ENDO_LOOK_IDS = [
  'candy',
  'contour',
  'wash',
  'gouache',
  'sumi',
  'charcoal',
  'graphite',
  'realistic',
  'woodcut',
  'pastel',
] as const;

export type EndoLookId = (typeof ENDO_LOOK_IDS)[number];

export type EndoLookFamily = 'gel' | 'contour' | 'paint';

export type EndoLookMeta = {
  id: EndoLookId;
  label: string;
  note: string;
  family: EndoLookFamily;
};

export const ENDO_DEFAULT_LOOK: EndoLookId = 'candy';

export const ENDO_LOOK_META: Record<EndoLookId, EndoLookMeta> = {
  candy: {
    id: 'candy',
    label: 'Candy gel',
    note: 'Soft candy volume, shine, and living trims.',
    family: 'gel',
  },
  contour: {
    id: 'contour',
    label: 'Contour',
    note: 'Pale ink outline, dark face, cast shadow kept.',
    family: 'contour',
  },
  wash: {
    id: 'wash',
    label: 'Watercolor',
    note: 'Wet pigment blooms on paper, with a bleeding edge.',
    family: 'paint',
  },
  gouache: {
    id: 'gouache',
    label: 'Gouache',
    note: 'Flat matte paint, opaque and quiet.',
    family: 'paint',
  },
  sumi: {
    id: 'sumi',
    label: 'Sumi',
    note: 'Dry brush, pooled ink, and a pale wash at the crown.',
    family: 'paint',
  },
  charcoal: {
    id: 'charcoal',
    label: 'Charcoal',
    note: 'Dusty stick drawing with a smudged edge.',
    family: 'paint',
  },
  graphite: {
    id: 'graphite',
    label: 'Graphite',
    note: 'Velvety graphite: paper tooth, hard light, and blended grayscale volume.',
    family: 'paint',
  },
  realistic: {
    id: 'realistic',
    label: 'Realistic',
    note: 'Photographic volume: subsurface color, soft key light, and skin grain.',
    family: 'paint',
  },
  woodcut: {
    id: 'woodcut',
    label: 'Woodcut',
    note: 'Carved graphic blocks, hard cuts, no shine.',
    family: 'paint',
  },
  pastel: {
    id: 'pastel',
    label: 'Pastel',
    note: 'Chalky color, broken edge, and a powder grain.',
    family: 'paint',
  },
};

export const isEndoLookId = (value: string): value is EndoLookId => (
  (ENDO_LOOK_IDS as readonly string[]).includes(value)
);

export const endoLookShowsGel = (look: EndoLookId): boolean => (
  ENDO_LOOK_META[look].family === 'gel'
);

export const endoLookShowsAccessories = (look: EndoLookId): boolean => (
  ENDO_LOOK_META[look].family === 'gel'
);

export const endoLookShowsPaint = (look: EndoLookId): boolean => (
  look !== 'contour'
);

export const endoLookShowsColor = (look: EndoLookId): boolean => (
  endoLookShowsPaint(look) && look !== 'graphite'
);

export const endoLookUsesInkFace = (look: EndoLookId): boolean => (
  ENDO_LOOK_META[look].family !== 'gel' && look !== 'realistic'
);
