/** The prepared work text (#440) as one block for the admin to paste elsewhere. */
export const formatWorkTextForCopy = (
  draft: { title: string; description: string; criteria: string },
  criteriaHeading: string,
): string => {
  const criteria = draft.criteria.split('\n').map((line) => line.trim()).filter(Boolean);
  return [
    draft.title.trim(),
    '',
    draft.description.trim(),
    ...(criteria.length > 0 ? ['', `${criteriaHeading}:`, ...criteria.map((line) => `- ${line}`)] : []),
  ].join('\n');
};
