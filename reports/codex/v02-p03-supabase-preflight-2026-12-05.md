# Phase 03 · Supabase trước khi áp dụng

Worktree `fintrust-worktree-codex`, HEAD `c86bc19`. Contract `fintrust-v0.2-auth.1`. [Report Phase 03](v02-p03-2026-12-05.md) · [OpenAPI](../../packages/contracts/v0.2/openapi.yaml).

## Project cần Bằng xác nhận

URL Auth và định danh trong URL PostgreSQL pooler của `../fintrust-pr/.env` cùng trỏ về `nzvzkjerttdafymokdpu`. Tài liệu của đội chưa cung cấp project ref độc lập để xác nhận đây là đích Bằng định dùng. Đối chiếu ref với [project trong Dashboard](https://supabase.com/dashboard/project/nzvzkjerttdafymokdpu) trước khi ghi.

GET Auth settings trả HTTP 200, Email bật, signup mở, auto-confirm tắt. Hai URL DB dành riêng cho runtime và provisioner còn trống. Số liệu catalog ở report Phase 03 là 0 Auth user, 0 bảng public, chưa có schema fintrust hoặc lịch sử migration ứng dụng. Lần kiểm lại có xác minh TLS dừng ở `SELF_SIGNED_CERT_IN_CHAIN`, nên số liệu catalog vẫn là từ lần trước. Cần CA đáng tin cậy của DB hoặc pooler đã chọn trước khi kiểm lại.

## Dry-run

```sh
FINTRUST_SUPABASE_DB_CA=/path/to/verified-ca.pem \
  node scripts/preflight-supabase-v02.mjs ../fintrust-pr/.env nzvzkjerttdafymokdpu
```

Script đối chiếu ref ở cả hai URL, đọc Auth settings, rồi đọc catalog và lịch sử migration trong một transaction `READ ONLY`. Nếu DB dùng chứng chỉ đã được Node tin cậy thì có thể bỏ biến CA. Danh sách dưới đây là kế hoạch từ worktree và lịch sử kiểm kê trước. Supabase CLI chưa được cài trên máy này.

| Thứ tự | Thay đổi |
|---|---|
| Trước migration | Bootstrap role `fintrust_migrator`, `fintrust_runtime` và `fintrust_provisioner` bằng DB admin |
| 202612040001 | Tạo schema riêng và catalog danh tính |
| 202612040002 | Thêm bảng và ràng buộc nghiệp vụ khoản vay |
| 202612040003 | Cấp quyền runtime theo schema và bảng |
| 202612040004 | Lưu digest phiên và cấp binder fixture cho provisioner |
| Seed | Nạp 10 fixture và 5 tổ chức với marker `v02-demo-01` |

Đã chạy lại trên PostgreSQL 17.4 tạm. Cả bốn migration, seed hai lần và restart đều PASS. Smoke API với Auth giả lập PASS cho đăng ký, đăng nhập, logout, token cũ bị từ chối và đăng nhập lại sau restart. Đây là bằng chứng local.

## Cấu hình cần duyệt

1. Xác nhận project ref. Trước khi áp dụng, kiểm kê lại với CA đúng và đối chiếu lịch sử. Nếu schema hoặc lịch sử khác report, đối chiếu các migration đã chạy trước khi ghi. Sau khi bootstrap, dùng CLI dry-run để kiểm tra chính xác danh sách sẽ áp, rồi áp migration và seed có version. [Tài liệu Supabase về migration](https://supabase.com/docs/guides/deployment/database-migrations).
2. Đặt thông tin kết nối riêng cho `fintrust_migrator`, `fintrust_runtime` và `fintrust_provisioner`. Chỉ bật LOGIN cho role runtime hoặc provisioner khi đã đặt mật khẩu riêng. Kiểm tra startup bằng runtime và kiểm tra quyền binder bằng provisioner. [SQL bootstrap](../../supabase/bootstrap_demo_roles.sql).
3. Trong Dashboard của project đã duyệt, mở Authentication → Sign In / Providers. Giữ Email và Allow new users to sign up bật, tắt Confirm Email để demo đăng ký rồi đăng nhập ngay. Supabase sẽ coi email đã xác nhận. FinTrust vẫn trả `emailVerified=false`. Có thể kiểm lại bằng Auth settings, kỳ vọng `mailer_autoconfirm=true`. [Tài liệu cấu hình Auth](https://supabase.com/docs/guides/auth/general-configuration).
4. Dùng Gmail do đội kiểm soát cho cả tài khoản smoke và fixture provision. Mười mapping hiện hữu chưa có bằng chứng đội kiểm soát. Bước provision chỉ chạy với mapping đã được xác nhận.
5. Sau khi áp dụng, chạy API và kiểm đăng ký 201, đăng nhập 200, session 200, logout 200, token cũ bị từ chối 401 và đăng nhập 200 sau restart. Base URL dự kiến cho Web và iOS Simulator cùng máy là `http://127.0.0.1:4020/api/v2`. Thiết bị iOS vật lý cần địa chỉ có thể kết nối từ thiết bị vì API đang bind loopback. Báo READY sau khi kiểm thử hosted đạt.

Trạng thái hiện tại là chờ Bằng duyệt đích và cấu hình Auth. Project mới được đọc trong lượt này.
