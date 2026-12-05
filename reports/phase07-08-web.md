# Báo cáo nghiệm thu Web Phase 07–08 (Dialog PDF nổi, Quyết định ngân hàng & Biên nhận giải ngân)

- **Ngày/giờ cập nhật:** 2026-12-06 02:25 (+07:00)
- **Worktree:** `fintrust-worktree-gemini` (giữ nguyên toàn bộ diff cũ, chỉ sửa trong `apps/web/`, không push/deploy)
- **Mốc nghiệm thu:** `fintrust-pr/develop` cục bộ (HEAD `7e6b4cf` kèm bản popup `<dialog>` ở diff chưa commit)
- **API thật kiểm thử:** `http://127.0.0.1:4421/api/v2` qua Vite dev proxy `http://127.0.0.1:5176/api/v2`
- **Mã hồ sơ kiểm thử:** `fc37641b-9712-50e2-8f4c-e688e95a227a` (`30.000.000 ₫`, tổ chức `Hải Đăng Demo`)
- **PDF Version ID:** `a4d2c91b-915f-474e-9e8f-b63e835a4b0e`

---

## 1. File đã sửa (trong `apps/web/`)

1. `apps/web/src/components/ReportPdfPanel.tsx`:
   - Đồng bộ bản popup dialog nổi `<dialog className="ft-report-dialog">` (`showModal()`, `onCancel`, `requestIdRef` chống race/tải lặp, thanh thao tác dính cuối `.ft-report-dialog-actions`, kiểm `Boolean(pdfUrl)` trước khi mở nút **Đánh dấu đã xem**).
2. `apps/web/src/styles/global.css`:
   - Bổ sung style `.ft-report-dialog`, `::backdrop`, `.ft-report-dialog-header`, `.ft-report-dialog-body`, `.ft-report-dialog-actions` khớp `fintrust-pr/develop`.
3. `apps/web/src/pages/portal/LenderApplicationsPanel.tsx`:
   - Nút **Xem báo cáo** dùng `aria-haspopup="dialog"` + `setReportPanelOpen(true)` và truyền callback ổn định **`onReportUpdated={setReport}`** (loại bỏ hoàn toàn inline arrow `(updated) => setReport(updated)` gây chạy lặp effect tải PDF).
   - Giữ khu vực **Quyết định của ngân hàng** (khóa ô lý do và nút **Đồng ý giải ngân** / **Từ chối giải ngân** trước khi chính tài khoản hiện tại có `report.viewedAt`) và khu vực **Biên nhận giải ngân mô phỏng** khi `status === 'DISBURSED'`.
4. `apps/web/src/pages/portal/AdminApplicationsPanel.tsx`:
   - Đồng bộ nút **Xem báo cáo** (`aria-haspopup="dialog"`, `setReportPanelOpen(true)`) và callback ổn định **`onReportUpdated={setReport}`**.
5. `apps/web/src/services/v2Phase06Client.ts`:
   - Giữ nguyên contract `lender.decide` (`POST /api/v2/lender/applications/:id/decision` + `Idempotency-Key`) và `lender.getReceipt` (`GET /api/v2/lender/applications/:id/receipt`).
6. `apps/web/src/services/__tests__/v2Phase06.test.tsx`:
   - Bổ sung kiểm tra `<dialog class="ft-report-dialog">` trong SSR check và kiểm tra hợp đồng HTTP cho `lender.decide` & `lender.getReceipt`.

---

## 2. Kết quả từng bước (API thật `4421` qua Vite proxy)

| Bước | Tài khoản | Kết quả | Chi tiết |
| --- | --- | --- | --- |
| Kiểm khóa quyết định trước khi xem PDF | `user-hd-owner` | **PASS** | `viewedAt: null`; `POST .../decision` trước khi xem bị API chặn `409 REPORT_VIEW_REQUIRED` |
| Mở PDF inline qua `pdfPath` | `user-hd-owner` & `user-hd-manager` | **PASS** | `200 application/pdf`, `Content-Disposition: inline; filename="fintrust-fc37641b-9712-50e2-8f4c-e688e95a227a-v1.pdf"`, `1803` bytes (`%PDF-`) |
| Tải PDF qua `pdfPath?download=true` | `user-hd-manager` | **PASS** | `200`, `Content-Disposition: attachment; filename="fintrust-fc37641b-9712-50e2-8f4c-e688e95a227a-v1.pdf"`, byte khớp 100% với bản inline (`bytesMatch: true`) |
| Đánh dấu đã xem độc lập theo tài khoản | `user-hd-owner` → `user-hd-manager` | **PASS** | Sau khi Owner đánh dấu (`2026-12-05T19:07:51.047Z`), Manager vẫn có `viewedAt: null` cho đến khi Manager tự gọi `PUT .../viewed` (`2026-12-05T19:25:10.985Z`) |
| Quyết định **Đồng ý giải ngân** (`AGREE`) | `user-hd-owner` | **PASS** | `200`, trạng thái hồ sơ chuyển từ `PENDING_BANK_CONFIRMATION` → `AWAITING_TERMS_ACCEPTANCE` (**Chờ ký điều khoản**) |
| Kiểm endpoint biên nhận (`GET .../receipt`) | `user-hd-owner` & `user-hd-manager` | **PASS (chờ `DISBURSED`)** | `200`, trả `{"ok":true,"data":null}` vì hồ sơ hiện vẫn đang ở `AWAITING_TERMS_ACCEPTANCE` |

---

## 3. Lệnh kiểm thử & build đã chạy

- `npx --workspace @fintrust/web vitest run src/services/__tests__/v2Phase06.test.tsx`: **PASS** (1 file, 6/6 test)
- `npm --workspace @fintrust/web run typecheck`: **PASS** (0 lỗi)
- `npm --workspace @fintrust/web run lint`: **PASS** (0 lỗi)
- `VITE_FINTRUST_AUTH_MODE=api npm --workspace @fintrust/web run build`: **PASS** (`dist/assets/index-CiS1STzH.css` 13.81 kB, `dist/assets/index-D0PBeJn0.js` 578.65 kB, 1.17s)
- Smoke qua Vite proxy `http://127.0.0.1:5176/api/v2` → `http://127.0.0.1:4421/api/v2` (Manager inline PDF + `?download=true` + độc lập `PUT .../viewed` + `GET .../receipt`): **PASS**

---

## 4. Các bước chưa kiểm được (nêu rõ nguyên nhân chặn)

1. **Tương tác bấm trực tiếp trên cửa sổ Chrome (mở dialog nổi, tải file trình duyệt, kiểm tra không lặp request trên UI thật):** **BLOCKED bởi môi trường Chrome** — `chrome_devtools` báo `Could not find DevToolsActivePort for chrome at /Users/admin/Library/Application Support/Google/Chrome/DevToolsActivePort` (Chrome trên máy chưa bật `chrome://inspect/#remote-debugging`).
2. **Hiển thị số tiền & mã biên nhận (`reference`) khớp API trên hồ sơ đã giải ngân (`DISBURSED`):** **CHỜ DỮ LIỆU** — hồ sơ `fc37641b-9712-50e2-8f4c-e688e95a227a` trên API `4421` hiện ở trạng thái `AWAITING_TERMS_ACCEPTANCE` (`receipt: null`), chưa có bước Người vay chấp nhận điều khoản trên iOS để chuyển sang `DISBURSED`.
3. **Nhánh Từ chối giải ngân (`DECLINE`) trên hồ sơ thứ hai:** **CHỜ DỮ LIỆU** — trên API `4421` hiện không có hồ sơ `PENDING_BANK_CONFIRMATION` thứ hai (`user-ma-owner` và `/admin/review-queue` đều rỗng `[]`).
