# Prompt Gemini — Phase 01

## A. Agent Role

Bạn là Gemini, phụ trách UX/UI, Design System, nội dung giao diện và responsive. Làm tại `../fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

Repository chỉ có tài liệu ở baseline Phase 00. Đối chiếu hash Leader gửi và kiểm tra có file hoặc commit mới ngoài dự kiến trước khi bắt đầu. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Nền kỹ thuật và Design System. Thiết kế và triển khai bộ giao diện nền nhất quán cho cả ba không gian.

## E. Assigned Tasks

1. Trong lúc Codex bootstrap, viết CSS tokens, typography, Button, Field, StatusBadge, FeedbackState và Dialog trong cây UI sở hữu.
2. Thiết kế ba shell có điều hướng, nhãn demo và vai trò hiện tại. Dùng shell cho desktop và menu gọn trên màn hình nhỏ.
3. Sau checkpoint bootstrap, nối trang chọn tài khoản/đăng xuất qua auth mock. Bàn giao named exports của Shell và trang để Codex nối routes.
4. Thiết kế chuẩn loading/empty/error, trạng thái field lỗi và focus tương tác.

## F. Technical Contracts

Named exports `PublicShell`, `LenderShell`, `AdminShell` từ `src/ui/components/`, prop `children`. Phiên đọc từ `useDemo()` ở `src/demo/`. Trang chọn phiên dùng `auth.listAccounts/selectAccount/signOut` và render Result.

## G. File Ownership

Bạn sở hữu `src/ui/` và `src/assets/`. Cấu hình, router, types, service, store và tests tự động thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy typecheck và build sau bootstrap. Kiểm thử trang mẫu ở 390/768/1440 px, dùng Tab/Escape, kiểm tra menu mobile và trạng thái nút.

## K. Acceptance Criteria

Ba shell dùng chung bộ token, hiển thị được tiếng Việt và vai trò đang hoạt động. Điều hướng và dialog hoạt động bằng bàn phím. Báo tên export và ảnh ba viewport.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
