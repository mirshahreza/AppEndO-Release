import { isBlockedIpAddress } from '../../../http/outboundAddress';
import { outboundNetwork } from '../../../http/safeFetch';

/** The guard for addresses that users, packages and assistants give. The rules live in `src/server/http`. */
export { isBlockedIpAddress };

/** Checks the address text only; the name is not resolved. */
export const validateMcpRemoteUrlHostname = (urlString: string): URL => outboundNetwork.assertUrl(urlString);

/** Checks the address and what its name resolves to now. */
export const validateMcpRemoteUrl = async (urlString: string): Promise<URL> => outboundNetwork.validateUrl(urlString);

/** A fetch that connects only to checked addresses and refuses redirects. */
export const createSsrfGuardedFetch = (): typeof fetch => outboundNetwork.fetch;
