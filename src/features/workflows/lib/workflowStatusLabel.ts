/** Translated name of a workflow, run or step status. A status without a text keeps its technical name. */
export const workflowStatusLabel = (t: (key: string) => string, status: string): string => {
  const key = `workflows.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
};
