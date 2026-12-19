/** `GET /api/about`: what this running instance is. Read by `appendo ps` and `appendo status`. */
export type AboutPackage = { id: string; version: string };

export type AboutPayload = {
  /** Product id from the release archive (or `appendo dev <product>`); null when unknown. */
  product: string | null;
  /** Product version; packages keep their own versions but reports show this one. */
  version: string | null;
  commit: string | null;
  /** Instance name, e.g. `private-vertical-feat-x` locally or `private-vertical-prod` on a server. */
  instance: string | null;
  /** `release` when started from a release archive, `dev` otherwise. */
  source: 'release' | 'dev';
  packages: AboutPackage[];
  /** Highest applied numbered change id in this database (`dbo.appendo_numbered_changes`). */
  lastMigration: string | null;
  /** Server slot (`a` / `b`) from the slot unit; null outside a slot. */
  slot: string | null;
  workers: {
    /** This process holds the background-worker lock. */
    leader: boolean;
    running: boolean;
    /** Connection name of the session that holds the lock, when the database lets us see it. */
    holder: string | null;
  };
};
