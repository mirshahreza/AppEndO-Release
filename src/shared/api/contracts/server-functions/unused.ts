export type UnusedServerFunctionEntry = {
  id: string;
  name: string;
  path: string;
  lastHitAt: string | null;
};

type UnusedServerFunctionsReport = {
  functions: UnusedServerFunctionEntry[];
};
