# FinTrust Web Report — `fintrust-lending-demo-01` (WEB-01 → WEB-04)

- **Worktree:** `fintrust-worktree-web-lender-floor`
- **Branch:** `feat/lending-demo-web` (baseline `6ee7f27`)
- **Contract:** `lending-demo-api-v1` (đối chiếu `LENDING-DEMO-API.md`, `lending-demo.fixture.json`, `BC-03` ABI `lending-rules-v1` commit `2fb6bf3`, và `BE-02`/`BE-03` commit `9a1f2bc`)
- **Local Demo URL:** `http://127.0.0.1:5184/` (`VITE_FINTRUST_AUTH_MODE=fixture npm --workspace @fintrust/web run dev -- --host 127.0.0.1 --port 5184 --strictPort`)
- **Demo Auth Profile (synthetic):** `user-hd-owner+demo@gmail.com`, `user-hd-staff+demo@gmail.com`, `user-admin+demo@gmail.com`

## 1. Commits đã hoàn thành

| Phase | Commit | Nội dung chính |
|---|---|---|
| WEB-01 | `211bc09` | Trình tạo gói vay 5 bước (`LenderPackagesPanel.tsx`), kỳ vọng (`expectations`), điểm sàn FHS tự nhập/FinTrustAI + panel công thức `FHS-DEMO-5-V1` (Đồng ý / FinTrustAI phân tích), cảnh báo `FHS_SUGGESTION_STALE`, xác nhận cuối, chế độ giải ngân mặc định `MANUAL` + panel xác nhận ủy quyền Contract & Admin (`LENDING-DEMO-POLICY-1`) khi chọn `AUTO`, quản lý sau công bố (xem Policy, ẩn gói `POST /hide`, tạo phiên bản mới, hiển thị `PENDING_POLICY_SYNC`). |
| WEB-02 | `68eb572` | Hàng đợi ngoại lệ Admin TH2 (`CONTRACT_FAIL`) & TH3 (`FLOOR_NOT_MET`) với đầy đủ 11 mã lý do miền (`lendingDemoMeta.ts`), xem PDF kèm nguồn `GEMINI`/`TEMPLATE_FALLBACK`, quyết định có lý do & bàn giao; Lender Owner/Manager thấy `"FinTrust đang phân tích hồ sơ."` (`AnalysisNotice` + `APPLICATION_ANALYZING`, không gọi PDF trước bàn giao); sau bàn giao phân biệt `AUTO` (chỉ theo dõi `BANK_DELEGATION`) và `MANUAL` (Owner/Manager + `LENDER_STAFF` được phân công duyệt thủ công kèm PDF rút gọn cho Staff). |
| WEB-03 | `1a578e3` | Theo dõi giải ngân (`AWAITING_TERMS_ACCEPTANCE`, `PAYOUT_PENDING`, `PAYOUT_UNKNOWN` + nút đối soát, `PAYOUT_FAILED`, `DISBURSED`, `SETTLED`), số tiền giải ngân thực tế, nguồn quyết định (`CONTRACT_AUTOMATION`, `FINTRUST_ADMIN`, `BANK_DELEGATION`, `BANK_MEMBER`), chế độ `AUTO`/`MANUAL`, bảng hoa hồng Admin 50 bps half-up (`accrued`, `received`, `outstanding`, `reversed`), bộ lọc `from` (bao gồm) / `to` (không bao gồm) + lọc tổ chức Admin (`LendingDashboardPanel.tsx`). |
| WEB-04 | `aa26689` | Xuất Excel `.xlsx` (`GET /lender/dashboard.xlsx` cho Owner/Manager, chặn 403 đối với Staff; `GET /admin/dashboard.xlsx` cho Admin khớp bộ lọc hiện hành), giao diện Admin Tạm dừng / Ngừng nhận hồ sơ vay (`POST /admin/organizations/:id/lending-status`) tách biệt trạng thái định danh, xử lý `409 ORGANIZATION_OBLIGATIONS_OPEN` và giữ nguyên quyền đọc gói/khoản vay cũ (`OrganizationReview.tsx`). |

## 2. Routes đã nối

- Lender Portal: `/lender`, `/lender/packages`, `/lender/packages/:packageId`, `/lender/applications`, `/lender/applications/:applicationId`, `/lender/activity`, `/lender/organization`, `/lender/staff`
- Admin Portal: `/admin`, `/admin/review-queue`, `/admin/applications/:applicationId`, `/admin/inbox`, `/admin/organizations`, `/admin/organizations/:orgId`, `/admin/monitoring`

## 3. Phân tách Live API vs Fixture

- **Đã nối hợp đồng Live API (`VITE_FINTRUST_AUTH_MODE=api`):**
  - Toàn bộ HTTP client `v2HttpPhase04Client`, `v2HttpPhase06Client`, và `v2HttpLendingDashboardClient` đã nối đúng đường dẫn, method, header `Authorization` + `Idempotency-Key` và DTO của `lending-demo-api-v1` (WEB-01, WEB-02, WEB-03, WEB-04).
- **Trạng thái thực tế tại thời điểm kiểm tra:**
  - `BE-02` & `BE-03` đã `READY` tại `9a1f2bc` nhưng chưa có tiến trình API live lắng nghe trên `127.0.0.1:4020` tại phiên hiện tại (`curl` trả `connection refused`). Do đó, kiểm thử trình duyệt thực tế được chạy trên chế độ `fixture` chuẩn `lending-demo-api-v1` (gắn nhãn rõ trên UI).
  - `BE-04`, `BE-05`, `BE-06` chưa phát tín hiệu `READY` trong `mes.md` → WEB-03 & WEB-04 dùng fixture adapter chuẩn hợp đồng `lending-demo-api-v1` cho đến khi Backend phát `READY BE-04..06` và bật runtime live.
  - Mốc test chung 1 `applicationId` từ iOS → Admin → Lender đã sẵn sàng trên giao diện WEB-02 ngay khi Backend bật runtime live trên cổng cục bộ.

## 4. Kết quả kiểm thử

- **Typecheck:** `npm run typecheck -w @fintrust/web` → PASS (`0` errors)
- **Unit tests:** `npm run test -w @fintrust/web` → PASS (`22/22` test files, `78/78` tests — gồm 4 file test mới `v2LendingDemoWeb01..04.test.tsx`)
- **Production build:** `npm run build -w @fintrust/web` → PASS (`vite build` 2.46s)
- **Browser QA (Headless Chrome CDP trên `http://127.0.0.1:5184/`):** **12/12 checks PASS**, `0` console exceptions, `0` horizontal overflow ở `390×844`:
  - `reports/gemini-web/screenshots/web01-wizard-formula.png`
  - `reports/gemini-web/screenshots/web02-admin-queue.png`
  - `reports/gemini-web/screenshots/web03-lender-dashboard.png`
  - `reports/gemini-web/screenshots/web03-admin-dashboard.png`
  - `reports/gemini-web/screenshots/web04-admin-org-status.png`

## 5. Bản sửa lượt 2 (`WEB-FIX` · commit `eef5ec5` trên `aff7bb0`)

- **Đối chiếu `READY BE-API-FIX` (`b5fce98`)** tại `lending-demo-http-handoff.md` và `lending-demo.http-samples.json`:
  - Cập nhật `V2RawBackendDashboardResponse`, `normalizeBackendDashboardPayload` và `v2HttpLendingDashboardClient` để đọc trực tiếp `applications` (`total`, `byStatus`), `payouts` (`confirmedCount`, `confirmedVnd`), `loans` (`activeCount`, `settledCount`, `overdueInstallments`, `lateInstallments`), `ledger`/`commission` (50 bps), `autopayFeeVnd`, `organizations`, và `items` từ cùng 1 HTTP response (có fallback an toàn nếu response cũ thiếu `items`/`organizations`).
  - Khởi tạo khoảng ngày mặc định hợp lệ (`from` inclusive, `to` exclusive theo `Asia/Ho_Chi_Minh`) + preset `7 ngày / 30 ngày / 90 ngày` và chặn gửi khi `from >= to`.
  - Xử lý sạch dữ liệu trống (`byStatus: {}`, toàn số `0`, không có `NaN`), xuất Excel `.xlsx` dùng đúng cùng `from`/`to`/`organizationId`, tách rõ nhãn `Live API` vs `Fixture (dữ liệu mô phỏng)`.
  - Siết guard `LenderApplicationsPanel.tsx`: `LENDER_STAFF` chỉ thấy hành động duyệt thủ công khi hồ sơ `MANUAL` đang ở `PENDING_BANK_CONFIRMATION` và đã có `assignedMemberId`; hồ sơ `AUTO` chỉ theo dõi.
- **Kiểm thử sau `WEB-FIX`:**
  - `npm run typecheck -w @fintrust/web`: PASS
  - `npm run test -w @fintrust/web`: PASS (**23/23 files, 83/83 tests**, gồm `v2LendingDemoWebFix.test.tsx` decode trực tiếp sample HTTP thật `adminDashboard` của `b5fce98`, kiểm case rỗng/0, kiểm default `from`/`to` cho dashboard + Excel, và kiểm chặn Staff chưa được phân công).
  - `npm run build -w @fintrust/web`: PASS (2.07s)
  - Headless Chrome CDP (`http://127.0.0.1:5184/`): **12/12 checks PASS**, 0 lỗi console, 0 tràn ngang 390px.
- **Phần chưa chạy live:** Hiện chưa có runtime Backend live lắng nghe trên `127.0.0.1:4020`, chưa có `READY BE-FIX` (sửa `bankDecide` cho Staff trên server), và chưa có `applicationId` live từ iOS cho mốc test chung. Khi Backend bật runtime live + `READY BE-FIX`, chỉ cần chạy Web ở `VITE_FINTRUST_AUTH_MODE=api` để kiểm E2E live trên cùng `applicationId`.

## 6. Triển khai & Kiểm thử Live `AUTO-01` (commit `e3a8def` trên `1ab6bb6`)

- **Phạm vi đã hoàn thành (`apps/web/`):**
  - Component [AutoDisbursementProgress.tsx](../../apps/web/src/components/AutoDisbursementProgress.tsx): hiển thị `"FinTrust tự động duyệt"` khi `CONTRACT_PASS` / `CONTRACT_AUTOMATION`, nguồn quyết định `Contract (CONTRACT_AUTOMATION)`, nhãn chế độ `"Giải ngân tự động"`, thanh tiến trình 5 bước (`Đang phân tích` → `FinTrust tự động duyệt` → `Chờ người vay chấp thuận` → `Đang giải ngân` / `Đang đối soát` → `Đã giải ngân` / `Giải ngân thất bại`), card kết quả giải ngân thành công bền vững và lịch sử sự kiện nghiệp vụ đọc lại từ server + `/api/v2/inbox`.
  - [LenderApplicationsPanel.tsx](../../apps/web/src/pages/portal/LenderApplicationsPanel.tsx) & [V2InboxPanel.tsx](../../apps/web/src/pages/portal/V2InboxPanel.tsx): Owner/Manager thấy hồ sơ đang phân tích cả ở hộp thông báo lẫn danh sách hồ sơ, bấm mở đúng `applicationId`, chặn gọi/mở báo cáo PDF trước khi FinTrust chuyển giao; ẩn hoàn toàn nút duyệt tay & phân công Staff đối với hồ sơ `AUTO`; `LENDER_STAFF` không nhận hồ sơ `AUTO` vào danh sách duyệt tay.
  - [AdminApplicationsPanel.tsx](../../apps/web/src/pages/portal/AdminApplicationsPanel.tsx): loại hồ sơ `CONTRACT_PASS` khỏi hàng chờ xét ngoại lệ `/admin/review-queue`; Admin theo dõi đầy đủ kết quả, tiến trình và hoa hồng 50 bps tại `/admin/monitoring` & `/admin/applications/:id`.
- **Kiểm thử Live trên trình duyệt Chrome (CDP) kết nối API PostgreSQL thật (`http://127.0.0.1:5185/` → `http://127.0.0.1:4020/api/v2/`):**
  - `applicationId` live do iOS nộp: `bc8e271b-45b5-4336-8406-bb9b64b3b066`
  - **12/12 LIVE checks PASS** (`0` lỗi console):
    - Lender Owner: Live Dashboard (`Live API`, không `NaN`), Inbox chứa `bc8e271b-45b5-4336-8406-bb9b64b3b066` và giữ nguyên sau `Page.reload()`, Danh sách hồ sơ chứa đúng mã, Chi tiết hiển thị `pre-handoff AnalysisNotice` (`"FinTrust đang phân tích hồ sơ."`, không có nút xem PDF).
    - Platform Admin: Hàng chờ xét ngoại lệ chứa `bc8e271b-45b5-4336-8406-bb9b64b3b066` (loại `CONTRACT_PASS`), Chi tiết hiển thị tiến trình & đối chiếu điểm sàn, Màn theo dõi `/admin/monitoring` hiển thị `Live API` & hoa hồng 50 bps.
    - Lender Staff: Danh sách hồ sơ không chứa hồ sơ `Giải ngân tự động`.
  - Ảnh chụp live: `reports/gemini-web/screenshots/auto01-live-*.png` (6 ảnh).
- **Kiểm thử tự động:** `typecheck` PASS, `vitest` **24/24 file (86/86 test)** PASS, `vite build` PASS.
- **Lưu ý phối hợp:** `READY AUTO-01-API` chưa có trong `mes.md` tại thời điểm chạy; hồ sơ live hiện có từ iOS (`bc8e271b-45b5-4336-8406-bb9b64b3b066`) là ca điểm 32 (TH3 chờ Admin) nên luồng `AUTO` `CONTRACT_PASS` → `DISBURSED` đã được kiểm bằng unit test (`v2Auto01.test.tsx`) và sẵn sàng đối chiếu live ngay khi Backend/iOS nộp 1 ca `AUTO` `CONTRACT_PASS` trên runtime `4020`.
