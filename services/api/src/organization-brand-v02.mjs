import { AuthApiError } from './auth-v02.mjs';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_ENCODED_IMAGE = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
export const brandBodyLimit = 2 * MAX_ENCODED_IMAGE + 16 * 1024;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const metadata = `o.id,o.name,o.kind,p.short_description,p.detailed_description,p.website,
  p.public_contact,p.avatar_type,p.cover_type,p.version`;
const join = `FROM fintrust.organizations o
  LEFT JOIN fintrust.organization_brand_profiles p ON p.organization_id=o.id`;

function invalid(message, field) {
  return new AuthApiError(422, 'VALIDATION', message, { [field]: message });
}

function notFound() {
  return new AuthApiError(
    404,
    'NOT_FOUND',
    'Không tìm thấy hồ sơ thương hiệu.',
  );
}

function requireEditor(session) {
  if (
    !session.organizationId ||
    !['LENDER_OWNER', 'LENDER_MANAGER'].includes(session.role)
  ) {
    throw new AuthApiError(
      403,
      'FORBIDDEN',
      'Tài khoản không có quyền quản lý hồ sơ thương hiệu.',
    );
  }
}

function fieldText(input, field, max) {
  if (typeof input[field] !== 'string' || input[field].trim().length > max) {
    throw invalid(`Thông tin này tối đa ${max} ký tự.`, field);
  }
  return input[field].trim();
}

function parseImage(value, field) {
  if (value === undefined || value === null) return [null, null];
  const match =
    typeof value === 'string' && value.length <= MAX_ENCODED_IMAGE + 32
      ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
          value,
        )
      : null;
  if (!match) throw invalid('Chọn ảnh PNG, JPG hoặc WebP tối đa 2 MB.', field);
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  const binary = bytes.toString('latin1', 0, 16);
  const recognized =
    (mime === 'image/png' &&
      binary.startsWith('\x89PNG\r\n\x1a\n') &&
      binary.slice(12, 16) === 'IHDR') ||
    (mime === 'image/jpeg' &&
      binary.startsWith('\xff\xd8\xff') &&
      bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9]))) ||
    (mime === 'image/webp' &&
      binary.startsWith('RIFF') &&
      binary.slice(8, 12) === 'WEBP' &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(binary.slice(12, 16)));
  if (
    !recognized ||
    bytes.length > MAX_IMAGE_BYTES ||
    bytes.toString('base64') !== encoded
  ) {
    throw invalid('Ảnh không hợp lệ hoặc vượt quá 2 MB.', field);
  }
  return [bytes, mime];
}

function profile(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    shortDescription: row.short_description ?? '',
    detailedDescription: row.detailed_description ?? '',
    website: row.website ?? '',
    publicContact: row.public_contact ?? '',
    avatarUrl: row.avatar_type
      ? `/public/organizations/${row.id}/brand/avatar?v=${row.version}`
      : null,
    coverUrl: row.cover_type
      ? `/public/organizations/${row.id}/brand/cover?v=${row.version}`
      : null,
  };
}

function privateProfile(row) {
  return {
    ...profile(row),
    version: row.version ?? 0,
    avatarUrl: row.avatar_type
      ? `data:${row.avatar_type};base64,${row.avatar.toString('base64')}`
      : null,
    coverUrl: row.cover_type
      ? `data:${row.cover_type};base64,${row.cover.toString('base64')}`
      : null,
  };
}

export function createOrganizationBrandService(pool) {
  async function current(session) {
    requireEditor(session);
    const {
      rows: [row],
    } = await pool.query(
      `SELECT ${metadata},p.avatar,p.cover ${join} WHERE o.id=$1`,
      [session.organizationId],
    );
    if (!row) throw notFound();
    return privateProfile(row);
  }

  return {
    current,
    async update(session, input) {
      requireEditor(session);
      const short = fieldText(input, 'shortDescription', 180);
      const detail = fieldText(input, 'detailedDescription', 1000);
      const website = fieldText(input, 'website', 500);
      const contact = fieldText(input, 'publicContact', 200);
      if (website) {
        try {
          const url = new URL(website);
          if (
            !['http:', 'https:'].includes(url.protocol) ||
            url.username ||
            url.password
          )
            throw new Error();
        } catch {
          throw invalid(
            'Nhập địa chỉ website bắt đầu bằng https:// hoặc http://.',
            'website',
          );
        }
      }
      if (
        !Number.isInteger(input.version) ||
        input.version < 0 ||
        input.version >= 2147483647
      ) {
        throw invalid('Tải lại hồ sơ rồi thử lưu lại.', 'version');
      }
      const [avatar, avatarType] = parseImage(input.avatar, 'avatar');
      const [cover, coverType] = parseImage(input.cover, 'cover');
      const {
        rows: [row],
      } = await pool.query(
        `WITH saved AS (INSERT INTO fintrust.organization_brand_profiles AS p
          (organization_id,short_description,detailed_description,website,public_contact,avatar,avatar_type,cover,cover_type)
         SELECT id,$2,$3,$4,$5,$6,$7,$8,$9 FROM fintrust.organizations
          WHERE id=$1 AND ($10=0 OR EXISTS (SELECT 1 FROM fintrust.organization_brand_profiles WHERE organization_id=$1))
         ON CONFLICT (organization_id) DO UPDATE SET
          short_description=EXCLUDED.short_description,detailed_description=EXCLUDED.detailed_description,
          website=EXCLUDED.website,public_contact=EXCLUDED.public_contact,
          avatar=CASE WHEN $11 THEN EXCLUDED.avatar ELSE p.avatar END,
          avatar_type=CASE WHEN $11 THEN EXCLUDED.avatar_type ELSE p.avatar_type END,
          cover=CASE WHEN $12 THEN EXCLUDED.cover ELSE p.cover END,
          cover_type=CASE WHEN $12 THEN EXCLUDED.cover_type ELSE p.cover_type END,version=p.version+1
         WHERE p.version=$10
         RETURNING p.*)
         SELECT ${metadata},p.avatar,p.cover FROM saved p
         JOIN fintrust.organizations o ON o.id=p.organization_id`,
        [
          session.organizationId,
          short,
          detail,
          website,
          contact,
          avatar,
          avatarType,
          cover,
          coverType,
          input.version,
          input.avatar !== undefined,
          input.cover !== undefined,
        ],
      );
      if (!row) {
        throw new AuthApiError(
          409,
          'CONFLICT',
          'Hồ sơ đã thay đổi. Hãy tải lại trước khi lưu.',
        );
      }
      return privateProfile(row);
    },
    async listPublic() {
      const { rows } = await pool.query(
        `SELECT ${metadata} ${join} WHERE o.status='ACTIVE' ORDER BY o.name,o.id`,
      );
      return rows.map(profile);
    },
    async publicDetail(id) {
      if (!UUID.test(id)) throw notFound();
      const {
        rows: [row],
      } = await pool.query(
        `SELECT ${metadata} ${join} WHERE o.id=$1 AND o.status='ACTIVE'`,
        [id],
      );
      if (!row) throw notFound();
      return profile(row);
    },
    async publicImage(id, image) {
      if (!UUID.test(id)) throw notFound();
      const column = image === 'avatar' ? 'avatar' : 'cover';
      const {
        rows: [row],
      } = await pool.query(
        `SELECT p.${column} AS bytes,p.${column}_type AS type ${join}
          WHERE o.id=$1 AND o.status='ACTIVE' AND p.${column} IS NOT NULL`,
        [id],
      );
      if (!row) throw notFound();
      return row;
    },
  };
}
