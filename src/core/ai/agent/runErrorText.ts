/**
 * #203 — the text a failed run is recorded with. A model provider's error keeps its HTTP status
 * outside its message; without it an admin cannot tell a refused key from a busy model.
 */
const providerStatusOf = (error: unknown): number | null => {
  if (!error || typeof error !== 'object') return null;
  const { name, statusCode, lastError } = error as { name?: unknown; statusCode?: unknown; lastError?: unknown };
  if (lastError) return providerStatusOf(lastError);
  // Only the AI SDK's own errors: an HttpError of this platform is not the provider's answer.
  return typeof name === 'string' && name.startsWith('AI_') && typeof statusCode === 'number' ? statusCode : null;
};

export const runErrorText = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  const status = providerStatusOf(error);
  return status ? `${message} (HTTP ${status})` : message;
};
