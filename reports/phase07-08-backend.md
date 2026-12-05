# Phase 07–08 · Kiểm tra bàn giao Backend

Ngày 2026-12-06. Bản nghiệm thu được đối chiếu trực tiếp tại `fintrust-pr/develop`, HEAD `7e6b4cf361698926133ceff48faa0d6482bf43cc`, cùng diff cục bộ. `scripts/smoke-auth-v02.mjs` có thay đổi chưa commit (blob `1c7d71bebac5d8c4e561e78bd620d1de3ea1d2db`). `services/api/src/disbursements-v02.mjs` chưa được Git theo dõi ở bản đó. Worktree được phép ghi `fintrust-worktree-codex` đang ở `c86bc19`; lượt này dùng nó để lưu báo cáo.

## File và kết quả

Chỉ thêm `reports/phase07-08-backend.md`. Diff Backend có sẵn được giữ nguyên.

- `git -C ../fintrust-pr rev-parse --short HEAD` → `7e6b4cf`. `git -C ../fintrust-pr diff --check -- scripts/smoke-auth-v02.mjs` và `node --check ../fintrust-pr/scripts/smoke-auth-v02.mjs` → exit 0. Đây là kiểm tra tĩnh.
- `scripts/smoke-auth-v02.mjs:422` gọi `.trim()` ngay trên kết quả `sqlAdmin()` trước khi kiểm UUID và đưa ID vào route. UUID có newline ở cuối được loại newline tại đúng điểm từng lỗi.
- Cầu nối Simulator tải và xác nhận PDF bằng phiên Admin rồi lặp riêng bằng phiên ngân hàng, gửi `pdfVersionId` tương ứng trong mỗi quyết định. Đoạn này chuyển URL API tạm và mã gói sang ca `testLiveTempDBNewBorrowerOnboardingAndPayout`.

## Chưa kiểm và blocker

Không chạy lại API smoke vì chưa có lỗi mới từ iOS/Web và lượt này không sửa Backend. Chưa có kết quả Simulator của lượt này, mã hồ sơ hoặc mã biên nhận mới. Cổng nghiệm thu còn chờ iOS chạy lại một ca Simulator trên bản local nêu trên. Nếu lỗi lặp lại, cần tên bước và phản hồi HTTP hoặc assertion đầu tiên để Backend tái hiện đúng ca trên dữ liệu giả.
