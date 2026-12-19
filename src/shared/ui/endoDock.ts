import { readEndoStorage } from './endoLegacyStorage';
export type EndoDockSide = 'none' | 'left' | 'right';

export const ENDO_DOCK_WIDTH_PX = 420;
export const ENDO_DOCK_MIN_WIDTH_PX = 320;
export const ENDO_DOCK_MAX_WIDTH_PX = 720;
export const ENDO_DOCK_WIDTH_STORAGE_KEY = 'appendo:endo-dock-width';

export const clampEndoDockWidth = (width: number): number => (
  Math.max(ENDO_DOCK_MIN_WIDTH_PX, Math.min(ENDO_DOCK_MAX_WIDTH_PX, Math.round(width)))
);

export const readStoredEndoDockWidth = (): number => {
  if (typeof window === 'undefined') return ENDO_DOCK_WIDTH_PX;
  try {
    const raw = readEndoStorage(ENDO_DOCK_WIDTH_STORAGE_KEY);
    if (!raw) return ENDO_DOCK_WIDTH_PX;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return ENDO_DOCK_WIDTH_PX;
    return clampEndoDockWidth(parsed);
  } catch {
    return ENDO_DOCK_WIDTH_PX;
  }
};

export const persistEndoDockWidth = (width: number): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENDO_DOCK_WIDTH_STORAGE_KEY, String(clampEndoDockWidth(width)));
  } catch {
    // ignore storage failures
  }
};
