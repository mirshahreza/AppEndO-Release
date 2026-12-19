/**
 * SEC-3-2 — the HTTP listen address.
 *
 * Development binds to IPv4 loopback (`127.0.0.1`) so the admin panel is not exposed on the
 * local network. Production binds dual-stack (`::`). `APPENDO_LISTEN_HOST` overrides either
 * default; `0.0.0.0` is only ever used when it is set explicitly.
 */
export type ListenHost = '127.0.0.1' | '::' | '0.0.0.0';

export const LISTEN_HOST_ENV = 'APPENDO_LISTEN_HOST';

const ALLOWED_LISTEN_HOSTS: readonly ListenHost[] = ['127.0.0.1', '::', '0.0.0.0'];

const isListenHost = (value: string): value is ListenHost => (
  (ALLOWED_LISTEN_HOSTS as readonly string[]).includes(value)
);

export const resolveListenHost = (
  defaultHost: ListenHost,
  rawOverride: string | undefined = process.env[LISTEN_HOST_ENV],
): ListenHost => {
  const override = rawOverride?.trim();
  if (!override) {
    return defaultHost;
  }
  if (!isListenHost(override)) {
    throw new Error(
      `${LISTEN_HOST_ENV} must be one of ${ALLOWED_LISTEN_HOSTS.join(', ')} (got "${override}").`,
    );
  }
  return override;
};

/** Default for the full runtime: dual-stack in production, IPv4 loopback in development. */
export const defaultRuntimeListenHost = (isProduction: boolean): ListenHost => (
  isProduction ? '::' : '127.0.0.1'
);
