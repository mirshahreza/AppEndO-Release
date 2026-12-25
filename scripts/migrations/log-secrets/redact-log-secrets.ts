/**
 * One-shot cleanup of secrets that older builds wrote to `base_logs_app` (#327, L10): request fields such as
 * tokens and API keys, query strings in request lines, and the text of mails that were only logged.
 *
 *   npx tsx scripts/migrations/log-secrets/redact-log-secrets.ts            # counts only
 *   npx tsx scripts/migrations/log-secrets/redact-log-secrets.ts --apply    # rewrites the rows
 *
 * Safe to run again. Archived rows and log files outside the database are not touched.
 */
import { Op } from 'sequelize';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../../../src/server/db/controlPlaneSequelize';
import { getHotAppLogModel } from '../../../src/server/domain/retention/archiveSequelizeModels';
import { redactLogRow } from '../../../src/server/utils/redactLogRow';

const BATCH = 500;

const main = async (): Promise<void> => {
  const apply = process.argv.includes('--apply');
  const model = getHotAppLogModel(getControlPlaneSequelize());
  let lastId = '0';
  let seen = 0;
  let changed = 0;
  for (;;) {
    const rows = await model.findAll({
      attributes: ['id', 'context', 'message', 'metaJson'],
      where: { id: { [Op.gt]: lastId } },
      order: [['id', 'ASC']],
      limit: BATCH,
      raw: true,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      seen += 1;
      const next = redactLogRow(row);
      if (!next) continue;
      changed += 1;
      if (apply) await model.update(next, { where: { id: row.id } });
    }
    lastId = String(rows.at(-1)!.id);
  }
  console.log(`[log-secrets] ${seen} rows read, ${changed} ${apply ? 'rewritten' : 'hold a secret (run again with --apply)'}.`);
};

main()
  .catch((error: unknown) => {
    console.error(`[log-secrets] Failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeControlPlaneSequelize());
