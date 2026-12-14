const receivedTitle = 'Đã tiếp nhận hồ sơ đăng ký';
const approvedTitle = 'Tổ chức đã được xác minh';

export const onboardingMailTitles = { received: receivedTitle, approved: approvedTitle };

const mailSubject = title => `FinTrust | ${title}`;
const organizationKinds = {
  BANK: 'Ngân hàng thương mại',
  FINANCE_COMPANY: 'Công ty tài chính',
  OTHER_CREDIT_INSTITUTION: 'Tổ chức tín dụng khác',
};
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});
const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => htmlEntities[character]);
const previewNotice = 'Bản xem thử';

const onboardingTemplates = new Map([
  [mailSubject(receivedTitle), {
    title: receivedTitle,
    preview: 'FinTrust đã nhận hồ sơ tổ chức của bạn và sẽ xem xét thông tin đã gửi.',
    status: 'Chờ xác minh',
    dateLabel: 'Ngày nộp',
    next: 'Bạn có thể đăng nhập FinTrust và mở hồ sơ đăng ký để theo dõi kết quả.',
    background: '#f1f5f9',
    accent: '#334155',
  }],
  [mailSubject(approvedTitle), {
    title: approvedTitle,
    preview: 'FinTrust đã hoàn tất xác minh hồ sơ. Tài khoản tổ chức của bạn đã được kích hoạt.',
    status: 'Đã kích hoạt',
    dateLabel: 'Ngày xác minh',
    next: 'Đăng nhập FinTrust để truy cập cổng tổ chức và bắt đầu sử dụng tài khoản.',
    background: '#ecfdf5',
    accent: '#065f46',
  }],
]);

function renderEmail({ title, organizationName, preview, section, footer, isPreview }) {
  const notice = isPreview
    ? '<p style="margin:0 0 10px;color:#0f766e;font-size:14px;font-weight:bold">Bản xem thử</p>'
    : '';
  const name = organizationName
    ? `<p style="margin:0 0 12px;color:#065f46;font-size:21px;font-weight:bold;overflow-wrap:anywhere">${escapeHtml(organizationName)}</p>`
    : '';
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
</head>
<body style="margin:0;background-color:#f1f5f9;color:#0f172a;font:16px/1.6 Arial,sans-serif">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${preview}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9">
    <tr><td align="center" style="padding:32px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;border:1px solid #e2e8f0;border-radius:16px;background-color:#fff;text-align:left">
        <tr><td style="padding:20px 24px;background-color:#0f172a;border-top:4px solid #34d399;border-radius:15px 15px 0 0;color:#fff;font-size:24px;font-weight:bold;letter-spacing:-0.5px">Fin<span style="color:#6ee7b7">Trust</span></td></tr>
        <tr><td style="padding:26px 24px 24px">
          ${notice}
          <h1 style="margin:0 0 12px;color:#0f172a;font-size:27px;line-height:1.25;letter-spacing:-0.4px">${title}</h1>
          ${name}
          <p style="margin:0 0 22px;color:#334155;font-size:16px;line-height:1.6">${preview}</p>
          ${section}
        </td></tr>
        <tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#475569;font-size:14px;line-height:1.55">${footer}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function formatOtpEmail(code, expiryMinutes, email, { isPreview = false } = {}) {
  const title = 'Mã xác thực email của bạn';
  const preview = 'Nhập mã gồm 6 chữ số để xác thực email đăng ký tổ chức.';
  const validity = isPreview ? 'Mã minh họa để xem mẫu thư.' : `Mã có hiệu lực trong ${expiryMinutes} phút.`;
  const footer = 'Không chia sẻ mã này. Nếu bạn không yêu cầu mã, hãy bỏ qua email.';
  const section = `<p style="margin:-7px 0 18px;color:#334155;font-size:15px;overflow-wrap:anywhere">Email xác thực<br><strong>${escapeHtml(email)}</strong></p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #a7f3d0;border-radius:12px;background-color:#ecfdf5;text-align:center">
    <tr><td style="padding:17px 8px 0;color:#065f46;font-size:14px;font-weight:bold">Mã xác thực FinTrust</td></tr>
    <tr><td dir="ltr" style="padding:3px 0 6px;white-space:nowrap;color:#064e3b;font:bold 38px/1.2 'Courier New',monospace;letter-spacing:5px">${escapeHtml(code)}</td></tr>
    <tr><td style="padding:0 8px 17px;color:#065f46;font-size:14px">${validity}</td></tr>
  </table>`;

  return {
    subject: `${isPreview ? `[${previewNotice}] ` : ''}${mailSubject('Xác thực địa chỉ email')}`,
    message: `${isPreview ? `${previewNotice}\n\n` : ''}${preview}\nEmail xác thực: ${email}\n\nMã xác thực FinTrust: ${code}\n\n${validity} ${footer}`,
    html: renderEmail({ title, preview, section, footer, isPreview }),
  };
}

export function organizationMailPayload(id, { name, kind, registrationNumber }, eventAt) {
  return JSON.stringify({ organization: { id, name, kind, registrationNumber, eventAt } });
}

export function formatOnboardingEmail(subject, message, { isPreview = false } = {}) {
  const template = onboardingTemplates.get(subject);
  if (!template) return { subject, message };

  const { title, preview, status, next, accent, background, dateLabel } = template;
  // Older queued messages contain plain text instead of a snapshot.
  let organization;
  if (message.startsWith('{')) {
    try { organization = JSON.parse(message).organization; } catch { /* Render the legacy layout. */ }
  }
  const date = organization?.eventAt ? new Date(organization.eventAt) : null;
  const rows = [
    ['Loại tổ chức', Object.hasOwn(organizationKinds, organization?.kind) ? organizationKinds[organization.kind] : null],
    ['Mã số doanh nghiệp', organization?.registrationNumber],
    ['Mã hồ sơ', organization?.id],
    [dateLabel, date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : null],
  ].filter(([, value]) => typeof value === 'string' && value);
  const name = typeof organization?.name === 'string' ? organization.name : null;
  const summary = rows.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:12px;border:1px solid #e2e8f0;border-radius:10px;background-color:#fff">
    ${rows.map(([label, value]) => `<tr><td style="padding:7px 14px;color:#475569;font-size:14px">${label}<br><strong style="color:#0f172a;font-size:15px;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(value)}</strong></td></tr>`).join('')}
  </table>` : '';
  const footer = 'FinTrust gửi email này để cập nhật hồ sơ đăng ký tổ chức của bạn.';
  const section = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-radius:10px;background-color:${background}">
    <tr><td style="padding:14px 16px;border-left:4px solid ${accent};border-radius:10px;color:${accent}">
      <p style="margin:0;font-size:14px">Trạng thái hồ sơ</p>
      <p style="margin:1px 0 0;font-size:20px;line-height:1.3;font-weight:bold">${status}</p>
    </td></tr>
  </table>
  ${summary}
  <p style="margin:17px 0 0;color:#334155;font-size:16px;line-height:1.6">${next}</p>`;

  return {
    subject: `${isPreview ? `[${previewNotice}] ` : ''}${subject}`,
    message: [isPreview ? previewNotice : null, title, name, preview, [
      `Trạng thái hồ sơ: ${status}`, ...rows.map(([label, value]) => `${label}: ${value}`),
    ].join('\n'), next, footer].filter(Boolean).join('\n\n'),
    html: renderEmail({ title, organizationName: name, preview, section, footer, isPreview }),
  };
}
