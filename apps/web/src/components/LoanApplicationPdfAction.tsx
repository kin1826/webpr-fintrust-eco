import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from './Button';
import { v2Phase06Client } from '../services/v2Phase06Client';
import type { V2ReviewScope } from '../types/v2Phase06';

interface LoanApplicationPdfActionProps {
  scope: V2ReviewScope;
  applicationId: string;
}

export function LoanApplicationPdfAction({
  scope,
  applicationId,
}: LoanApplicationPdfActionProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    const result = await v2Phase06Client.loanApplications.fetchPdf(
      scope,
      applicationId,
    );
    if (!result.ok) {
      setError(
        result.error.code === 'NOT_FOUND'
          ? 'Không tìm thấy Hồ sơ đề nghị vay. Hồ sơ cũ có thể chưa có bản lưu hoặc tài khoản hiện tại không đủ quyền truy cập.'
          : result.error.message,
      );
      setLoading(false);
      return;
    }

    try {
      const url = URL.createObjectURL(result.data.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.data.filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Trình duyệt không thể tạo tệp PDF. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ft-stack-xs" style={{ alignItems: 'flex-start' }}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={loading}
        onClick={() => void handleDownload()}
      >
        <Download size={15} aria-hidden="true" />
        {loading ? 'Đang tải hồ sơ...' : 'Tải Hồ sơ đề nghị vay'}
      </Button>
      {error && (
        <div
          className="ft-alert ft-alert-warning"
          role="alert"
          style={{ maxWidth: 'min(100%, 520px)', margin: 0 }}
        >
          <span>{error}</span>
          <button
            type="button"
            className="ft-btn ft-btn-ghost ft-btn-sm"
            disabled={loading}
            onClick={() => void handleDownload()}
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
