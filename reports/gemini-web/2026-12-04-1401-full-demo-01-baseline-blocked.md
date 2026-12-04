# Báo cáo kiểm tra baseline & trạng thái BLOCKED — Run `fintrust-full-demo-01` (Web)

- **Ngày giờ (UTC+7):** 2026-12-04 14:01
- **Run ID:** `fintrust-full-demo-01`
- **Worktree:** `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini`
- **Nhánh & HEAD hiện tại:** `feat/demo-gemini` tại `5593727d513fb7845c205b1127b4206fedd5a8bc` (`5593727`)
- **Baseline tích hợp yêu cầu:** `develop` tại `c76c815a6661d1221140f9d74b82e5f601b54da6` (`c76c815`)
- **Trạng thái hiện tại:** `BLOCKED` (chưa có baseline đồng bộ an toàn để ghi code mới) / `WAITING`
- **Contract version tham chiếu:** `loan-demo-v1` (theo `docs/08-FULL-LOAN-DEMO-PLAN.md` và `fintrust-coordination/mes.md`)

## 1. Kiểm tra Git Status & Lý do chưa đồng bộ an toàn tới `c76c815`

- `HEAD` hiện ở `5593727`, chậm 4 commit so với `develop` (`c76c815`: gồm `d40457c`, `422255b`, `ad39500`, `c76c815`).
- Trong working tree đang có sẵn **18 file thay đổi cục bộ chưa commit** từ đợt trước (giữ nguyên hoàn toàn, không stash/reset/ghi đè):
  - **8 file modified:**
    - `apps/web/src/App.tsx`
    - `apps/web/src/context/CompareContext.tsx`
    - `apps/web/src/layouts/PublicLayout.tsx`
    - `apps/web/src/pages/public/MarketplacePage.tsx`
    - `apps/web/src/services/__tests__/apiClient.test.ts`
    - `apps/web/src/services/apiClient.ts`
    - `apps/web/src/types/contracts.ts`
    - `reports/gemini-web/2026-12-03-1701-lender-application-detail.md`
  - **10 file untracked (trước khi tạo report này):**
    - `apps/web/src/pages/admin/AdminMonitoringPage.tsx`
    - `apps/web/src/pages/lender/LenderActivityPage.tsx`
    - `apps/web/src/pages/lender/LenderStaffPage.tsx`
    - `apps/web/src/pages/public/ComparePackagesPage.tsx`
    - `apps/web/src/pages/public/LenderDirectoryPage.tsx`
    - `apps/web/src/pages/public/LenderPublicDetailPage.tsx`
    - `apps/web/src/services/__tests__/p1ApiClient.test.ts`
    - `apps/web/src/utils/__tests__/compare.test.ts`
    - `apps/web/src/utils/compare.ts`
    - `reports/gemini-web/2026-12-04-1058-web-p1-remaining-screens.md`
- **Kết quả đối chiếu với `c76c815`:**
  - Phần lớn các file P1 cục bộ (`CompareContext.tsx`, `PublicLayout.tsx`, `MarketplacePage.tsx`, `contracts.ts`, `AdminMonitoringPage.tsx`, `ComparePackagesPage.tsx`, `LenderDirectoryPage.tsx`, `LenderPublicDetailPage.tsx`, `p1ApiClient.test.ts`, `compare.test.ts`, `compare.ts`, `2026-12-04-1058-web-p1-remaining-screens.md`) đã nằm trong commit `ad39500` trên `develop` (`c76c815`).
  - `apps/web/src/services/apiClient.ts` và `apps/web/src/App.tsx` có khác biệt giữa diff cục bộ và `c76c815` (`c76c815` có phần `assignApplication` / `updateProgress` / `getApplicationAssignees` từ `d40457c`, còn diff cục bộ gắn thêm route `LenderStaffPage` và `LenderActivityPage` vào `App.tsx`).
  - Hai file `LenderStaffPage.tsx` và `LenderActivityPage.tsx` chỉ có ở working tree hiện tại (chưa có trong `c76c815`).
- **Kết luận đồng bộ:** Không thể chạy `git merge --ff-only develop` hoặc `git switch --detach c76c815` an toàn mà không đụng độ hoặc ghi đè 14+ file đang có trong diff cục bộ. Theo `FULL-DEMO-RUN.md` (*"Giữ diff từ đợt trước và báo nếu chưa có baseline phù hợp để ghi code"*), phiên Web chưa sửa code `apps/web/` để tránh phát sinh xung đột với `d40457c`, `422255b` và `ad39500`.

## 2. Kiểm tra điều phối & Danh sách phần bị `BLOCKED` (Phase 01–15)

- Kiểm tra `../fintrust-coordination/events/`: hiện chỉ có `codex-access-check.json` (`"phaseStarted": false`), chưa có event `READY` nào cho `BE-01` đến `BE-12`.
- Trạng thái phụ thuộc của phần Web theo `docs/08-FULL-LOAN-DEMO-PLAN.md`:
  - **Toàn bộ Phase Web 01–15:** Bị chặn trước hết bởi **chưa đồng bộ được baseline `develop` `c76c815`** (giữ diff đợt P1 đang có) — cần **Leader** chốt/hợp nhất phần diff cục bộ (`LenderStaffPage.tsx`, `LenderActivityPage.tsx`, `App.tsx`) và đồng bộ nhánh `feat/demo-gemini` lên `c76c815` (cũng lưu ý trên `c76c815` đã có sẵn API Staff P1 tại commit `422255b` dùng cho phần P1 cũ trước auth mới).
  - **Các mốc Backend còn thiếu (`BLOCKED` theo `BE-*`, contract version `loan-demo-v1`):**
    - **Phase 01–05:** `BE-01` (Auth & đăng ký/đăng nhập công ty), `BE-02` (Onboarding tổ chức & Admin kích hoạt), `BE-03` (Membership/Staff chuẩn hóa trên auth mới), `BE-04` (Gói vay & danh mục công khai trên auth mới).
    - **Phase 06–09:** `BE-05`, `BE-06`, `BE-07`, `BE-08` (trạng thái xác minh ID demo, consent/link ngân hàng, điểm tổng/điểm thành phần & DTO phân quyền, nộp hồ sơ khóa snapshot & tài khoản nhận tiền).
    - **Phase 10–11:** `BE-07`, `BE-09`, `BE-10` (một báo cáo AI demo có phiên bản gửi song song Admin FinTrust và ngân hàng; hàng đợi hồ sơ chờ Admin; quyền đọc báo cáo chỉ đọc phía ngân hàng, không có nút duyệt khoản vay).
    - **Phase 12:** `BE-10`, `BE-11` (thao tác Admin FinTrust: Duyệt / Từ chối / Yêu cầu bổ sung kèm lý do).
    - **Phase 13:** `BE-11`, `BE-12` (hai nút `Đồng ý giải ngân mô phỏng` và `Từ chối giải ngân` cho ngân hàng khi Admin FinTrust đã duyệt và người dùng có quyền).
    - **Phase 14–15:** Chờ hoàn tất API/iOS để chạy regression và đối chiếu cùng mã hồ sơ xuyên suốt.

## 3. Kiểm tra đã chạy trên worktree hiện tại (không sửa code)

| Lệnh (`apps/web/`) | Kết quả | Chi tiết |
|---|---|---|
| `npm run typecheck` (`tsc -b --noEmit`) | Đạt (exit 0) | Không có lỗi TypeScript |
| `npm run lint` (`eslint .`) | Đạt (exit 0) | Không có lỗi ESLint |
| `npm run test` (`vitest run`) | Đạt (5 files, 15/15 tests) | `compare.test.ts` (2), `p1ApiClient.test.ts` (2), `apiClient.test.ts` (1), `estimator.test.ts` (6), `previewStore.test.ts` (4) |

*(Chưa có mục **Cách test** mới cho `fintrust-full-demo-01` vì chưa triển khai giao diện mới trong phiên này.)*

## 4. Điều kiện cần để tiếp tục

1. **Leader** xử lý phần diff P1 còn mở trong `fintrust-worktree-gemini` và đưa nhánh/worktree về baseline sạch tại `develop` (`c76c815`) hoặc xác nhận phương án giữ/hợp nhất diff trước khi Web ghi code mới.
2. **Codex Backend** bàn giao các checkpoint `BE-01`..`BE-12` (tối thiểu `BE-01`..`BE-04` cho phần auth/onboarding/gói vay, hoặc cho phép Web dựng UI độc lập bằng fixture ngay sau khi baseline `c76c815` đã sạch).
3. Giữ nguyên trạng thái `WAITING` (chưa ghi `DONE`).

