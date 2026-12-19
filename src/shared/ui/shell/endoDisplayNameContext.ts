import { createContext, useContext } from 'react';
import { ENDO_DEFAULT_DISPLAY_NAME } from '../../lib/endoDisplayName';

/**
 * #467 — the agent's user-facing name inside the EndO panel. The panel provides it from
 * Platform Settings → AI; anything rendered outside the panel sees the EndO default.
 */
export const EndoDisplayNameContext = createContext<string>(ENDO_DEFAULT_DISPLAY_NAME);

export const useEndoPanelDisplayName = (): string => useContext(EndoDisplayNameContext);
