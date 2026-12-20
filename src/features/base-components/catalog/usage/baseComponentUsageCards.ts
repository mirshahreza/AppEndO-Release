import type { BaseComponentUsageCard } from './baseComponentUsageTypes';
import { ACTIONS_NAVIGATION_USAGE_CARDS } from './cards/actionsNavigationCards';
import { DATA_DISPLAY_USAGE_CARDS } from './cards/dataDisplayCards';
import { FEEDBACK_IDENTITY_USAGE_CARDS } from './cards/feedbackIdentityCards';
import { FORM_FIELDS_USAGE_CARDS } from './cards/formFieldsCards';
import { LAYOUT_USAGE_CARDS } from './cards/layoutCards';
import { OVERLAYS_USAGE_CARDS } from './cards/overlaysCards';
import { PRIMITIVES_A_USAGE_CARDS } from './cards/primitivesACards';
import { PRIMITIVES_B_USAGE_CARDS } from './cards/primitivesBCards';
import { QUERY_EDITORS_PICKERS_USAGE_CARDS } from './cards/queryEditorsPickersCards';
import { SHELL_CREATIVE_USAGE_CARDS } from './cards/shellCreativeCards';

/** Every usage card, one per Base Components catalog component (validated 1:1). */
export const BASE_COMPONENT_USAGE_CARDS: readonly BaseComponentUsageCard[] = [
  ...FORM_FIELDS_USAGE_CARDS,
  ...ACTIONS_NAVIGATION_USAGE_CARDS,
  ...OVERLAYS_USAGE_CARDS,
  ...LAYOUT_USAGE_CARDS,
  ...QUERY_EDITORS_PICKERS_USAGE_CARDS,
  ...DATA_DISPLAY_USAGE_CARDS,
  ...FEEDBACK_IDENTITY_USAGE_CARDS,
  ...SHELL_CREATIVE_USAGE_CARDS,
  ...PRIMITIVES_A_USAGE_CARDS,
  ...PRIMITIVES_B_USAGE_CARDS,
];

const USAGE_CARDS_BY_COMPONENT_ID = new Map(
  BASE_COMPONENT_USAGE_CARDS.map((card) => [card.componentId, card]),
);

export const getBaseComponentUsageCard = (componentId: string): BaseComponentUsageCard | undefined =>
  USAGE_CARDS_BY_COMPONENT_ID.get(componentId);
