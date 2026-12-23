import { serverText } from '../../culture/serverText';

/**
 * #31 decision 28 — the assistant's polite answer when a budget is spent, in the run's language
 * (en / fa / ar from the built-in culture packs; English when the culture has no translation).
 */
export const AI_BUDGET_SPENT_TEXT_KEY = 'endo.budget.spent';

/** `language` is the run culture's language (`en`, `fa`, `ar`, or a locale such as `fa-IR`). */
export const aiBudgetSpentReply = (language?: string): Promise<string> => serverText(AI_BUDGET_SPENT_TEXT_KEY, language);
