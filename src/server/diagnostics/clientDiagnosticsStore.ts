type FreezeReport = {
  route: string;
  durationMs: number;
  name: string;
  at: string;
};

type ServerErrorReport = {
  status: number;
  path: string;
  message: string;
  at: string;
};

const freezes: FreezeReport[] = [];
const serverErrors: ServerErrorReport[] = [];

function pushCapped<T>(list: T[], item: T): void {
  list.push(item);
  if (list.length > 50) list.shift();
}

export function recordFreeze(report: FreezeReport): void {
  pushCapped(freezes, report);
}

export function recordServerError(report: ServerErrorReport): void {
  pushCapped(serverErrors, report);
}

export function readClientDiagnostics(): { freezes: FreezeReport[]; serverErrors: ServerErrorReport[] } {
  return { freezes: [...freezes], serverErrors: [...serverErrors] };
}
