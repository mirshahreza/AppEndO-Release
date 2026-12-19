import { getSettingsSectionModel, upsertSettingsSectionValue } from './settingsSequelizeModels';
import type { SessionContextBlob } from '../../../shared/api/contracts/settings/sessionContext';
import { SESSION_CONTEXT_SECTION_KEY } from '../../../shared/api/contracts/settings/sessionContext';

const EMPTY_BLOB: SessionContextBlob = {
  version: 1,
  userAccount: {},
};

const parseBlob = (raw: string | null | undefined): SessionContextBlob => {
  if (!raw) return { ...EMPTY_BLOB, userAccount: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<SessionContextBlob>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...EMPTY_BLOB, userAccount: {} };
    }
    const userAccount: SessionContextBlob['userAccount'] = {};
    if (parsed.userAccount && typeof parsed.userAccount === 'object') {
      for (const [field, value] of Object.entries(parsed.userAccount)) {
        if (!value || typeof value !== 'object') continue;
        userAccount[field] = {
          server: value.server === true,
          client: value.client === true,
        };
      }
    }
    return { version: 1, userAccount };
  } catch {
    return { ...EMPTY_BLOB, userAccount: {} };
  }
};

export async function getSessionContextBlob(): Promise<SessionContextBlob> {
  const row = await getSettingsSectionModel().findOne({
    attributes: ['value'],
    where: { sectionKey: SESSION_CONTEXT_SECTION_KEY },
    raw: true,
  });
  return parseBlob(row?.value);
}

export async function upsertSessionContextBlob(
  blob: SessionContextBlob,
  actorId: number | null,
): Promise<SessionContextBlob> {
  const value = JSON.stringify({
    version: 1 as const,
    userAccount: blob.userAccount,
  });

  await upsertSettingsSectionValue(SESSION_CONTEXT_SECTION_KEY, value, actorId);

  return {
    version: 1,
    userAccount: { ...blob.userAccount },
  };
}
