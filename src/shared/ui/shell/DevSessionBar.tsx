import { useEffect, useState } from 'react';
import { UiChip } from '../UiChip';

type DevSession = { repo: string; branch: string };

const formatDevRepoLabel = (repo: string): string => {
  const stripped = repo.replace(/^AppEndO-/i, '').trim();
  return stripped.length > 0 ? stripped : repo;
};

/** Dev-only label under sidebar logo. Production builds omit it. */
export function DevSessionBar() {
  const [session, setSession] = useState<DevSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/dev-session', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { repo?: unknown; branch?: unknown } | null) => {
        if (cancelled || !body) return;
        setSession({
          repo: typeof body.repo === 'string' ? body.repo : 'appendo',
          branch: typeof body.branch === 'string' ? body.branch : 'unknown',
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!session) return null;

  const repoLabel = formatDevRepoLabel(session.repo);
  const label = `${repoLabel}/${session.branch}`;

  return (
    <span
      data-testid="dev-session-bar"
      title={label}
      className="mt-[10px] flex max-w-full justify-center"
    >
      <UiChip
        size="sm"
        variant="soft"
        color="default"
        className="max-w-full min-w-0 font-mono text-[11px] font-bold"
      >
        <span className="flex min-w-0 max-w-full items-center truncate">
          <span className="truncate">{repoLabel}</span>
          <span className="mx-[1px] shrink-0" aria-hidden="true">
            /
          </span>
          <span className="truncate">{session.branch}</span>
        </span>
      </UiChip>
    </span>
  );
}

if (import.meta.hot) {
  import.meta.hot.accept();
}