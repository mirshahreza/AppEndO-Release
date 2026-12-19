import { closePersistedEndoOpen } from './usePersistedEndoOpen';

/** Tear down EndO chrome when auth ends or user enters a public surface. */
export const resetEndoSessionSurface = (): void => {
  closePersistedEndoOpen();
};
