import { useEffect, useState, type RefObject } from 'react';
import {
  ENDO_POINTER_LOOK_REST,
  resolveEndoPointerLook,
  type EndoPointerLook,
} from './endoPointerLook';

export const useEndoPointerLook = (
  hostRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): EndoPointerLook => {
  const [look, setLook] = useState<EndoPointerLook>(ENDO_POINTER_LOOK_REST);

  useEffect(() => {
    if (!enabled) {
      setLook(ENDO_POINTER_LOOK_REST);
      return undefined;
    }
    const onMove = (event: PointerEvent) => {
      const host = hostRef.current;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      setLook(resolveEndoPointerLook(event.clientX, event.clientY, {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      }));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
    };
  }, [enabled, hostRef]);

  return look;
};
