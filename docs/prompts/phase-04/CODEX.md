# Prompt Codex — Phase 04

## A. Agent Role

Bạn là Codex, phụ trách kiến trúc, dịch vụ, phân quyền và tích hợp kỹ thuật. Làm tại `../fintrust-worktree-codex` trên nhánh `feat/demo-codex`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

P0/P1 đã tích hợp. Nhận commit Phase 03, danh sách lỗi cần tái kiểm tra và bằng chứng trước khi sửa. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Nghiệm thu và chạy thử demo. Xác minh bản demo từ install sạch và hoàn thiện hồi quy trọng yếu.

## E. Assigned Tasks

1. Kiểm npm ci, chạy typecheck/lint/unit/build. Thêm Playwright và lệnh test:e2e cho các luồng có rủi ro đã chọn trong test plan.
2. Tự động hóa luồng duyệt → publish → Public, reload/reset và chặn Staff/cross-org. Giữ test dựa vào seed và đi qua giao diện hoặc service đúng mức.
3. Sửa lỗi logic, storage, RBAC trong phạm vi sở hữu. Lặp test sau merge UI và ghi commit đã xác minh.

## F. Technical Contracts

Giữ hợp đồng v1. Nếu cần test locator mới, trao đổi với Gemini bằng tên label/role trước. Cấu hình test và lockfile thuộc Codex.

## G. File Ownership

Bạn sở hữu `src/contracts/`, `src/domain/`, `src/demo/`, `src/app/`, `src/main.tsx`, cấu hình root/lockfile và `tests/`. `src/ui/` và `src/assets/` thuộc Gemini. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy tất cả scripts chung và test:e2e. Ghi kết quả từng hành trình, lần chạy sạch và trạng thái khi reload/reset.

## K. Acceptance Criteria

Full gate qua ở commit tích hợp hoặc có blocker tái hiện cụ thể. Hai kịch bản quyền và công bố được tự động hóa theo phạm vi tối thiểu.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
