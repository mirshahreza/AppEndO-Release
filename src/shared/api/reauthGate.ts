/**
 * #327 — between the API client and the one dialog that asks "is it you?". The client waits here on
 * `REAUTH_REQUIRED`; the dialog in the app shell answers.
 */
type ReauthPrompt = () => Promise<boolean>;

let prompt: ReauthPrompt | null = null;
let running: Promise<boolean> | null = null;

export const registerReauthPrompt = (next: ReauthPrompt): (() => void) => {
  prompt = next;
  return () => {
    if (prompt === next) prompt = null;
  };
};

/** True when the user proved who they are. Requests refused at the same time share one dialog. */
export const confirmRecentSignIn = (): Promise<boolean> => {
  if (!prompt) return Promise.resolve(false);
  running ??= prompt().finally(() => {
    running = null;
  });
  return running;
};
