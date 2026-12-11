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

enum LoanApplicationStep: Int, CaseIterable, Identifiable, Sendable {
    case personal = 1
    case employment = 2
    case debts = 3
    case purpose = 4
    case review = 5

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

enum EducationLevel: String, CaseIterable, Identifiable, Sendable, Hashable {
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

enum HousingStatus: String, CaseIterable, Identifiable, Sendable, Hashable {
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

enum MaritalStatus: String, CaseIterable, Identifiable, Sendable, Hashable {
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

enum EmploymentContractType: String, CaseIterable, Identifiable, Sendable, Hashable {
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

enum OverdueHistory: String, CaseIterable, Identifiable, Sendable, Hashable {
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

enum RepaymentPreference: String, CaseIterable, Identifiable, Sendable, Hashable {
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

struct ExistingDebtEntry: Identifiable, Equatable, Hashable, Sendable {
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

struct LoanProfileDraft: Equatable, Hashable, Sendable {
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
        return total > 0 ? total : nil
    }

    var computedMonthlyExpensesVnd: Int? {
        let living = Self.parseDigits(monthlyLivingExpenses) ?? 0
        let other = Self.parseDigits(monthlyOtherExpenses) ?? 0
        let total = living + other
        return total > 0 ? total : nil
    }

    var computedMonthlyNetIncomeVnd: Int? {
        guard let income = computedMonthlyIncomeVnd else { return nil }
        let expenses = computedMonthlyExpensesVnd ?? 0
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

        if let ref = kyc.referenceCode?.trimmingCharacters(in: .whitespacesAndNewlines), !ref.isEmpty {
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

        switch step {
        case .personal:
            if Self.trimmed(borrowerName).isEmpty {
                errors["borrower_name"] = "Vui lòng nhập họ và tên."
            }
            if Self.trimmed(borrowerDob).isEmpty {
                errors["borrower_dob"] = "Vui lòng nhập ngày sinh (dd/mm/yyyy)."
            }
            if Self.trimmed(borrowerId).isEmpty {
                errors["borrower_id"] = "Vui lòng nhập số CCCD / hộ chiếu."
            }
            if Self.trimmed(borrowerAddress).isEmpty {
                errors["borrower_address"] = "Vui lòng nhập địa chỉ thường trú."
            }
            let normalizedPhone = Self.trimmed(borrowerPhone).replacingOccurrences(of: " ", with: "")
            if normalizedPhone.isEmpty {
                errors["borrower_phone"] = "Vui lòng nhập số điện thoại di động."
            } else if normalizedPhone.range(of: #"^\+?[0-9]{8,15}$"#, options: .regularExpression) == nil {
                errors["borrower_phone"] = "Số điện thoại chưa đúng định dạng."
            }
            let email = Self.trimmed(borrowerEmail)
            if email.isEmpty {
                errors["borrower_email"] = "Vui lòng nhập email liên hệ."
            } else if !email.contains("@") || !email.contains(".") {
                errors["borrower_email"] = "Email chưa đúng định dạng."
            }
            if Self.trimmed(borrowerOccupation).isEmpty {
                errors["borrower_occupation"] = "Vui lòng nhập nghề nghiệp."
            }

            if hasLifeInsurance {
                if Self.trimmed(lifeInsuranceProvider).isEmpty {
                    errors["life_insurance_provider"] = "Vui lòng nhập công ty bảo hiểm."
                }
                if (Self.parseDigits(lifeInsuranceValue) ?? 0) <= 0 {
                    errors["life_insurance_value"] = "Vui lòng nhập giá trị bảo hiểm lớn hơn 0."
                }
            }

            if showsSpouseSection {
                if Self.trimmed(spouseName).isEmpty {
                    errors["spouse_name"] = "Vui lòng nhập họ tên vợ/chồng."
                }
                let sPhone = Self.trimmed(spousePhone).replacingOccurrences(of: " ", with: "")
                if sPhone.isEmpty {
                    errors["spouse_phone"] = "Vui lòng nhập số di động vợ/chồng."
                } else if sPhone.range(of: #"^\+?[0-9]{8,15}$"#, options: .regularExpression) == nil {
                    errors["spouse_phone"] = "Số di động vợ/chồng chưa đúng định dạng."
                }
            }

        case .employment:
            if hasEmployerDetails {
                if Self.trimmed(employerName).isEmpty {
                    errors["employer_name"] = "Vui lòng nhập tên đơn vị công tác."
                }
                if Self.trimmed(employmentPosition).isEmpty {
                    errors["employment_position"] = "Vui lòng nhập vị trí / chức danh công tác."
                }
            }
            if (computedMonthlyIncomeVnd ?? 0) <= 0 {
                errors["monthly_salary"] = "Vui lòng nhập thu nhập hàng tháng lớn hơn 0."
            }
            if Self.trimmed(monthlyLivingExpenses).isEmpty && Self.trimmed(monthlyOtherExpenses).isEmpty {
                errors["monthly_living_expenses"] = "Vui lòng nhập chi phí sinh hoạt hàng tháng."
            }

        case .debts:
            if hasExistingDebts {
                let activeRows = existingDebts.prefix(3).filter { !$0.isBlank }
                if activeRows.isEmpty {
                    errors["debt_1_lender"] = "Vui lòng nhập ít nhất 1 khoản nợ hiện có hoặc tắt mục này."
                } else {
                    for (idx, row) in existingDebts.prefix(3).enumerated() where !row.isBlank {
                        let num = idx + 1
                        if Self.trimmed(row.lender).isEmpty {
                            errors["debt_\(num)_lender"] = "Vui lòng nhập tổ chức tín dụng cho khoản nợ \(num)."
                        }
                        if (Self.parseDigits(row.balanceVnd) ?? 0) <= 0 {
                            errors["debt_\(num)_balance_vnd"] = "Vui lòng nhập dư nợ hiện tại cho khoản nợ \(num)."
                        }
                    }
                }
            }

        case .purpose:
            if Self.trimmed(loanPurpose).isEmpty {
                errors["loan_purpose"] = "Vui lòng nhập mục đích vay vốn."
            }
            if Self.trimmed(repaymentSource).isEmpty {
                errors["repayment_source"] = "Vui lòng nhập nguồn trả nợ."
            }

        case .review:
            break
        }

        return errors
    }

    func validateAllInputSteps() -> [String: String] {
        var combined: [String: String] = [:]
        for step in [LoanApplicationStep.personal, .employment, .debts, .purpose] {
            for (k, v) in validate(step: step) {
                combined[k] = v
            }
        }
        return combined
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
            putText("life_insurance_value", lifeInsuranceValue)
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
            putText("contract_expiry", contractExpiry)
        }
        putText("salary_bank", salaryBank)

        if let totalIncome = computedMonthlyIncomeVnd {
            fields["monthly_income"] = .text("\(totalIncome)")
        }
        putText("monthly_salary", monthlySalary)
        putText("monthly_other_income", monthlyOtherIncome)

        if let totalExpenses = computedMonthlyExpensesVnd {
            fields["monthly_expenses"] = .text("\(totalExpenses)")
        }
        putText("monthly_living_expenses", monthlyLivingExpenses)
        putText("monthly_other_expenses", monthlyOtherExpenses)

        if let netIncome = computedMonthlyNetIncomeVnd {
            fields["monthly_net_income"] = .text("\(netIncome)")
        }

        // Step 3: Debts & overdue history
        if hasExistingDebts {
            putText("monthly_debt_obligation", monthlyDebtObligation)
            for (idx, row) in existingDebts.prefix(3).enumerated() where !row.isBlank {
                let n = idx + 1
                putText("debt_\(n)_lender", row.lender)
                putText("debt_\(n)_limit_vnd", row.limitVnd)
                putText("debt_\(n)_balance_vnd", row.balanceVnd)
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
        putText("borrower_signature_name", borrowerName)

        return LoanProfilePayload(fields: fields)
    }

    static func parseDigits(_ raw: String) -> Int? {
        let digits = raw.filter(\.isNumber)
        return digits.isEmpty ? nil : Int(digits)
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
