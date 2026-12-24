/** Reads one file of the public catalog. Nothing about this server is sent: no cookies, no query, no installed packages. */
export async function fetchCatalogBytes(
  fetchImpl: typeof fetch,
  url: string,
  limits: { maxBytes: number; timeoutMs: number },
): Promise<Buffer> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(limits.timeoutMs), credentials: 'omit', cache: 'no-store' });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > limits.maxBytes) throw new Error('The file is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
