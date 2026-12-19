const inflightByUserId = new Map<number, Promise<void>>();

export const coalescePersonalInboxProjectionRefresh = (
  userId: number,
  run: () => Promise<void>,
): Promise<void> => {
  const existing = inflightByUserId.get(userId);
  if (existing) {
    return existing;
  }
  const promise = run().finally(() => {
    if (inflightByUserId.get(userId) === promise) {
      inflightByUserId.delete(userId);
    }
  });
  inflightByUserId.set(userId, promise);
  return promise;
};

const resetPersonalInboxProjectionRefreshCoalesceForTests = (): void => {
  inflightByUserId.clear();
};