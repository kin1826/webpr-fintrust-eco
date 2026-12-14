import Foundation

// MARK: - OL-02 Loan Profile Payload (PDF Field Schema)

enum LoanProfileFieldValue: Codable, Sendable, Equatable, Hashable {
    case text(String)
    case bool(Bool)

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let boolValue = try? container.decode(Bool.self) {
            self = .bool(boolValue)
            return
        }
        if let stringValue = try? container.decode(String.self) {
            self = .text(stringValue)
            return
        }
        throw DecodingError.typeMismatch(
            LoanProfileFieldValue.self,
            DecodingError.Context(
                codingPath: decoder.codingPath,
                debugDescription: "Expected String or Bool for LoanProfileFieldValue."
            )
        )
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .text(let value):
            try container.encode(value)
        case .bool(let value):
            try container.encode(value)
        }
    }

    var jsonObject: Any {
        switch self {
        case .text(let value): return value
        case .bool(let value): return value
        }
    }
}

struct LoanProfilePayload: Codable, Sendable, Equatable, Hashable {
    let fields: [String: LoanProfileFieldValue]

    var jsonDictionary: [String: Any] {
        var rawFields: [String: Any] = [:]
        for (key, value) in fields {
            rawFields[key] = value.jsonObject
        }
        return ["fields": rawFields]
    }
}

// MARK: - OL-02 Multi-Step Form Enums & Draft

enum LoanApplicationStep: Int, CaseIterable, Identifiable, Sendable, Codable {
    case personal = 1
    case employment = 2
    case debts = 3
    case purpose = 4
    case review = 5

    static let inputSteps: [Self] = [.personal, .employment, .debts, .purpose]

    static func inputStep(for field: String) -> Self? {
        switch field {
        case "borrower_confirmed", "consentPolicyVersion": return nil
        case "monthly_debt_obligation": return .debts
        case "amountVnd", "termMonths", "payoutAccountId", "loan_purpose", "repayment_source": return .purpose
        default:
            if field.hasPrefix("debt_") || field.hasPrefix("overdue_") { return .debts }
            if ["employer_", "employment_", "contract_", "monthly_", "salary_", "industry"]
                .contains(where: field.hasPrefix) { return .employment }
            if ["borrower_", "spouse_", "life_insurance_", "education_", "housing_", "marital_", "dependents_"]
                .contains(where: field.hasPrefix) { return .personal }
            return nil
        }
    }

    var id: Int { rawValue }

    var shortTitleVi: String {
        switch self {
        case .personal: return "Cá nhân"
        case .employment: return "Việc làm"
        case .debts: return "Nghĩa vụ nợ"
        case .purpose: return "Khoản vay"
        case .review: return "Xác nhận"
        }
    }

    var titleVi: String {
        switch self {
        case .personal: return "Cá nhân & liên hệ"
        case .employment: return "Việc làm & thu nhập"
        case .debts: return "Nghĩa vụ nợ & quá hạn"
        case .purpose: return "Mục đích vay & trả nợ"
        case .review: return "Xem lại & xác nhận"
        }
    }
}

enum EducationLevel: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case university = "education_university"
    case college = "education_college"
    case vocational = "education_vocational"
    case other = "education_other"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .university: return "Đại học trở lên"
        case .college: return "Cao đẳng"
        case .vocational: return "Trung cấp"
        case .other: return "Khác"
        }
    }
}

enum HousingStatus: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case owned = "housing_owned"
    case family = "housing_family"
    case rented = "housing_rented"
    case other = "housing_other"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .owned: return "Sở hữu riêng"
        case .family: return "Ở cùng gia đình"
        case .rented: return "Nhà thuê"
        case .other: return "Khác"
        }
    }
}

enum MaritalStatus: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case single = "marital_single"
    case married = "marital_married"
    case divorced = "marital_divorced"
    case other = "marital_other"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .single: return "Độc thân"
        case .married: return "Có gia đình"
        case .divorced: return "Ly dị / góa"
        case .other: return "Khác"
        }
    }
}

enum EmploymentContractType: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case indefinite = "contract_indefinite"
    case threeYears = "contract_3_years"
    case oneYear = "contract_1_year"
    case other = "contract_other"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .indefinite: return "Không xác định thời hạn"
        case .threeYears: return "03 năm"
        case .oneYear: return "01 năm"
        case .other: return "Khác"
        }
    }
}

enum OverdueHistory: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case never = "overdue_never"
    case past = "overdue_past"
    case current = "overdue_current"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .never: return "Chưa từng có"
        case .past: return "Đã từng có"
        case .current: return "Đang quá hạn"
        }
    }
}

enum RepaymentPreference: String, CaseIterable, Identifiable, Sendable, Hashable, Codable {
    case manual = "repayment_manual"
    case autopay = "repayment_autopay"

    var id: String { rawValue }

    var labelVi: String {
        switch self {
        case .manual: return "Thanh toán thủ công"
        case .autopay: return "Tự động theo ủy quyền riêng"
        }
    }
}

struct ExistingDebtEntry: Identifiable, Equatable, Hashable, Sendable, Codable {
    let id: UUID
    var lender: String
    var limitVnd: String
    var balanceVnd: String
    var term: String
    var security: String

    init(
        id: UUID = UUID(),
        lender: String = "",
        limitVnd: String = "",
        balanceVnd: String = "",
        term: String = "",
        security: String = ""
    ) {
        self.id = id
        self.lender = lender
        self.limitVnd = limitVnd
        self.balanceVnd = balanceVnd
        self.term = term
        self.security = security
    }

    var isBlank: Bool {
        lender.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && limitVnd.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && balanceVnd.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && term.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && security.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

struct LoanProfileDraft: Equatable, Hashable, Sendable, Codable {
    // Step 1: Cá nhân & liên hệ
    var borrowerName: String = ""
    var borrowerDob: String = ""
    var borrowerId: String = ""
    var borrowerIdIssueDate: String = ""
    var borrowerIdIssuePlace: String = ""
    var borrowerAddress: String = ""
    var borrowerCurrentAddress: String = ""
    var borrowerPhone: String = ""
    var borrowerHomePhone: String = ""
    var borrowerWorkPhone: String = ""
    var borrowerEmail: String = ""
    var borrowerOccupation: String = ""
    var education: EducationLevel = .university
    var housing: HousingStatus = .family
    var maritalStatus: MaritalStatus = .single
    var dependentsCount: String = "0"

    // Step 1 conditional: Bảo hiểm nhân thọ
    var hasLifeInsurance: Bool = false
    var lifeInsuranceProvider: String = ""
    var lifeInsuranceValue: String = ""

    // Step 1 conditional: Vợ / chồng (khi maritalStatus == .married)
    var spouseName: String = ""
    var spouseDob: String = ""
    var spouseId: String = ""
    var spouseIdIssueDate: String = ""
    var spouseIdIssuePlace: String = ""
    var spouseAddress: String = ""
    var spousePhone: String = ""
    var spouseEmail: String = ""
    var spouseOccupation: String = ""
    var spouseEmployer: String = ""

    // Step 2: Việc làm & thu nhập / chi phí
    var hasEmployerDetails: Bool = true
    var employerName: String = ""
    var employerAddress: String = ""
    var industry: String = ""
    var employmentExperience: String = ""
    var employmentPosition: String = ""
    var employerType: String = ""
    var contractType: EmploymentContractType = .indefinite
    var contractExpiry: String = ""
    var salaryBank: String = ""

    var monthlySalary: String = ""
    var monthlyOtherIncome: String = ""
    var monthlyLivingExpenses: String = ""
    var monthlyOtherExpenses: String = ""

    // Step 3: Nghĩa vụ nợ & lịch sử quá hạn
    var hasExistingDebts: Bool = false
    var monthlyDebtObligation: String = ""
    var existingDebts: [ExistingDebtEntry] = [ExistingDebtEntry()]
    var overdueHistory: OverdueHistory = .never

    // Step 4: Mục đích vay & nguồn trả nợ
    var loanPurpose: String = ""
    var repaymentSource: String = ""
    var repaymentPreference: RepaymentPreference = .manual

    var showsSpouseSection: Bool {
        maritalStatus == .married
    }

    var computedMonthlyIncomeVnd: Int? {
        let salary = Self.parseDigits(monthlySalary) ?? 0
        let other = Self.parseDigits(monthlyOtherIncome) ?? 0
        let total = salary + other
        return total > 0 && total <= Self.maximumVnd ? total : nil
    }

    var computedMonthlyExpensesVnd: Int? {
        let living = Self.parseDigits(monthlyLivingExpenses)
        let other = Self.parseDigits(monthlyOtherExpenses)
        guard living != nil || other != nil else { return nil }
        let total = (living ?? 0) + (other ?? 0)
        return total <= Self.maximumVnd ? total : nil
    }

    var computedMonthlyNetIncomeVnd: Int? {
        guard let income = computedMonthlyIncomeVnd else { return nil }
        guard let expenses = computedMonthlyExpensesVnd else { return nil }
        return income - expenses
    }

    static func prefilled(
        from profile: BorrowerProfile,
        kyc: BorrowerKycRecord,
        session: DemoSession?,
        primaryBankName: String? = nil
    ) -> LoanProfileDraft {
        var draft = LoanProfileDraft()
        let verifiedName = kyc.verifiedFullName?.trimmingCharacters(in: .whitespacesAndNewlines)
        let profileName = profile.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let sessionName = session?.displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        draft.borrowerName = [verifiedName, profileName, sessionName]
            .compactMap { $0 }
            .first(where: { !$0.isEmpty }) ?? ""

        let rawDob = kyc.verifiedDateOfBirth ?? profile.dateOfBirth
        if let formattedDob = Self.formatDobForDisplay(rawDob) {
            draft.borrowerDob = formattedDob
        }

        if let ref = kyc.referenceCode.map(Self.trimmed), Self.isIdentityNumber(ref) {
            draft.borrowerId = ref
        }

        draft.borrowerPhone = profile.phoneNumber.trimmingCharacters(in: .whitespacesAndNewlines)
        draft.borrowerEmail = profile.email.trimmingCharacters(in: .whitespacesAndNewlines)
        draft.borrowerOccupation = profile.occupationSummary.trimmingCharacters(in: .whitespacesAndNewlines)
        if let bank = primaryBankName?.trimmingCharacters(in: .whitespacesAndNewlines), !bank.isEmpty {
            draft.salaryBank = bank
        }
        return draft
    }

    func validate(step: LoanApplicationStep) -> [String: String] {
        var errors: [String: String] = [:]

        func require(_ field: String, _ value: String, _ message: String) {
            if Self.trimmed(value).isEmpty { errors[field] = message }
        }

        func checkMoney(_ field: String, _ value: String, positive: Bool = false) {
            if Self.trimmed(value).isEmpty && !positive { return }
            guard let amount = Self.parseDigits(value), !positive || amount > 0 else {
                errors[field] = positive
                    ? "Nhập số tiền VND nguyên lớn hơn 0, tối đa 15 chữ số."
                    : "Nhập số tiền VND nguyên không âm, tối đa 15 chữ số."
                return
            }
        }

        switch step {
        case .personal:
            require("borrower_name", borrowerName, "Vui lòng nhập họ và tên.")
            require("borrower_dob", borrowerDob, "Vui lòng nhập ngày sinh (dd/mm/yyyy).")
            require("borrower_id", borrowerId, "Vui lòng nhập số CCCD / hộ chiếu.")
            require("borrower_address", borrowerAddress, "Vui lòng nhập địa chỉ thường trú.")
            require("borrower_phone", borrowerPhone, "Vui lòng nhập số điện thoại di động.")
            require("borrower_email", borrowerEmail, "Vui lòng nhập email liên hệ.")
            require("borrower_occupation", borrowerOccupation, "Vui lòng nhập nghề nghiệp.")
            if hasLifeInsurance {
                require("life_insurance_provider", lifeInsuranceProvider, "Vui lòng nhập công ty bảo hiểm.")
                checkMoney("life_insurance_value", lifeInsuranceValue, positive: true)
            }
            if showsSpouseSection {
                require("spouse_name", spouseName, "Vui lòng nhập họ tên vợ/chồng.")
                require("spouse_phone", spousePhone, "Vui lòng nhập số di động vợ/chồng.")
            }

        case .employment:
            if hasEmployerDetails {
                require("employer_name", employerName, "Vui lòng nhập tên đơn vị công tác.")
                require("employment_position", employmentPosition, "Vui lòng nhập vị trí / chức danh công tác.")
            }
            checkMoney("monthly_salary", monthlySalary)
            checkMoney("monthly_other_income", monthlyOtherIncome)
            checkMoney("monthly_living_expenses", monthlyLivingExpenses)
            checkMoney("monthly_other_expenses", monthlyOtherExpenses)
            if errors["monthly_salary"] == nil && errors["monthly_other_income"] == nil,
               computedMonthlyIncomeVnd == nil {
                errors["monthly_salary"] = "Tổng thu nhập hàng tháng phải lớn hơn 0 và tối đa 15 chữ số."
            }
            if errors["monthly_living_expenses"] == nil && errors["monthly_other_expenses"] == nil,
               computedMonthlyExpensesVnd == nil {
                errors["monthly_living_expenses"] = "Nhập chi phí hàng tháng (nhập 0 nếu không có), tổng tối đa 15 chữ số."
            }

        case .debts:
            if hasExistingDebts {
                checkMoney("monthly_debt_obligation", monthlyDebtObligation)
                if existingDebts.prefix(3).allSatisfy(\.isBlank) {
                    errors["debt_1_lender"] = "Vui lòng nhập ít nhất 1 khoản nợ hiện có hoặc tắt mục này."
                }
                for (index, row) in existingDebts.prefix(3).enumerated() where !row.isBlank {
                    let prefix = "debt_\(index + 1)_"
                    require(prefix + "lender", row.lender, "Vui lòng nhập tổ chức tín dụng cho khoản nợ.")
                    checkMoney(prefix + "limit_vnd", row.limitVnd)
                    checkMoney(prefix + "balance_vnd", row.balanceVnd, positive: true)
                }
            }

        case .purpose:
            require("loan_purpose", loanPurpose, "Vui lòng nhập mục đích vay vốn.")
            require("repayment_source", repaymentSource, "Vui lòng nhập nguồn trả nợ.")

        case .review:
            break
        }

        for (field, value) in toLoanProfilePayload(borrowerConfirmed: false).fields
        where LoanApplicationStep.inputStep(for: field) == step && errors[field] == nil {
            guard case .text(let text) = value else { continue }
            if let message = Self.fieldFormatError(field, text) { errors[field] = message }
        }
        return errors
    }

    func validateAllInputSteps() -> [String: String] {
        LoanApplicationStep.inputSteps.reduce(into: [:]) { errors, step in
            errors.merge(validate(step: step)) { first, _ in first }
        }
    }

    private static func fieldFormatError(_ field: String, _ value: String) -> String? {
        if value.utf16.count > 180 || value.range(of: #"[\p{Cc}\p{Cf}]"#, options: .regularExpression) != nil {
            return "Nhập tối đa 180 ký tự trên một dòng."
        }

        if field.hasSuffix("_dob") || field.hasSuffix("_issue_date") || field == "contract_expiry" {
            guard let date = parseDate(value) else { return "Nhập ngày hợp lệ theo định dạng dd/mm/yyyy." }
            if field != "contract_expiry", date > Date() { return "Ngày này không được ở tương lai." }
        }
        if ["borrower_id", "spouse_id"].contains(field) && !isIdentityNumber(value) {
            return "Số CCCD / hộ chiếu cần từ 6 đến 20 chữ cái hoặc chữ số, không có dấu cách."
        }
        if field.hasSuffix("_phone") {
            let digitCount = value.filter { $0.isASCII && $0.isNumber }.count
            if !(7...15).contains(digitCount)
                || value.range(of: #"^\+?[0-9 .()-]{7,20}$"#, options: .regularExpression) == nil {
                return "Số điện thoại chưa đúng định dạng."
            }
        }
        if field.hasSuffix("_email"),
           value.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) == nil {
            return "Email chưa đúng định dạng."
        }
        if field == "dependents_count", value.range(of: #"^(?:0|[1-9][0-9]?)$"#, options: .regularExpression) == nil {
            return "Nhập số người phụ thuộc từ 0 đến 99."
        }
        return nil
    }

    private static func isIdentityNumber(_ value: String) -> Bool {
        value.range(of: #"^[A-Za-z0-9]{6,20}$"#, options: .regularExpression) != nil
    }

    private static func parseDate(_ raw: String) -> Date? {
        guard raw.range(of: #"^[0-9]{2}/[0-9]{2}/[0-9]{4}$"#, options: .regularExpression) != nil else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "dd/MM/yyyy"
        formatter.isLenient = false
        guard let date = formatter.date(from: raw), formatter.string(from: date) == raw else { return nil }
        return date
    }

    /// Serializes user-entered fields into exact PDF field names from FinTrust_Loan_Form_Fields.json.
    /// Server-authoritative fields (form_number_*, form_date_*, lender_name, loan_package, loan_amount_vnd,
    /// loan_term_months, loan_interest_rate, repayment_bank/account_*, confirmation_date/ref) are intentionally omitted.
    func toLoanProfilePayload(borrowerConfirmed: Bool) -> LoanProfilePayload {
        var fields: [String: LoanProfileFieldValue] = [:]

        func putText(_ key: String, _ raw: String) {
            let value = Self.trimmed(raw)
            if !value.isEmpty {
                fields[key] = .text(value)
            }
        }

        func putMoney(_ key: String, _ raw: String) {
            if let value = Self.parseDigits(raw) { fields[key] = .text(String(value)) }
        }

        // Step 1: Personal & contact
        putText("borrower_name", borrowerName)
        putText("borrower_dob", borrowerDob)
        putText("borrower_id", borrowerId)
        putText("borrower_id_issue_date", borrowerIdIssueDate)
        putText("borrower_id_issue_place", borrowerIdIssuePlace)
        putText("borrower_address", borrowerAddress)
        putText("borrower_current_address", borrowerCurrentAddress)
        putText("borrower_phone", borrowerPhone)
        putText("borrower_home_phone", borrowerHomePhone)
        putText("borrower_work_phone", borrowerWorkPhone)
        putText("borrower_email", borrowerEmail)
        putText("borrower_occupation", borrowerOccupation)

        for option in EducationLevel.allCases {
            fields[option.rawValue] = .bool(option == education)
        }
        for option in HousingStatus.allCases {
            fields[option.rawValue] = .bool(option == housing)
        }
        for option in MaritalStatus.allCases {
            fields[option.rawValue] = .bool(option == maritalStatus)
        }
        putText("dependents_count", dependentsCount)

        if hasLifeInsurance {
            putText("life_insurance_provider", lifeInsuranceProvider)
            putMoney("life_insurance_value", lifeInsuranceValue)
        }

        if showsSpouseSection {
            putText("spouse_name", spouseName)
            putText("spouse_dob", spouseDob)
            putText("spouse_id", spouseId)
            putText("spouse_id_issue_date", spouseIdIssueDate)
            putText("spouse_id_issue_place", spouseIdIssuePlace)
            putText("spouse_address", spouseAddress)
            putText("spouse_phone", spousePhone)
            putText("spouse_email", spouseEmail)
            putText("spouse_occupation", spouseOccupation)
            putText("spouse_employer", spouseEmployer)
        }

        // Step 2: Employment & income/expenses
        if hasEmployerDetails {
            putText("employer_name", employerName)
            putText("employer_address", employerAddress)
            putText("industry", industry)
            putText("employment_experience", employmentExperience)
            putText("employment_position", employmentPosition)
            putText("employer_type", employerType)
            for option in EmploymentContractType.allCases {
                fields[option.rawValue] = .bool(option == contractType)
            }
            if contractType != .indefinite { putText("contract_expiry", contractExpiry) }
        }
        putText("salary_bank", salaryBank)

        if let totalIncome = computedMonthlyIncomeVnd {
            fields["monthly_income"] = .text("\(totalIncome)")
        }
        putMoney("monthly_salary", monthlySalary)
        putMoney("monthly_other_income", monthlyOtherIncome)

        if let totalExpenses = computedMonthlyExpensesVnd {
            fields["monthly_expenses"] = .text("\(totalExpenses)")
        }
        putMoney("monthly_living_expenses", monthlyLivingExpenses)
        putMoney("monthly_other_expenses", monthlyOtherExpenses)

        if let netIncome = computedMonthlyNetIncomeVnd {
            fields["monthly_net_income"] = .text("\(netIncome)")
        }

        // Step 3: Debts & overdue history
        if hasExistingDebts {
            putMoney("monthly_debt_obligation", monthlyDebtObligation)
            for (idx, row) in existingDebts.prefix(3).enumerated() where !row.isBlank {
                let n = idx + 1
                putText("debt_\(n)_lender", row.lender)
                putMoney("debt_\(n)_limit_vnd", row.limitVnd)
                putMoney("debt_\(n)_balance_vnd", row.balanceVnd)
                putText("debt_\(n)_term", row.term)
                putText("debt_\(n)_security", row.security)
            }
        }
        for option in OverdueHistory.allCases {
            fields[option.rawValue] = .bool(option == overdueHistory)
        }

        // Step 4: Purpose & repayment source
        putText("loan_purpose", loanPurpose)
        putText("repayment_source", repaymentSource)
        for option in RepaymentPreference.allCases {
            fields[option.rawValue] = .bool(option == repaymentPreference)
        }

        // Step 5: Confirmation
        fields["borrower_confirmed"] = .bool(borrowerConfirmed)

        return LoanProfilePayload(fields: fields)
    }

    private static let maximumVnd = 999_999_999_999_999

    static func parseDigits(_ raw: String) -> Int? {
        let text = trimmed(raw)
        guard text.range(of: #"^(?:[0-9]+|[0-9]{1,3}([., ])[0-9]{3}(?:\1[0-9]{3})*)$"#,
                         options: .regularExpression) != nil else { return nil }
        let digits = text.filter(\.isNumber)
        guard digits.count <= 15 else { return nil }
        return Int(digits)
    }

    private static func trimmed(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func formatDobForDisplay(_ raw: String?) -> String? {
        guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        let parts = raw.split(separator: "-")
        if parts.count == 3, parts[0].count == 4 {
            return "\(parts[2])/\(parts[1])/\(parts[0])"
        }
        return raw
    }
}
