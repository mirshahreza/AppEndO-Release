export const SHELL_BOOT_DOCUMENT_TITLE_SUFFIX = ' ...';

/** Browser tab while the active page label is not resolved yet. */
export function formatShellBootDocumentTitle(portalWindowTitle?: string | null): string {
  const windowTitle = portalWindowTitle?.trim();
  if (!windowTitle) {
    return SHELL_BOOT_DOCUMENT_TITLE_SUFFIX.trim();
  }
  return `${windowTitle}${SHELL_BOOT_DOCUMENT_TITLE_SUFFIX}`;
}

export const PORTAL_BROWSER_DOCUMENT_TITLE_SEPARATOR = ' / ';

/** Browser tab: `{pageTitle} / {nativePortalTitle}`. */
export const formatPortalBrowserDocumentTitle = (
  pageTitle: string,
  portalTitle: string,
): string => {
  const page = pageTitle.trim();
  const portal = portalTitle.trim();
  if (page && portal) {
    return `${page}${PORTAL_BROWSER_DOCUMENT_TITLE_SEPARATOR}${portal}`;
  }
  return page || portal;
};
