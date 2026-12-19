/** Suggested NEEDS_INFO questions (#443) as editable text, one per line. */
export const triageQuestionsText = (questions: string[]): string =>
  questions.map((question) => `- ${question}`).join('\n');

/** The edited questions as the NEEDS_INFO note: blank lines dropped, empty when nothing is left. */
export const triageQuestionsNote = (text: string): string =>
  text.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim()).join('\n').trim();
