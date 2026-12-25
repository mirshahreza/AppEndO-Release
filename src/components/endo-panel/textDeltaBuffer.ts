/**
 * Collects streamed text and hands it over at most once per frame, so a fast answer does not render
 * the panel for every token. `flush` hands over what is waiting now: call it before any other
 * update of the same message, and at the end of the stream (a hidden tab gets no frames).
 */
export const createTextDeltaBuffer = (apply: (text: string) => void) => {
  let waiting = '';
  let frame: number | null = null;

  const flush = () => {
    if (frame !== null) {
      window.cancelAnimationFrame(frame);
      frame = null;
    }
    if (!waiting) return;
    const text = waiting;
    waiting = '';
    apply(text);
  };

  return {
    push: (text: string) => {
      waiting += text;
      frame ??= window.requestAnimationFrame(() => {
        frame = null;
        flush();
      });
    },
    flush,
  };
};
