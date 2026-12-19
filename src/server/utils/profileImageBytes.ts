import { literal } from 'sequelize';
import type { UserProfileAttributes } from '../domain/users/userSequelizeModels';

type ProfileImageColumns = Partial<
  Pick<UserProfileAttributes, 'profileImageBody' | 'profileImageBodyXs' | 'profileImageSize'>
>;

export const toProfileImageBuffer = (value: Buffer | Uint8Array | null | undefined): Buffer | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  throw new Error('Expected binary profile image payload.');
};

/** Profile image columns for a new `base_user_profiles` row: set only when a payload is given. */
export const applyProfileImageBytesToCreateValues = (
  values: ProfileImageColumns,
  profile: { profileImageSize: number | null | undefined },
  imageBody: Buffer | null | undefined,
  imageBodyXs: Buffer | null | undefined,
): void => {
  const body = imageBody ? toProfileImageBuffer(imageBody) : undefined;
  if (body) {
    values.profileImageBody = body;
    values.profileImageSize = profile.profileImageSize ?? body.length;
  }
  const thumb = imageBodyXs ? toProfileImageBuffer(imageBodyXs) : undefined;
  if (thumb) {
    values.profileImageBodyXs = thumb;
  }
};

/**
 * SQL NULL for a binary column. Sequelize binds a plain `null` as NVARCHAR on SQL Server,
 * which `varbinary(max)` refuses; a literal works on every dialect.
 */
const SQL_NULL_BYTES = literal('NULL') as unknown as null;

const toUpdateBytes = (value: Buffer | null | undefined): Buffer | null =>
  toProfileImageBuffer(value ?? null) ?? SQL_NULL_BYTES;

/** Profile image columns for an update: written (or cleared) only when the request carried them. */
export const applyProfileImageBytesToUpdateValues = (
  values: ProfileImageColumns,
  profile: {
    hasProfileImageBodyInput: boolean;
    hasProfileImageBodyXsInput: boolean;
    profileImageSize: number | null | undefined;
  },
  imageBody: Buffer | null | undefined,
  imageBodyXs: Buffer | null | undefined,
): void => {
  if (profile.hasProfileImageBodyInput) {
    values.profileImageBody = toUpdateBytes(imageBody);
    if (profile.profileImageSize !== undefined) {
      values.profileImageSize = profile.profileImageSize;
    }
  }
  if (profile.hasProfileImageBodyXsInput) {
    values.profileImageBodyXs = toUpdateBytes(imageBodyXs);
  }
};
