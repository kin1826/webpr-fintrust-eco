# Prompt Gemini — Phase 04

## A. Agent Role

Bạn là Gemini, phụ trách UX/UI, Design System, nội dung giao diện và responsive. Làm tại `../fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

P0/P1 đã tích hợp. Nhận commit Phase 03, danh sách lỗi cần tái kiểm tra và bằng chứng trước khi sửa. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Nghiệm thu và chạy thử demo. Hoàn thiện chất lượng hiển thị và diễn tập từ trạng thái seed.

## E. Assigned Tasks

1. Rà mọi màn hình P0 và P1 tiêu biểu ở 390/768/1440 px. Sửa tràn, focus, thứ tự tab, kích thước vùng bấm và thông báo lỗi.
2. Chạy tay kịch bản A, B, C. Kiểm nhãn dữ liệu giả lập, format VND, app-guide và chứng cứ SIM. Kiểm loading/empty/error ở các màn hình đã định.
3. Sửa UI, copy và stylesheet trong khu vực sở hữu. Gửi ảnh/phân giải và bước tái hiện nếu lỗi thuộc kỹ thuật.

## F. Technical Contracts

Giữ skeleton routes và DTO hiện có. Dùng test case T01–T18 làm chuẩn, đặc biệt T15/T17/T18. Nếu thay text dùng trong test, báo Codex trước khi đổi.

## G. File Ownership

Bạn sở hữu `src/ui/` và `src/assets/`. Cấu hình, router, types, service, store và tests tự động thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy typecheck/lint/build, kiểm tra ba viewport, điều hướng bằng bàn phím, thực hiện reset trước và sau một vòng chạy demo.

## K. Acceptance Criteria

Route và tương tác chính được kiểm trên bản tích hợp. Gửi screenshot ba viewport và danh sách màn hình/trường hợp đã xác minh.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
