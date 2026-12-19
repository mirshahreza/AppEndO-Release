/** Keep the previous generatedAt when the entries did not change, so a rebuild leaves the file untouched. */
export function stableAssetsAttributionJson<T extends { generatedAt?: string }>(manifest: T, previousText: string | null): string {
  if (previousText) {
    try {
      const previous = JSON.parse(previousText) as { generatedAt?: string };
      const withPrevious = { ...manifest, generatedAt: previous.generatedAt };
      const text = `${JSON.stringify(withPrevious, null, 2)}\n`;
      if (previous.generatedAt && text === previousText.replace(/\r\n/g, '\n')) {
        return previousText;
      }
    } catch {
      // unreadable previous file: write a fresh one
    }
  }
  return `${JSON.stringify(manifest, null, 2)}\n`;
}