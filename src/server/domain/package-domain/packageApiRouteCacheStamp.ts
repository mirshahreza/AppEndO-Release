/**
 * Generation bumped on install-state and object-registry writes.
 * The package API route cache lives in the runtime service and reads this stamp
 * so domain repositories do not import that service.
 */
let generation = 0;

export const bumpPackageApiRouteCache = (): void => {
  generation += 1;
};

export const packageApiRouteCacheGeneration = (): number => generation;
