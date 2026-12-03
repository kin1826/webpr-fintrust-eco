# Prompt Gemini — Phase 02

## A. Agent Role

Bạn là Gemini, phụ trách UX/UI, Design System, nội dung giao diện và responsive. Làm tại `../fintrust-worktree-gemini` trên nhánh `feat/demo-gemini`.

## B. Project Context

FinTrust v0.1 là một web app trình diễn với Public Website, Lender Portal và Admin Portal, chia sẻ một nguồn dữ liệu giả lập. Người vay chỉ tra cứu công khai và đi tới hướng dẫn mở ứng dụng. Mọi thao tác nhân sự, tài chính và bằng chứng trong demo đều mô phỏng.

## C. Current State

Phase 01 phải có hash tích hợp, provider, scripts và báo cáo nghiệm thu. Kiểm tra API stub trong facade và UI shell trước khi nối. Đọc `README.md`, `docs/02-SCREENS-UX.md`, `docs/03-ARCHITECTURE.md`, `docs/04-DATA-CONTRACT.md`, `docs/05-DELIVERY-PLAN.md`, `docs/06-GIT-WORKFLOW.md` và `docs/07-TEST-AND-DEMO.md`.

## D. Phase Objective

Luồng chính duyệt tổ chức, công bố và Marketplace. Dựng các trang P0 đủ để trình diễn trọn luồng qua ba không gian.

## E. Assigned Tasks

1. Làm Home, Marketplace, detail, estimator và app-guide. Ít nhất có search, bộ lọc, sort và link từ gói về tổ chức khi trang tương ứng đã sẵn sàng.
2. Làm Lender dashboard, hồ sơ tổ chức, danh sách gói, form thêm/sửa và nhóm hành động theo trạng thái. Thêm xác nhận cho đóng gói.
3. Làm Admin dashboard, hàng đợi và detail xác minh với hành động duyệt/từ chối/khóa/mở lại.
4. Nối reset có xác nhận. Giữ UI form khi service lỗi, phân biệt empty và lỗi. Chuyển ngữ cảnh gói qua app-guide.

## F. Technical Contracts

Dùng `useDemo` và DTO Public, tổ chức, gói. Format vi-VN, nhập lãi suất hiển thị theo %/năm và chuyển sang bps ở biên form. Tra route trong sitemap. Trong khi chờ checkpoint chỉ dùng props để dựng trạng thái UI.

## G. File Ownership

Bạn sở hữu `src/ui/` và `src/assets/`. Cấu hình, router, types, service, store và tests tự động thuộc Codex. Tài liệu thuộc Leader. Đề xuất thay đổi hợp đồng qua Leader kèm method, lý do và ảnh hưởng trước khi sửa. Trường hợp cần dependency mới, báo phạm vi và mục đích.

## H. Constraints

Dùng seed tổng hợp, dữ liệu tiếng Việt và đúng phạm vi phase. Giữ một nguồn dữ liệu qua service. Mobile App, xác thực thật, backend, thanh toán và blockchain thật nằm ngoài bản demo. Giữ việc của worker còn lại và không merge vào nhánh tích hợp. Không dùng thông tin thật hay secret.

## I. Execution Process

Kiểm tra `git status --short --branch`, `git rev-parse --show-toplevel` và `git rev-parse HEAD`. Đối chiếu baseline, viết kế hoạch ngắn, triển khai task, kiểm tra và sửa lỗi trong quyền file. Commit phần việc với thông điệp rõ. Nếu không có baseline hoặc contract cần đổi, báo Leader phần phụ thuộc và tiếp tục các phần độc lập. Bàn giao commit để Leader kiểm tra và tích hợp.

## J. Testing

Chạy build/typecheck, kiểm tra T02–T04, T06–T10 và T15/T17 trên bản đã nối; kiểm tra 390/768/1440 px, thông báo validation và menu.

## K. Acceptance Criteria

Kịch bản A chạy được với dịch vụ thật trong prototype. CTA mở hướng dẫn, trạng thái bị chặn rõ ràng, URL công khai phản ánh ngay thay đổi đã lưu.

## L. Final Report

Ghi việc đã làm, file tạo/sửa, quyết định và giả định, các lệnh đã chạy cùng kết quả, tình huống chưa xác minh, lỗi tồn, điểm cần nối của worker khác và commit hash. Nếu có ảnh hoặc video kiểm thử, ghi kèm màn hình và viewport. Giữ báo cáo đủ để Leader lặp lại.
