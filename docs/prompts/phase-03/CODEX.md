# Prompt Codex — Phase 03

## A. Agent Role

Bạn là Codex, phụ trách kiến trúc, dịch vụ, phân quyền và tích hợp kỹ thuật. Làm tại `../fintrust-worktree-codex` trên nhánh `feat/demo-codex`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

Phase 02 phải có kịch bản A đã qua nghiệm thu, hợp đồng v1 và seed dùng được. Kiểm tra báo cáo lỗi tồn và baseline trước khi tiếp tục. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Nhân viên, hồ sơ, so sánh và giám sát. Bổ sung service P1 và khép kín kiểm tra RBAC theo tổ chức, phân công và phiên.

## E. Assigned Tasks

1. Hiện thực invite/accept/setRole/revoke, kiểm email demo, membership và lời mời trùng. Rà lại selectAccount và cập nhật quyền khi membership đổi.
2. Làm query hồ sơ, detail gồm assessment/chứng cứ, phân công Staff active và workProgress. Bảo toàn termsSnapshot. Bỏ phân công khi quyền không còn hợp lệ.
3. Hiện thực listLoans, repayments, notifications và admin monitoring qua DTO giới hạn. Filter audit theo tổ chức/hành động. Hoàn tất query tổ chức công khai cho danh bạ.
4. Bổ sung fixture và test trạng thái cho P1. Bàn giao method chạy được rồi nối route Codex sở hữu.

## F. Technical Contracts

Giữ dữ liệu `ApplicationDetail`, `RepaymentView`, `DemoAccount`, và mã chứng cứ `SIM-*`. Admin monitoring đọc metadata. Tiến độ nội bộ độc lập với trạng thái hồ sơ. Bám ma trận quyền và quy tắc trong hợp đồng.

## G. File Ownership

Bạn sở hữu `src/contracts/`, `src/domain/`, `src/demo/`, `src/app/`, `src/main.tsx`, cấu hình root/lockfile và `tests/`. `src/ui/` và `src/assets/` thuộc Gemini. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy scripts chung, T11–T14 với hai tổ chức, staff được giao/chưa giao, quyền bị thu hồi, kết quả thiếu FHS và snapshot bất biến.

## K. Acceptance Criteria

Luồng mời/phân công/đổi quyền/thu hồi chạy nhất quán. Staff và Admin chỉ đọc phạm vi được giao. Dữ liệu demo chứa các trường hợp cần cho B và C.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
