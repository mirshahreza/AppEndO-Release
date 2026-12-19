import { useEffect, useRef, useState } from 'react';
import { ENDO_EMOTION_RIM_DURATION_MS, easeEndoEmotionRim } from './endoEmotionRim';
import {
  ENDO_ACCESSORY_IDS,
  lerpEndoAccessoryMood,
  resolveEndoAccessoryMood,
  type EndoAccessoryMood,
} from './endoAccessories';
import type { EndoEmotionId } from './endoFaceRig';

const reducedMotionPreferred = (): boolean => (
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

const sameMood = (a: EndoAccessoryMood, b: EndoAccessoryMood): boolean => (
  ENDO_ACCESSORY_KEYS.every((id) => (
    a[id].lift === b[id].lift
    && a[id].shiftX === b[id].shiftX
    && a[id].scale === b[id].scale
    && a[id].tilt === b[id].tilt
  ))
);

const ENDO_ACCESSORY_KEYS = ENDO_ACCESSORY_IDS;

export const useEndoAccessories = (emotion: EndoEmotionId): EndoAccessoryMood => {
  const target = resolveEndoAccessoryMood(emotion);
  const [current, setCurrent] = useState(target);
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    const next = resolveEndoAccessoryMood(emotion);
    if (reducedMotionPreferred()) {
      setCurrent(next);
      return undefined;
    }
    const from = currentRef.current;
    if (sameMood(from, next)) return undefined;
    const startedAt = typeof performance === 'undefined' ? 0 : performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = easeEndoEmotionRim((now - startedAt) / ENDO_EMOTION_RIM_DURATION_MS);
      setCurrent(lerpEndoAccessoryMood(from, next, t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [emotion]);

  return current;
};
