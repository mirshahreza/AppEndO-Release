/** Shared React Flow canvas chrome — gold sample is the workflow editor GraphCanvas. */

export const CANVAS_FLOW_BACKGROUND_COLOR = 'var(--color-slate-300)';
export const CANVAS_FLOW_BACKGROUND_GAP = 16;
export const CANVAS_FLOW_BACKGROUND_SIZE = 1;

export const CANVAS_FLOW_FIT_VIEW_PADDING = 0.2;
export const CANVAS_FLOW_ZOOM_DURATION_MS = 200;

/** Phone: lift above the shell's floating feedback button (bottom-start). */
export const CANVAS_FLOW_CONTROLS_PANEL_CLASS = '!m-2 max-sm:!mb-36';

export const CANVAS_FLOW_MINIMAP_CLASS =
  '!static !m-0 rounded-md border border-slate-300/60 bg-slate-50 shadow-sm';

export const CANVAS_FLOW_MINIMAP_CHROME = {
  pannable: true,
  zoomable: true,
  nodeBorderRadius: 4,
  nodeStrokeWidth: 0,
  bgColor: 'var(--color-slate-50)',
  maskColor: 'transparent',
  maskStrokeColor: 'var(--color-slate-400)',
  maskStrokeWidth: 1.25,
  offsetScale: 10,
} as const;
