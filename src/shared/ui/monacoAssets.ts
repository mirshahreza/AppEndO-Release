/** Must equal the installed `monaco-editor` version; the build stops when it does not. */
export const MONACO_VERSION = '0.55.1';

/** The editor is served by this app, never by a public CDN: it runs inside an admin session. */
export const MONACO_VS_PATH = `/assets/monaco/${MONACO_VERSION}/vs`;
