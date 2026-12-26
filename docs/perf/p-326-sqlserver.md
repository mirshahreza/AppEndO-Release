# p-326 — control plane on SQL Server

Local machine, SQL Server 2025 and the production bundle on the same computer, one request at a time. A real server has
network time and other users on top, so read these as a baseline to compare with, not as what users see.

```bash
npm run build:app
# MSSQL_SA_PASSWORD, and MSSQL_DATABASE=AppEndOCiLocal<14 digits>Perf (a new database)
npm run benchmark:sqlserver -- --runs 20 --json docs/perf/p-326-sqlserver.json
node scripts/ci/drop-ci-databases.mjs AppEndOCiLocal<14 digits>
```

Load (`scripts/perf/seedLoad.ts`): 1,000 open work items, 200 feedback tickets, 5,000 jobs, 100 data models.
Queries and database time come from the server's page profile header; queries that run side by side add up, so the
database time can be more than the request time.

| Endpoint | p50 ms | p95 ms | queries | db ms | bytes | p50 / p95 with FORCED |
|---|---|---|---|---|---|---|
| boot | 3 | 5 | 0 | 0 | 58070 | 3 / 4 |
| health | 1 | 1 | — | — | 82 | 1 / 1 |
| dashboard-summary | 2 | 3 | 0 | 0 | 2905 | 2 / 2 |
| my-chats | 3 | 3 | 1 | 1 | 27 | 2 / 3 |
| profile | 3 | 4 | 2 | 1 | 559 | 3 / 4 |
| install-status | 1 | 2 | 0 | 0 | 117 | 1 / 2 |
| auth-me | 8 | 11 | 12 | 14 | 638 | 7 / 10 |
| feedback-mine | 7 | 9 | 8 | 7 | 14116 | 8 / 9 |
| feedback-inbox | 8 | 10 | 7 | 6 | 35178 | 8 / 10 |
| personal-inbox | 11 | 14 | 6 | 5 | 15485 | 10 / 12 |
| work-items-mine | 5 | 6 | 2 | 3 | 12702 | 5 / 7 |
| jobs | 6 | 7 | 3 | 2 | 49445 | 5 / 7 |
| users | 1 | 2 | 0 | 0 | 985 | 1 / 1 |
| notifications | 2 | 3 | 1 | 1 | 27 | 2 / 2 |
| data-api-list | 5 | 6 | 2 | 2 | 825 | 4 / 5 |

| Whole run | SIMPLE | FORCED |
|---|---|---|
| SQL batches | 1100 | 1022 |
| Compilations | 211 | 114 |
| Cached plans | 137 | 99 |
| Plans used once | 90 | 50 |
| Their memory, KB | 32320 | 6152 |
| Longest event-loop delay, ms | 48 | 20 |

- `PARAMETERIZATION FORCED` nearly halves the compilations and frees most of the plan memory, but no endpoint gets clearly faster at
  this load. It stays off; turning it on for a customer is the owner's decision.
- The costliest queries of the run (Query Store, in the JSON) take 2 ms or less each.

## Indexes

Page reads of the query each index was proposed for, with 100,000 waits and node instances, 50,000 jobs, 20,000 tickets
and 5,000 chats:

| Index | Query | Before | After | Added |
|---|---|---|---|---|
| `base_workflow_waits (child_instance_id)` | wait of a finished subflow | 1,622 | 5 | yes, `changes/0044` |
| `base_jobs (job_type, started_at)` | recent agent tasks, on each claim | 53,595 | 19 | yes, `changes/0044` |
| `base_workflow_node_instances (status, lease_expires_at)` | expired leases | 64 | 33 | no |
| `base_ai_chat_sessions (updated_at)` | chat retention, daily | 21 | 2 | no |
| `base_app_feedback (page_key)` | tickets of a page | 130 | 66 | no |
