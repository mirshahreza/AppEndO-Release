import type { ServerVerticalModule } from './serverVerticalModule';
import { activeProductPackages, composeByPackages } from './productComposition';

/** No private vertical server modules are bundled in the platform repository. */
const allServerVerticals: readonly ServerVerticalModule[] = [];

export const installedServerVerticals: readonly ServerVerticalModule[] = composeByPackages(
  allServerVerticals,
  activeProductPackages(),
);