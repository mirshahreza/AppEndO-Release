import { useEffect, useRef, useState } from 'react';
import {
  ENDO_EMOTION_RIM_DURATION_MS,
  easeEndoEmotionRim,
  lerpEndoEmotionRim,
  resolveEndoEmotionRim,
  type EndoEmotionRim,
} from './endoEmotionRim';
import type { EndoEmotionId } from './endoFaceRig';

const reducedMotionPreferred = (): boolean => (
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

export const useEndoEmotionRim = (emotion: EndoEmotionId): EndoEmotionRim => {
  const target = resolveEndoEmotionRim(emotion);
  const [current, setCurrent] = useState(target);
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    const next = resolveEndoEmotionRim(emotion);
    if (reducedMotionPreferred()) {
      setCurrent(next);
      return undefined;
    }
    const from = currentRef.current;
    if (
      from.rimAsym === next.rimAsym
      && from.rimShiftX === next.rimShiftX
      && from.rimShiftY === next.rimShiftY
      && from.rimScale === next.rimScale
      && from.size === next.size
    ) {
      return undefined;
    }
    const startedAt = typeof performance === 'undefined' ? 0 : performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = easeEndoEmotionRim((now - startedAt) / ENDO_EMOTION_RIM_DURATION_MS);
      setCurrent(lerpEndoEmotionRim(from, next, t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [emotion]);

  return current;
};
