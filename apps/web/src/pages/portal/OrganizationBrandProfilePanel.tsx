import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Globe, Image, Mail, Palette, Upload } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2OrganizationBrandProfile,
  V2OrganizationBrandUpdate,
} from '../../types/v2Phase04';
import { labelOrgKind } from '../../utils/format';
import { getOrgInitials } from '../public/lenders/lendersData';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error());
    reader.onerror = () => reject(new Error());
    reader.readAsDataURL(file);
  });
}

export function OrganizationBrandProfilePanel({
  organizationId,
  organizationName,
  isPublic,
  canEdit,
}: {
  organizationId: string;
  organizationName: string;
  isPublic: boolean;
  canEdit: boolean;
}) {
  const { hash } = useLocation();
  const [saved, setSaved] = useState<V2OrganizationBrandProfile | null>(null);
  const [input, setInput] = useState<V2OrganizationBrandUpdate>({
    version: 0,
    shortDescription: '',
    detailedDescription: '',
    website: '',
    publicContact: '',
  });
  const [error, setError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);

  function apply(profile: V2OrganizationBrandProfile) {
    setSaved(profile);
    const {
      version,
      shortDescription,
      detailedDescription,
      website,
      publicContact,
    } = profile;
    setInput({
      version,
      shortDescription,
      detailedDescription,
      website,
      publicContact,
    });
  }

  useEffect(() => {
    let cancelled = false;
    void v2Phase04Client.lender.getBrandProfile().then((result) => {
      if (cancelled) return;
      if (!result.ok) setError(result.error.message);
      else if (result.data.id === organizationId) apply(result.data);
      else
        setError('Tổ chức của phiên đăng nhập đã thay đổi. Hãy tải lại trang.');
    });
    return () => {
      cancelled = true;
    };
  }, [organizationId, reload]);

  useEffect(() => {
    if (hash === '#org-brand-profile-heading') {
      document
        .getElementById('org-brand-profile-heading')
        ?.scrollIntoView({ block: 'start' });
    }
  }, [hash]);

  const initials = getOrgInitials(organizationName);
  const avatarUrl =
    input.avatar === undefined ? saved?.avatarUrl : input.avatar;
  const coverUrl = input.cover === undefined ? saved?.coverUrl : input.cover;

  async function handleImagePick(
    field: 'avatar' | 'cover',
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setSaveMessage('');
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setError('Chỉ hỗ trợ ảnh định dạng PNG, JPG hoặc WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Dung lượng ảnh tối đa 2 MB.');
      return;
    }
    setReading(true);
    try {
      const url = await readImage(file);
      const image = new window.Image();
      image.src = url;
      await image.decode();
      setInput((current) => ({ ...current, [field]: url }));
    } catch {
      setError('Không đọc được ảnh đã chọn. Hãy chọn một tệp ảnh hợp lệ.');
    } finally {
      setReading(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!saved || !canEdit || busy || reading) return;
    setBusy(true);
    setError('');
    setSaveMessage('');
    const result = await v2Phase04Client.lender.updateBrandProfile(input);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    apply(result.data);
    setSaveMessage('Đã lưu hồ sơ thương hiệu.');
  }

  function reloadProfile() {
    setSaved(null);
    setError('');
    setSaveMessage('');
    setReload((value) => value + 1);
  }

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-labelledby="org-brand-profile-heading"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <Palette size={19} color="var(--ft-primary)" aria-hidden="true" />
          <h2
            id="org-brand-profile-heading"
            style={{ margin: 0, fontSize: '1.125rem', scrollMarginTop: 90 }}
          >
            Hồ sơ thương hiệu công khai
          </h2>
        </div>
        {isPublic && (
          <Link
            className="ft-btn ft-btn-outline ft-btn-sm"
            to={`/lenders/${organizationId}`}
          >
            Xem hồ sơ công khai
          </Link>
        )}
      </div>
      <p
        style={{
          margin: 0,
          fontSize: '0.8125rem',
          color: 'var(--ft-text-secondary)',
        }}
      >
        Tên pháp lý và loại hình tổ chức lấy từ hồ sơ xác minh.
      </p>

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
            background: coverUrl
              ? `url(${coverUrl}) center / cover no-repeat`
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
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={`Xem trước logo ${organizationName}`}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  background: '#fff',
                }}
              />
            ) : (
              initials
            )}
          </div>
          <div style={{ paddingTop: 28 }}>
            <strong style={{ display: 'block', fontSize: '1rem' }}>
              {organizationName}
            </strong>
            {saved?.kind && <div>{labelOrgKind(saved.kind)}</div>}
            <span
              style={{
                fontSize: '0.8125rem',
                color: 'var(--ft-text-secondary)',
              }}
            >
              {input.shortDescription ||
                'Chưa có mô tả ngắn — hiển thị mô tả mặc định từ gói vay công khai.'}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="ft-alert ft-alert-danger" role="alert">
          {error}
        </div>
      )}

      {saveMessage && (
        <div className="ft-alert ft-alert-success" role="status">
          {saveMessage}
        </div>
      )}

      {!saved && !error && <p role="status">Đang tải hồ sơ thương hiệu…</p>}
      <form onSubmit={handleSave} onChange={() => setSaveMessage('')}>
        <fieldset
          className="ft-stack-md"
          disabled={!saved || !canEdit || busy || reading}
          style={{ padding: 0, border: 0, margin: 0, minWidth: 0 }}
        >
          <div className="ft-grid ft-grid-2">
            <div className="ft-stack-sm" style={{ gap: 6 }}>
              <label className="ft-stack-sm" style={{ gap: 6 }}>
                <span
                  className="ft-row"
                  style={{ gap: 6, fontSize: '0.875rem', fontWeight: 600 }}
                >
                  <Upload size={15} aria-hidden="true" />
                  Ảnh đại diện / Logo (PNG, JPG, WebP · ≤ 2MB)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={!canEdit}
                  onChange={(e) => void handleImagePick('avatar', e)}
                />
              </label>
              {avatarUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setInput((value) => ({ ...value, avatar: null }));
                    setSaveMessage('');
                  }}
                >
                  Xóa logo
                </Button>
              )}
            </div>

            <div className="ft-stack-sm" style={{ gap: 6 }}>
              <label className="ft-stack-sm" style={{ gap: 6 }}>
                <span
                  className="ft-row"
                  style={{ gap: 6, fontSize: '0.875rem', fontWeight: 600 }}
                >
                  <Image size={15} aria-hidden="true" />
                  Ảnh bìa 16:6 (PNG, JPG, WebP · ≤ 2MB)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={!canEdit}
                  onChange={(e) => void handleImagePick('cover', e)}
                />
              </label>
              {coverUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setInput((value) => ({ ...value, cover: null }));
                    setSaveMessage('');
                  }}
                >
                  Xóa ảnh bìa
                </Button>
              )}
            </div>
          </div>

          <FormField label="Mô tả ngắn (hiển thị trên thẻ tổ chức, tối đa 180 ký tự)">
            {(props) => (
              <input
                {...props}
                className="ft-input"
                maxLength={180}
                disabled={!canEdit}
                placeholder="Giới thiệu ngắn gọn về thế mạnh và phạm vi hoạt động của tổ chức"
                value={input.shortDescription}
                onChange={(e) =>
                  setInput((prev) => ({
                    ...prev,
                    shortDescription: e.target.value,
                  }))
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
                value={input.detailedDescription}
                onChange={(e) =>
                  setInput((prev) => ({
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
                  <Globe
                    size={16}
                    color="var(--ft-text-muted)"
                    aria-hidden="true"
                  />
                  <input
                    {...props}
                    type="url"
                    maxLength={500}
                    className="ft-input"
                    disabled={!canEdit}
                    placeholder="https://example.vn"
                    value={input.website}
                    onChange={(e) =>
                      setInput((prev) => ({ ...prev, website: e.target.value }))
                    }
                  />
                </div>
              )}
            </FormField>

            <FormField label="Thông tin liên hệ công khai">
              {(props) => (
                <div className="ft-row" style={{ gap: 8 }}>
                  <Mail
                    size={16}
                    color="var(--ft-text-muted)"
                    aria-hidden="true"
                  />
                  <input
                    {...props}
                    type="text"
                    maxLength={200}
                    className="ft-input"
                    disabled={!canEdit}
                    placeholder="hotline hoặc email hỗ trợ công khai"
                    value={input.publicContact}
                    onChange={(e) =>
                      setInput((prev) => ({
                        ...prev,
                        publicContact: e.target.value,
                      }))
                    }
                  />
                </div>
              )}
            </FormField>
          </div>

          <div className="ft-row" style={{ gap: 10 }}>
            <Button type="submit" loading={busy}>
              Lưu thay đổi
            </Button>
            {!canEdit && (
              <span
                style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}
              >
                Chỉ Chủ tổ chức hoặc Quản lý tổ chức mới có quyền chỉnh sửa.
              </span>
            )}
          </div>
        </fieldset>
      </form>
      {error && (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={reloadProfile}
            disabled={busy || reading}
          >
            Tải lại hồ sơ
          </Button>
        </div>
      )}
    </section>
  );
}
