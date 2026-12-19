# Local two-node gate (relaxed — issue #357)

<div dir="rtl">
<p><strong>خلاصه:</strong> برای عبور موقت گیت موج C روی همین ماشین، یک نود دوم با دیتابیس SQL جدا و پورت <code>1020</code> بالا می‌آید. سخت‌گیری ALM واقعی (PDK-10..12) بعداً جداگانه بسته می‌شود.</p>
</div>

## Prerequisites

- Primary dev already installed (`settings.json`, SQL Server e.g. `localhost\SQL2025`).
- `MSSQL_SA_PASSWORD` in the environment (same `sa` password as primary).

## Commands

```bash
npm run dev:node2:provision
npm run restart
set NODE1_URL=http://127.0.0.1:1000
npm run dev:two-node-gate
```

(`NODE1_URL` defaults to `:3000`; use your primary dev port if different.)

Optional: keep node 2 running with `npm run dev:node2` (port **1020**, HMR **1120**).

## Artifacts

- Settings: `.appendo/local-node2/settings.json` (gitignored under `.appendo/`)
- Database: `AppEndLocalNode2`
- Pass marker: `.appendo/local-node2/gate-zero-passed.json`

## Not covered (future strict wave)

- `environmentKind` (PDK-10), promote/rollback between nodes (PDK-11/12), dedicated second machine, production rolling.