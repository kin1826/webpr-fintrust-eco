# Prompt Codex — Phase 02

## A. Agent Role

Bạn là Codex, phụ trách kiến trúc, dịch vụ, phân quyền và tích hợp kỹ thuật. Làm tại `../fintrust-worktree-codex` trên nhánh `feat/demo-codex`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

Phase 01 phải có hash tích hợp, provider, scripts và báo cáo nghiệm thu. Kiểm tra API stub trong facade và UI shell trước khi nối. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Luồng chính duyệt tổ chức, công bố và Marketplace. Hiện thực quy tắc xuyên Public, Lender và Admin trên một store.

## E. Assigned Tasks

1. Xây seed theo hợp đồng, persistence có schema/revision, khôi phục dữ liệu hỏng và reset. Đảm bảo ghi lưu trữ thành công rồi mới phát snapshot mới.
2. Hiện thực submit tổ chức và verify/reject/suspend/reactivate của Admin. Kiểm quyền org và trạng thái trước mỗi lệnh.
3. Hiện thực tạo, sửa, công bố, tạm dừng, mở lại và đóng gói. Dùng clock giả lập kiểm thử biên expiresAt và một hàm visibility cho mọi Public DTO.
4. Hiện thực query/search/filter/sort, estimator và audit mutation. Bàn giao checkpoint service, sau đó nối các page P0 do Gemini xuất.

## F. Technical Contracts

Service nhóm `auth`, `demo`, `public`, tổ chức và gói của `lender`, tổ chức của `admin`. Dùng bps, VND, tháng, `Result` và DTO public. Giữ đúng các trạng thái và error code từ hợp đồng v1.

## G. File Ownership

Bạn sở hữu `src/contracts/`, `src/domain/`, `src/demo/`, `src/app/`, `src/main.tsx`, cấu hình root/lockfile và `tests/`. `src/ui/` và `src/assets/` thuộc Gemini. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy scripts chung và unit cho T01, T04–T10. Thử sai scope, lỗi lưu trữ và mốc EXPIRED. Chạy lại T02/T03 sau khi nối UI.

## K. Acceptance Criteria

Tổ chức pending chỉ soạn nháp, duyệt xong mới công bố. Public nhìn thấy đúng một nguồn và ẩn đúng sau khi khóa/pause/close/expiry. Reload và reset hợp lệ.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
