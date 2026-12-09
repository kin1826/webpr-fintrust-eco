import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Globe, Image, Mail, Palette, Upload } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { getOrgInitials } from '../public/lenders/lendersData';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface OrganizationBrandProfileDraft {
  shortDescription: string;
  detailedDescription: string;
  website: string;
  publicContact: string;
  avatarPreviewUrl: string | null;
  coverPreviewUrl: string | null;
}

export function OrganizationBrandProfilePanel({
  organizationName,
  canEdit,
}: {
  organizationName: string;
  canEdit: boolean;
}) {
  const [draft, setDraft] = useState<OrganizationBrandProfileDraft>({
    shortDescription: '',
    detailedDescription: '',
    website: '',
    publicContact: '',
    avatarPreviewUrl: null,
    coverPreviewUrl: null,
  });
  const [fileError, setFileError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const initials = getOrgInitials(organizationName);

  const handleImagePick = (
    field: 'avatarPreviewUrl' | 'coverPreviewUrl',
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    setFileError(null);
    setSaveMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFileError('Chỉ hỗ trợ ảnh định dạng PNG, JPG hoặc WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFileError('Dung lượng ảnh tối đa 2 MB.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setDraft((prev) => {
      const oldUrl = prev[field];
      if (oldUrl && oldUrl.startsWith('blob:')) {
        URL.revokeObjectURL(oldUrl);
      }
      return { ...prev, [field]: objectUrl };
    });
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setSaveMessage(
      'Giao diện xem trước đã sẵn sàng. API lưu hồ sơ thương hiệu (PATCH /api/v2/lender/organization/profile) và tải tệp ảnh đang chờ Backend tích hợp nên thay đổi chưa được ghi vào cơ sở dữ liệu.',
    );
  };

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-labelledby="org-brand-profile-heading"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <Palette size={19} color="var(--ft-primary)" aria-hidden="true" />
          <h2 id="org-brand-profile-heading" style={{ margin: 0, fontSize: '1.125rem' }}>
            Hồ sơ thương hiệu công khai
          </h2>
        </div>
        <span style={{ fontSize: '0.78125rem', color: 'var(--ft-text-muted)' }}>
          Tên pháp lý &amp; trạng thái xác minh được quản lý riêng bởi FinTrust
        </span>
      </div>

      {/* Live Preview of Cover + Avatar */}
      <div
        style={{
          borderRadius: 10,
          border: '1px solid var(--ft-border)',
          overflow: 'hidden',
          background: '#ffffff',
        }}
      >
        <div
          style={{
            height: 112,
            background: draft.coverPreviewUrl
              ? `url(${draft.coverPreviewUrl}) center / cover no-repeat`
              : 'linear-gradient(120deg, #142638 0%, #00664f 100%)',
          }}
          aria-label="Xem trước ảnh bìa tổ chức"
        />
        <div
          style={{
            padding: '0 18px 16px',
            display: 'flex',
            alignItems: 'flex-end',
            gap: 14,
            marginTop: -28,
          }}
        >
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: 12,
              background: '#00664f',
              color: '#ffffff',
              border: '3px solid #ffffff',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.14)',
              display: 'grid',
              placeItems: 'center',
              overflow: 'hidden',
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {draft.avatarPreviewUrl ? (
              <img
                src={draft.avatarPreviewUrl}
                alt={`Xem trước logo ${organizationName}`}
                style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#fff' }}
              />
            ) : (
              initials
            )}
          </div>
          <div style={{ paddingTop: 28 }}>
            <strong style={{ display: 'block', fontSize: '1rem' }}>
              {organizationName}
            </strong>
            <span style={{ fontSize: '0.8125rem', color: 'var(--ft-text-secondary)' }}>
              {draft.shortDescription || 'Chưa có mô tả ngắn — hiển thị mô tả mặc định từ gói vay công khai.'}
            </span>
          </div>
        </div>
      </div>

      {fileError && (
        <div className="ft-alert ft-alert-danger" role="alert">
          {fileError}
        </div>
      )}

      {saveMessage && (
        <div className="ft-alert ft-alert-warning" role="status">
          {saveMessage}
        </div>
      )}

      <form onSubmit={handleSave} className="ft-stack-md">
        <div className="ft-grid ft-grid-2">
          <label className="ft-stack-sm" style={{ gap: 6 }}>
            <span className="ft-row" style={{ gap: 6, fontSize: '0.875rem', fontWeight: 600 }}>
              <Upload size={15} aria-hidden="true" />
              Ảnh đại diện / Logo (PNG, JPG, WebP · ≤ 2MB)
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={!canEdit}
              onChange={(e) => handleImagePick('avatarPreviewUrl', e)}
            />
          </label>

          <label className="ft-stack-sm" style={{ gap: 6 }}>
            <span className="ft-row" style={{ gap: 6, fontSize: '0.875rem', fontWeight: 600 }}>
              <Image size={15} aria-hidden="true" />
              Ảnh bìa 16:6 (PNG, JPG, WebP · ≤ 2MB)
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={!canEdit}
              onChange={(e) => handleImagePick('coverPreviewUrl', e)}
            />
          </label>
        </div>

        <FormField label="Mô tả ngắn (hiển thị trên thẻ tổ chức, tối đa 180 ký tự)">
          {(props) => (
            <input
              {...props}
              className="ft-input"
              maxLength={180}
              disabled={!canEdit}
              placeholder="Giới thiệu ngắn gọn về thế mạnh và phạm vi hoạt động của tổ chức"
              value={draft.shortDescription}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, shortDescription: e.target.value }))
              }
            />
          )}
        </FormField>

        <FormField label="Mô tả chi tiết">
          {(props) => (
            <textarea
              {...props}
              className="ft-input"
              rows={3}
              maxLength={1000}
              disabled={!canEdit}
              placeholder="Thông tin chi tiết về tổ chức, quy trình hỗ trợ khách hàng..."
              value={draft.detailedDescription}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  detailedDescription: e.target.value,
                }))
              }
            />
          )}
        </FormField>

        <div className="ft-grid ft-grid-2">
          <FormField label="Website chính thức">
            {(props) => (
              <div className="ft-row" style={{ gap: 8 }}>
                <Globe size={16} color="var(--ft-text-muted)" aria-hidden="true" />
                <input
                  {...props}
                  type="url"
                  className="ft-input"
                  disabled={!canEdit}
                  placeholder="https://example.vn"
                  value={draft.website}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, website: e.target.value }))
                  }
                />
              </div>
            )}
          </FormField>

          <FormField label="Thông tin liên hệ công khai">
            {(props) => (
              <div className="ft-row" style={{ gap: 8 }}>
                <Mail size={16} color="var(--ft-text-muted)" aria-hidden="true" />
                <input
                  {...props}
                  type="text"
                  className="ft-input"
                  disabled={!canEdit}
                  placeholder="hotline hoặc email hỗ trợ công khai"
                  value={draft.publicContact}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, publicContact: e.target.value }))
                  }
                />
              </div>
            )}
          </FormField>
        </div>

        <div className="ft-row" style={{ gap: 10 }}>
          <Button type="submit" disabled={!canEdit}>
            Lưu thay đổi
          </Button>
          {!canEdit && (
            <span style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
              Chỉ Chủ tổ chức hoặc Quản lý tổ chức mới có quyền chỉnh sửa.
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
