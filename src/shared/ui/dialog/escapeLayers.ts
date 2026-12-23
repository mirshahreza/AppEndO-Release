import React from 'react';

type EscapeLayer = { onEscape: (() => void) | undefined };

/** Open dialogs and menus, oldest first. One Escape goes to the last one only. */
const layers: EscapeLayer[] = [];

// One shared listener on purpose: with a listener per layer, closing the top one
// makes the next one "topmost" while the same key press is still being delivered.
function handleKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) {
    return;
  }
  layers[layers.length - 1]?.onEscape?.();
}

/** Register an open layer. Without `onEscape` the layer stays open and still shields the ones below. */
export function useEscapeLayer(active: boolean, onEscape?: () => void): void {
  const layerRef = React.useRef<EscapeLayer>({ onEscape });
  layerRef.current.onEscape = onEscape;

  React.useEffect(() => {
    if (!active) {
      return;
    }
    const layer = layerRef.current;
    if (layers.length === 0) {
      window.addEventListener('keydown', handleKeyDown);
    }
    layers.push(layer);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (layers.length === 0) {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [active]);
}
