export const ENDO_COMPANION_SIZE_PX = 72;
export const ENDO_COMPANION_COMPACT_SIZE_PX = 54;
export const ENDO_COMPANION_MARGIN_PX = 12;
export const ENDO_COMPANION_HOME_END_GAP_PX = 24;
export const ENDO_COMPANION_HOME_BOTTOM_GAP_PX = 88;
export const ENDO_COMPANION_TUCK_SLIVER_PX = 22;
export const ENDO_COMPANION_NEAR_PX = 140;
export const ENDO_COMPANION_SLEEP_AFTER_MS = 35_000;
export const ENDO_COMPANION_SURPRISE_SPEED_PX_PER_MS = 0.85;
export const ENDO_COMPANION_DRAG_THRESHOLD_PX = 6;
export const ENDO_COMPANION_POSITION_STORAGE_KEY = 'appendo:endo-companion-position';
export const ENDO_COMPANION_MOOD_EVENT = 'endo-companion-mood';
/** @deprecated #201 pre-rename event name; still accepted as an alias. */
export const ENDO_COMPANION_MOOD_EVENT_LEGACY = 'appendoo-companion-mood';

export type EndoCompanionFace =
  | 'idle'
  | 'curious'
  | 'happy'
  | 'thinking'
  | 'surprised'
  | 'sleepy'
  | 'celebrate'
  | 'oops'
  | 'grabbed';

export type EndoCompanionTuckSide = 'left' | 'right';

export type EndoCompanionPoint = {
  x: number;
  y: number;
};

export type EndoCompanionPosition = EndoCompanionPoint & {
  tucked: EndoCompanionTuckSide | null;
};

export type EndoCompanionMoodDetail = {
  face: EndoCompanionFace;
  durationMs?: number;
};
