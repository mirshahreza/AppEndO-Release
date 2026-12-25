import { fromDbDate, fromDbId, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { getConfigurableProfileColumnNames } from '../../services/attributes/profileFields';
import type { normalizeProfilePayload } from '../../utils/profilePayload';
import {
  applyProfileImageBytesToCreateValues,
  applyProfileImageBytesToUpdateValues,
} from '../../utils/profileImageBytes';
import { detectRasterImageMime, reencodeProfileImages } from '../../utils/rasterImage';
import { getUserModel, getUserProfileModel, type UserProfileAttributes } from './userSequelizeModels';

const findProfile = <K extends keyof UserProfileAttributes>(userId: number, attributes: K[]) =>
  getUserProfileModel().findOne({
    attributes,
    where: { userId: toDbBigint(userId) },
    raw: true,
  }) as Promise<Pick<UserProfileAttributes, K> | null>;

const findUser = (userId: number) =>
  getUserModel().findOne({
    attributes: ['id', 'email', 'username', 'createdAt'],
    where: { id: toDbBigint(userId) },
    raw: true,
  });

const withImageSize = <T extends { profileImageSize: number | null | undefined }>(
  profile: T,
  body: Buffer | null | undefined,
): T => (body ? { ...profile, profileImageSize: body.length } : profile);

export type ProfileColumnPatch = Partial<Record<string, string | null | undefined>>;

export async function findProfileUserId(userId: number) {
  const row = await findProfile(userId, ['userId']);
  return row ? { user_id: fromDbId(row.userId) } : undefined;
}

export async function getUserProfileForApi(userId: number) {
  const row = await findUser(userId);
  if (!row) return undefined;

  const profile = await findProfile(userId, [
    'firstname',
    'lastname',
    'fathername',
    'grandfathername',
    'phone',
    'nickname',
    'nationalCode',
    'birthYear',
    'birthMonth',
    'birthDay',
    'genderCode',
    'personTypeCode',
    'companyName',
    'registrationNumber',
    'website',
    'profileImageMime',
    'profileImageSize',
    'updatedAt',
  ]);
  return {
    id: fromDbId(row.id),
    email: row.email,
    username: row.username,
    firstname: profile?.firstname ?? null,
    lastname: profile?.lastname ?? null,
    fathername: profile?.fathername ?? null,
    grandfathername: profile?.grandfathername ?? null,
    phone: profile?.phone ?? null,
    nickname: profile?.nickname ?? null,
    national_code: profile?.nationalCode ?? null,
    birth_year: profile?.birthYear ?? null,
    birth_month: profile?.birthMonth ?? null,
    birth_day: profile?.birthDay ?? null,
    gender_code: profile?.genderCode ?? null,
    person_type_code: profile?.personTypeCode ?? null,
    company_name: profile?.companyName ?? null,
    registration_number: profile?.registrationNumber ?? null,
    website: profile?.website ?? null,
    profile_image_mime: profile?.profileImageMime ?? null,
    profile_image_size: profile?.profileImageSize ?? null,
    has_profile_image: (profile?.profileImageSize ?? 0) > 0,
    has_profile_image_xs: Boolean(profile?.profileImageMime?.trim()),
    created_at: fromDbDate(row.createdAt),
    updated_at: fromDbDate(profile?.updatedAt ?? null),
  };
}

export async function getUserProfileAvatarListMeta(userId: number) {
  const row = await findProfile(userId, ['profileImageMime', 'profileImageSize', 'updatedAt']);

  if (!row) {
    return {
      has_profile_image_xs: false,
      profile_image_size: null as number | null,
      profile_image_mime: null as string | null,
      profile_updated_at: null as string | null,
    };
  }

  return {
    has_profile_image_xs: Boolean(row.profileImageMime?.trim()),
    profile_image_size: row.profileImageSize ?? null,
    profile_image_mime: row.profileImageMime ?? null,
    profile_updated_at: fromDbDate(row.updatedAt)?.toISOString() ?? null,
  };
}

export async function getUserProfileAvatarXs(userId: number) {
  const row = await findProfile(userId, ['profileImageBodyXs', 'profileImageBody']);
  const stored = row?.profileImageBodyXs ?? row?.profileImageBody;
  if (!stored) {
    return null;
  }
  const body = Buffer.isBuffer(stored) ? stored : Buffer.from(stored);
  return { body, mime: detectRasterImageMime(body) ?? 'application/octet-stream' };
}

export async function getLoginProfileSummary(userId: number) {
  const row = await findProfile(userId, [
    'userId',
    'firstname',
    'lastname',
    'fathername',
    'grandfathername',
    'phone',
    'updatedAt',
  ]);
  if (!row) return undefined;
  return {
    user_id: fromDbId(row.userId),
    firstname: row.firstname,
    lastname: row.lastname,
    fathername: row.fathername,
    grandfathername: row.grandfathername,
    phone: row.phone,
    updated_at: fromDbDate(row.updatedAt),
  };
}

export async function getCurrentUserProfile(userId: number) {
  const row = await findUser(userId);
  if (!row) return undefined;
  const profile = await findProfile(userId, [
    'firstname',
    'lastname',
    'fathername',
    'grandfathername',
    'phone',
    'updatedAt',
  ]);
  return {
    id: fromDbId(row.id),
    email: row.email ?? '',
    username: row.username,
    firstname: profile?.firstname ?? null,
    lastname: profile?.lastname ?? null,
    fathername: profile?.fathername ?? null,
    grandfathername: profile?.grandfathername ?? null,
    phone: profile?.phone ?? null,
    updated_at: fromDbDate(profile?.updatedAt ?? null),
  };
}

export async function patchUserProfileColumns(
  userId: number,
  patch: ProfileColumnPatch,
  actorId: number | null,
) {
  const allowedColumns = getConfigurableProfileColumnNames();
  const data: Record<string, string | null> = {};

  for (const [field, value] of Object.entries(patch)) {
    if (value === undefined || !allowedColumns.has(field)) continue;
    const modelField = field === 'national_code' ? 'nationalCode'
      : field === 'birth_year' ? 'birthYear'
        : field === 'birth_month' ? 'birthMonth'
          : field === 'birth_day' ? 'birthDay'
            : field === 'gender_code' ? 'genderCode'
              : field === 'person_type_code' ? 'personTypeCode'
                : field === 'company_name' ? 'companyName'
                  : field === 'registration_number' ? 'registrationNumber'
                    : field === 'website' ? 'website'
                      : field;
    data[modelField] = value;
  }

  if (Object.keys(data).length === 0) return;

  await getUserProfileModel().update(
    {
      ...data,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { userId: toDbBigint(userId) } },
  );
}

export async function updateUserProfile(
  userId: number,
  profile: ReturnType<typeof normalizeProfilePayload>,
  imageBody: Buffer | null | undefined,
  imageBodyXs: Buffer | null | undefined,
  actorId: number | null,
) {
  const images = await reencodeProfileImages(imageBody, imageBodyXs);
  const data: Partial<UserProfileAttributes> = {
    firstname: profile.firstname,
    lastname: profile.lastname,
    fathername: profile.fathername,
    grandfathername: profile.grandfathername,
    phone: profile.phone,
    nickname: profile.nickname,
    nationalCode: profile.nationalCode,
    birthYear: profile.birthYear,
    birthMonth: profile.birthMonth,
    birthDay: profile.birthDay,
    genderCode: profile.genderCode,
    personTypeCode: profile.personTypeCode,
    companyName: profile.companyName,
    registrationNumber: profile.registrationNumber,
    website: profile.website,
    profileImageMime: images.mime ?? profile.profileImageMime,
    updatedBy: toDbBigintOrNull(actorId),
    updatedAt: new Date(),
  };

  applyProfileImageBytesToUpdateValues(data, withImageSize(profile, images.body), images.body, images.bodyXs);

  await getUserProfileModel().update(data, { where: { userId: toDbBigint(userId) } });
}

export async function insertUserProfile(
  userId: number,
  profile: ReturnType<typeof normalizeProfilePayload>,
  imageBody: Buffer | null | undefined,
  imageBodyXs: Buffer | null | undefined,
  actorId: number | null,
) {
  const images = await reencodeProfileImages(imageBody, imageBodyXs);
  const now = new Date();
  const data: Partial<UserProfileAttributes> = {
    userId: toDbBigint(userId),
    firstname: profile.firstname,
    lastname: profile.lastname,
    fathername: profile.fathername,
    grandfathername: profile.grandfathername,
    phone: profile.phone,
    nickname: profile.nickname,
    nationalCode: profile.nationalCode,
    birthYear: profile.birthYear,
    birthMonth: profile.birthMonth,
    birthDay: profile.birthDay,
    genderCode: profile.genderCode,
    personTypeCode: profile.personTypeCode,
    companyName: profile.companyName,
    registrationNumber: profile.registrationNumber,
    website: profile.website,
    profileImageMime: images.mime ?? profile.profileImageMime,
    createdBy: toDbBigintOrNull(actorId),
    updatedBy: toDbBigintOrNull(actorId),
    createdAt: now,
    updatedAt: now,
  };
  applyProfileImageBytesToCreateValues(data, withImageSize(profile, images.body), images.body, images.bodyXs);

  await getUserProfileModel().create(data);
}
