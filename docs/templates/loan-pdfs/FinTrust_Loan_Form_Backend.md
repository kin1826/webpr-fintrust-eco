# FinTrust – Tích hợp mẫu giấy đề nghị vay vốn

- Template: `FinTrust_Giay_De_Nghi_Vay_Von_Fillable.pdf` (A4, 3 trang, 98 trường AcroForm).
- Field mapping: `FinTrust_Loan_Form_Fields.json` (tên, kiểu, nhãn và số trang của từng trường).
- Backend điền dữ liệu từ snapshot hồ sơ đã xác minh; AI không tự tạo số tiền, thông tin cá nhân hoặc trạng thái xác nhận.
- Bản template giữ nguyên khả năng chỉnh sửa. Bản phát hành có thể flatten sau khi người dùng xác nhận, rồi tính hash trên bytes PDF cuối cùng nếu cần chứng minh tính toàn vẹn tài liệu.

## Node.js / pdf-lib

```bash
npm install pdf-lib @pdf-lib/fontkit
```

Dùng một font TTF Unicode có hỗ trợ đầy đủ tiếng Việt (ví dụ Noto Sans), được cung cấp hợp pháp trong tài nguyên Backend. Không dùng font Helvetica mặc định để tạo appearance cho nội dung tiếng Việt.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument, PDFTextField, PDFCheckBox } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export async function renderLoanForm({ templatePath, fontPath, values, flatten = false }) {
  const pdf = await PDFDocument.load(await readFile(templatePath));
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(fontPath), { subset: true });
  const form = pdf.getForm();

  for (const [name, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;
    const field = form.getField(name); // Báo lỗi nếu tên trường không tồn tại.
    if (field instanceof PDFTextField) {
      const str = String(value);
      // Backend cần kiểm tra độ dài, đơn vị, kiểu dữ liệu trước khi render.
      field.setText(str);
    } else if (field instanceof PDFCheckBox) {
      if (typeof value !== 'boolean') throw new TypeError(`Invalid checkbox: ${name}`);
      value ? field.check() : field.uncheck();
    }
  }
  form.updateFieldAppearances(font);
  if (flatten) form.flatten({ updateFieldAppearances: false });
  return pdf.save({ updateFieldAppearances: false });
}

// Ví dụ dữ liệu giả lập, không phải hồ sơ thật.
const values = {
  borrower_name: 'Nguyễn Minh Anh',
  borrower_dob: '15/06/2000',
  lender_name: 'Ngân hàng mẫu A',
  monthly_income: '20.000.000',
  monthly_debt_obligation: '4.000.000',
  loan_package: 'Vay tiêu dùng – V1',
  loan_amount_vnd: '26.000.000',
  loan_term_months: '12',
  loan_interest_rate: '12',
  repayment_manual: true,
  repayment_autopay: false,
  borrower_confirmed: false,
};
for (let page = 1; page <= 3; page++) {
  values[`form_number_p${page}`] = 'FT-DEMO-001';
  values[`form_date_p${page}`] = '11/12/2026';
}
await writeFile('loan-application.pdf', await renderLoanForm({
  templatePath: './FinTrust_Giay_De_Nghi_Vay_Von_Fillable.pdf',
  fontPath: './fonts/NotoSans-Regular.ttf',
  values,
  flatten: false,
}));
```

## Ràng buộc khi tích hợp

- Tất cả tên field có trong file JSON. Số hồ sơ và ngày lập có 3 trường tương ứng 3 trang; điền đồng nhất.
- Checkbox theo nhóm `education_*`, `housing_*`, `marital_*`, `contract_*`, `overdue_*`, `repayment_manual` / `repayment_autopay`: Backend chỉ chọn tối đa một phương án trong mỗi nhóm; không gán giá trị không rõ thành lựa chọn khẳng định.
- Bảng nợ hỗ trợ 3 dòng (`debt_1_*` đến `debt_3_*`). Nếu có nhiều hơn, cần sinh phụ lục hoặc mở rộng mẫu, không bỏ sót khoản nợ.
- Kiểm tra độ dài nội dung và render thử các tên, địa chỉ dài; nếu không vừa, điều chỉnh font size hoặc thêm phụ lục, không cắt dữ liệu tùy tiện.
- `borrower_confirmed`, `confirmation_date`, `confirmation_ref`, `borrower_signature_name` chỉ điền khi thực sự có dữ liệu xác nhận tương ứng; trường tên không phải chữ ký số PDF. Flatten không phải cơ chế chống chỉnh sửa tuyệt đối.
- Không gửi PDF chứa dữ liệu cá nhân lên Stellar. Nếu cần lưu hash tài liệu, thực hiện sau khi chốt bản PDF, lưu bản gốc off-chain và kiểm soát quyền truy cập.
- Template đã được kiểm tra cấu trúc, render cả 3 trang và thử cập nhật một số field bằng pypdf. Ví dụ Node.js trên là mã tích hợp đề xuất, chưa chạy với repo FinTrust; cần kiểm thử appearance tiếng Việt và trường dài trong môi trường Backend trước khi phát hành.
