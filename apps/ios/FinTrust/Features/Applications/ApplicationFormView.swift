import SwiftUI
import UIKit

struct ApplicationFormView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase

    let package: PublicPackage

    @State private var currentStep: LoanApplicationStep = .personal
    @State private var draft = LoanProfileDraft()
    @State private var didPrefill = false
    @State private var draftKey: String?
    @State private var savedDraft: LoanWizardDraft?
    @State private var lastPayload: LoanWizardPayload?
    @State private var draftMessage = ""
    @State private var draftSyncTask: Task<Void, Never>?
    @State private var didSubmit = false

    @State private var amountText: String
    @State private var termText: String
    @State private var selectedPayoutAccountId: String = ""
    @State private var fieldErrors: [String: String] = [:]
    @State private var requestId: String = UUID().uuidString
    @State private var confirmationRequest: DraftApplication? = nil
    @State private var eligibility: BorrowerEligibilityDTO? = nil
    @State private var editorScrollRevision = 0

    struct DraftApplication: Identifiable, Hashable {
        let id = UUID()
        let package: PublicPackage
        let amountVnd: Int
        let termMonths: Int
        let payoutAccountId: String
        let payoutAccountLabel: String
        let requestId: String
        let loanProfileDraft: LoanProfileDraft
    }

    init(package: PublicPackage, initialAmountVnd: Int? = nil, initialTermMonths: Int? = nil) {
        self.package = package
        let defaultAmount = initialAmountVnd ?? min(max(package.terms.minAmountVnd, 20_000_000), package.terms.maxAmountVnd)
        let defaultTerm = initialTermMonths ?? min(max(package.terms.minTermMonths, 12), package.terms.maxTermMonths)
        _amountText = State(initialValue: "\(defaultAmount)")
        _termText = State(initialValue: "\(defaultTerm)")
    }

    private var parsedAmount: Int? {
        LoanProfileDraft.parseDigits(amountText)
    }

    private var parsedTerm: Int? {
        let text = termText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        return Int(text)
    }

    private var liveEstimate: Estimate? {
        guard let amount = parsedAmount, let term = parsedTerm else { return nil }
        let errors = LoanEstimator.validate(amountVnd: amount, termMonths: term, against: package.terms)
        guard errors.isEmpty else { return nil }
        return LoanEstimator.estimate(
            amountVnd: amount,
            termMonths: term,
            annualInterestPct: package.terms.annualInterestPct,
            repaymentMethod: package.terms.repaymentMethod
        )
    }

    private var selectedPayoutAccount: DemoBankAccount? {
        if !selectedPayoutAccountId.isEmpty {
            return appState.linkedBankAccounts.first(where: { $0.id == selectedPayoutAccountId })
        }
        return appState.linkedBankAccounts.first(where: { $0.isPrimary }) ?? appState.linkedBankAccounts.first
    }

    private var minFtsFloorWarningMessage: String? {
        if let floor = eligibility?.floor, !floor.meetsFloor {
            return "Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."
        }
        guard let minFts = package.terms.minFts else { return nil }
        let scaleMax = minFts > 100 ? 1000 : 100
        let unit = scaleMax == 100 ? "/100" : "/1.000"
        if let assessment = appState.assessment, let currentScore = assessment.fts {
            if currentScore < minFts {
                return "Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công."
            }
            return nil
        }
        if appState.assessment?.readinessStatus == .insufficientData {
            return "Tài khoản chưa đủ dữ liệu tính điểm FTS để đối chiếu điểm sàn tối thiểu \(minFts)\(unit) của gói vay này."
        }
        return "Gói vay yêu cầu điểm sàn FTS tối thiểu \(minFts)\(unit). Bạn nên tính điểm sức khỏe tài chính trước khi nộp hồ sơ."
    }

    private var inProgressBlockMessage: String? {
        guard let eligibility, !eligibility.canSubmit else { return nil }
        if eligibility.code == FinTrustErrorCode.applicationInProgress.rawValue {
            return eligibility.message ?? "Bạn đang có gói vay cần xử lý, vui lòng đợi"
        }
        return eligibility.message
    }

    private var wizardPayload: LoanWizardPayload {
        LoanWizardPayload(step: confirmationRequest == nil ? currentStep : .review,
                          profile: draft, amountText: amountText, termText: termText,
                          payoutAccountId: selectedPayoutAccountId, requestId: requestId)
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    Color.clear.frame(height: 1).id("wizard-top")

                    packageSummaryStrip
                    stepIndicatorBar

                    if !draftMessage.isEmpty {
                        Text(draftMessage)
                            .font(.caption)
                            .foregroundStyle(BrandColors.textSecondary)
                            .accessibilityIdentifier("application-draft-status")
                    }

                    if let blockMessage = inProgressBlockMessage {
                        FTCard(accentColor: BrandColors.warning, borderColor: BrandColors.warningBorder) {
                            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                                FTInlineBanner(tone: .warning, message: blockMessage)
                                    .accessibilityIdentifier("application-in-progress-banner")

                                if eligibility?.code == FinTrustErrorCode.applicationInProgress.rawValue {
                                    FTSecondaryButton("Xem hồ sơ đang xử lý", systemImage: "doc.text.fill") {
                                        appState.selectedTab = .applications
                                        dismiss()
                                    }
                                    .accessibilityIdentifier("application-view-existing-cta")
                                } else if eligibility?.code == FinTrustErrorCode.packageVersionStale.rawValue {
                                    FTSecondaryButton("Mở phiên bản mới", systemImage: "arrow.clockwise") {
                                        persistDraft(flush: true)
                                        dismiss()
                                    }
                                }
                            }
                        }
                    }

                    if let floorWarning = minFtsFloorWarningMessage {
                        FTInlineBanner(tone: .warning, message: floorWarning)
                            .accessibilityIdentifier("application-min-fts-warning")
                    }

                    if !fieldErrors.isEmpty {
                        FTInlineBanner(
                            tone: .danger,
                            message: "Vui lòng kiểm tra lại các trường có dấu báo lỗi bên dưới trước khi tiếp tục."
                        )
                        .accessibilityIdentifier("application-step-error-banner")

                        ForEach(Array(Set(fieldErrors.values)).sorted(), id: \.self) { message in
                            Text("• \(message)")
                                .font(.footnote)
                                .foregroundStyle(BrandColors.danger)
                        }
                    }

                    switch currentStep {
                    case .personal:
                        step1PersonalSection
                    case .employment:
                        step2EmploymentSection
                    case .debts:
                        step3DebtsSection
                    case .purpose:
                        step4PurposeAndLoanSection
                    case .review:
                        EmptyView()
                    }

                    navigationButtons(scrollProxy: proxy)
                }
                .disabled(!didPrefill)
                .frame(maxWidth: 640)
                .padding(BrandSpacing.md)
                .frame(maxWidth: .infinity)
            }
            .onChange(of: editorScrollRevision) { _, _ in
                proxy.scrollTo("wizard-top", anchor: .top)
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .background(BrandColors.canvas)
        .navigationTitle("Đăng ký gói vay")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Đóng") {
                    persistDraft(flush: true)
                    dismiss()
                }
            }
            ToolbarItem(placement: .primaryAction) {
                Button("Lưu nháp") { persistDraft(flush: true, explicit: true) }
                    .disabled(!didPrefill)
                    .accessibilityIdentifier("application-save-draft")
            }
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Xong", action: dismissKeyboard)
                    .accessibilityIdentifier("loan-wizard-keyboard-done")
            }
        }
        .task(id: appState.loanWizardDraftKey(package.packageVersionId)) {
            if !didPrefill || draftKey != appState.loanWizardDraftKey(package.packageVersionId) {
                await restoreDraft()
            }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(12)) } catch { break }
                if scenePhase == .active, savedDraft?.pending == true { queueDraftSync(flush: true) }
            }
        }
        .task(id: package.packageVersionId) {
            if case .success(let value) = await appState.fetchApplicationEligibility(packageVersionId: package.packageVersionId) {
                eligibility = value
            }
        }
        .onChange(of: wizardPayload) { _, _ in persistDraft() }
        .onChange(of: amountText) { _, _ in fieldErrors.removeValue(forKey: "amountVnd") }
        .onChange(of: termText) { _, _ in fieldErrors.removeValue(forKey: "termMonths") }
        .onChange(of: selectedPayoutAccountId) { _, _ in fieldErrors.removeValue(forKey: "payoutAccountId") }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                if savedDraft?.pending == true { queueDraftSync(flush: true) }
            } else {
                persistDraft(flush: true)
            }
        }
        .onDisappear { persistDraft(flush: true) }
        .navigationDestination(item: $confirmationRequest) { draftApp in
            ApplicationConfirmationView(
                package: draftApp.package,
                amountVnd: draftApp.amountVnd,
                termMonths: draftApp.termMonths,
                payoutAccountId: draftApp.payoutAccountId,
                payoutAccountLabel: draftApp.payoutAccountLabel,
                requestId: draftApp.requestId,
                loanProfileDraft: draftApp.loanProfileDraft,
                draftStatus: draftMessage,
                onSaveDraft: { persistDraft(flush: true, explicit: true) },
                onSubmitted: clearSubmittedDraft,
                onEdit: returnToEditor,
                onFinishDismiss: {
                    dismiss()
                }
            )
        }
    }

    private func restoreDraft() async {
        let packageVersionId = package.packageVersionId
        let key = appState.loanWizardDraftKey(packageVersionId)
        draftKey = key
        didPrefill = false
        didSubmit = false
        lastPayload = nil
        savedDraft = key.flatMap { LoanWizardDraft.load(key: $0) }
        let result = await appState.fetchLoanWizardDraft(packageVersionId)
        guard !Task.isCancelled, appState.loanWizardDraftKey(packageVersionId) == key else { return }
        if case .success(let version?) = result,
           version.revision >= (savedDraft?.version.revision ?? 0) {
            savedDraft = LoanWizardDraft(version: version, pending: false)
            if let key { try? savedDraft?.save(key: key) }
        }

        selectedPayoutAccountId = ""
        confirmationRequest = nil
        fieldErrors = [:]
        if let data = savedDraft?.version.data {
            draft = data.profile
            amountText = data.amountText
            termText = data.termText
            selectedPayoutAccountId = data.payoutAccountId
            if selectedPayoutAccountId.isEmpty { selectedPayoutAccountId = selectedPayoutAccount?.id ?? "" }
            requestId = data.requestId
            currentStep = data.step == .review ? .purpose : data.step
            let completedStep = data.step == .review ? .purpose
                : LoanApplicationStep(rawValue: data.step.rawValue - 1)
            if let completedStep, let invalidStep = firstInvalidStep(through: completedStep) {
                currentStep = invalidStep
                fieldErrors = validationErrors(for: invalidStep)
            } else if data.step == .review,
                      let amount = parsedAmount, let term = parsedTerm, let account = selectedPayoutAccount {
                confirmationRequest = makeConfirmation(amount: amount, term: term, account: account)
            }
            draftMessage = "Đã khôi phục bản nháp"
        } else {
            selectedPayoutAccountId = selectedPayoutAccount?.id ?? ""
            draft = LoanProfileDraft.prefilled(from: appState.profile, kyc: appState.kycRecord,
                                               session: appState.currentSession, primaryBankName: selectedPayoutAccount?.bankName)
        }
        lastPayload = wizardPayload
        didPrefill = true
        if savedDraft?.pending == true { queueDraftSync(flush: true) }
    }

    private func nextDraft(_ data: LoanWizardPayload?) -> LoanWizardDraft {
        let now = Int(Date().timeIntervalSince1970 * 1000)
        let revision = max(now, (savedDraft?.version.revision ?? 0) + 1)
        return LoanWizardDraft(version: LoanWizardVersion(revision: revision, data: data), pending: true)
    }

    private func persistDraft(flush: Bool = false, explicit: Bool = false, step: LoanApplicationStep? = nil) {
        guard didPrefill, !didSubmit, let key = draftKey,
              key == appState.loanWizardDraftKey(package.packageVersionId) else { return }
        var data = wizardPayload
        if let step { data.step = step }
        if let previous = lastPayload, !data.hasSameInputs(as: previous) {
            requestId = UUID().uuidString
            data.requestId = requestId
        }
        if lastPayload != data || (explicit && savedDraft?.version.data == nil) {
            lastPayload = data
            let pending = nextDraft(data)
            savedDraft = pending
            do {
                try pending.save(key: key)
                draftMessage = "Đã lưu trên máy · Đang đồng bộ"
            } catch {
                draftMessage = "Chưa lưu được trên máy · Đang thử đồng bộ"
            }
            queueDraftSync(flush: flush)
        } else if flush, savedDraft?.pending == true {
            queueDraftSync(flush: true)
        } else if explicit {
            draftMessage = "Đã lưu bản nháp"
        }
    }

    private func queueDraftSync(flush: Bool) {
        draftSyncTask?.cancel()
        guard let key = draftKey, let entry = savedDraft, entry.pending,
              appState.loanWizardDraftKey(package.packageVersionId) == key else { return }
        draftSyncTask = Task {
            if !flush {
                do { try await Task.sleep(for: .milliseconds(500)) } catch { return }
            }
            let background = flush ? UIApplication.shared.beginBackgroundTask(withName: "FinTrust draft sync") : .invalid
            defer {
                if background != .invalid { UIApplication.shared.endBackgroundTask(background) }
            }
            let result = await appState.saveLoanWizardDraft(entry.version, for: package.packageVersionId)
            guard !Task.isCancelled, savedDraft?.version.revision == entry.version.revision,
                  appState.loanWizardDraftKey(package.packageVersionId) == key else { return }
            if case .success(let version) = result {
                let synced = LoanWizardDraft(version: version, pending: false)
                savedDraft = synced
                try? synced.save(key: key)
                if version.data != nil {
                    draftMessage = version.revision == entry.version.revision ? "Đã lưu bản nháp"
                        : "Bản nháp có cập nhật từ thiết bị khác. Mở lại để xem."
                }
            } else {
                draftMessage = "Chưa đồng bộ bản nháp. Sẽ thử lại khi có kết nối."
            }
        }
    }

    private func clearSubmittedDraft() {
        guard let key = draftKey, key == appState.loanWizardDraftKey(package.packageVersionId) else { return }
        didSubmit = true
        let cleared = nextDraft(nil)
        savedDraft = cleared
        try? cleared.save(key: key)
        queueDraftSync(flush: true)
    }

    private func makeConfirmation(amount: Int, term: Int, account: DemoBankAccount) -> DraftApplication {
        DraftApplication(package: package, amountVnd: amount, termMonths: term, payoutAccountId: account.id,
                         payoutAccountLabel: account.displayLabel, requestId: requestId, loanProfileDraft: draft)
    }

    // MARK: - Step Indicator

    private var stepIndicatorBar: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                HStack {
                    Text("Bước \(currentStep.rawValue)/\(LoanApplicationStep.allCases.count): \(currentStep.titleVi)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(BrandColors.textPrimary)
                    Spacer()
                    Text("* Bắt buộc")
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                }

                HStack(spacing: BrandSpacing.xs) {
                    ForEach(LoanApplicationStep.allCases) { step in
                        let isCurrent = step == currentStep
                        let isCompleted = step.rawValue < currentStep.rawValue
                        Button {
                            if step.rawValue < currentStep.rawValue {
                                fieldErrors = [:]
                                currentStep = step
                            }
                        } label: {
                            VStack(spacing: 4) {
                                Capsule()
                                    .fill(isCurrent || isCompleted ? BrandColors.green : BrandColors.border)
                                    .frame(height: 5)
                                Text(step.shortTitleVi)
                                    .font(.caption2.weight(isCurrent ? .semibold : .regular))
                                    .foregroundStyle(isCurrent ? BrandColors.greenDeep : BrandColors.textSecondary)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.8)
                            }
                        }
                        .buttonStyle(.plain)
                        .disabled(step.rawValue >= currentStep.rawValue)
                        .accessibilityLabel("Bước \(step.rawValue): \(step.titleVi)")
                    }
                }
            }
        }
        .accessibilityIdentifier("loan-wizard-step-indicator")
    }

    // MARK: - Step 1: Cá nhân & liên hệ

    private var step1PersonalSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader(
                        "1. Thông tin cá nhân & liên hệ",
                        subtitle: "Thông tin đã xác minh được điền sẵn, bạn có thể kiểm tra và bổ sung."
                    )

                    FTFormField(label: "Họ và tên *", errorText: fieldErrors["borrower_name"]) {
                        TextField("Nguyễn Văn A", text: $draft.borrowerName)
                            .textContentType(.name)
                            .accessibilityIdentifier("loan-field-borrower-name")
                    }

                    FTFormField(label: "Ngày sinh (dd/mm/yyyy) *", errorText: fieldErrors["borrower_dob"]) {
                        TextField("01/01/1995", text: $draft.borrowerDob)
                            .keyboardType(.numbersAndPunctuation)
                            .accessibilityIdentifier("loan-field-borrower-dob")
                    }

                    FTFormField(label: "Số CCCD / hộ chiếu *", errorText: fieldErrors["borrower_id"]) {
                        TextField("040195001234", text: $draft.borrowerId)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .monospacedDigit()
                            .accessibilityIdentifier("loan-field-borrower-id")
                    }

                    HStack(spacing: BrandSpacing.sm) {
                        FTFormField(label: "Ngày cấp (tùy chọn)", errorText: fieldErrors["borrower_id_issue_date"]) {
                            TextField("dd/mm/yyyy", text: $draft.borrowerIdIssueDate)
                                .keyboardType(.numbersAndPunctuation)
                        }
                        FTFormField(label: "Nơi cấp (tùy chọn)", errorText: fieldErrors["borrower_id_issue_place"]) {
                            TextField("Cục CS QLHC", text: $draft.borrowerIdIssuePlace)
                        }
                    }

                    FTFormField(label: "Địa chỉ thường trú *", errorText: fieldErrors["borrower_address"]) {
                        TextField("Số nhà, phường/xã, quận/huyện, tỉnh/TP", text: $draft.borrowerAddress)
                            .textContentType(.fullStreetAddress)
                            .accessibilityIdentifier("loan-field-borrower-address")
                    }

                    FTFormField(label: "Nơi ở hiện tại (tùy chọn, nếu khác thường trú)", errorText: fieldErrors["borrower_current_address"]) {
                        TextField("Để trống nếu trùng địa chỉ thường trú", text: $draft.borrowerCurrentAddress)
                    }

                    FTFormField(label: "Di động *", errorText: fieldErrors["borrower_phone"]) {
                        TextField("0901234567", text: $draft.borrowerPhone)
                            .keyboardType(.phonePad)
                            .textContentType(.telephoneNumber)
                            .accessibilityIdentifier("loan-field-borrower-phone")
                    }

                    HStack(spacing: BrandSpacing.sm) {
                        FTFormField(label: "ĐT nhà (tùy chọn)", errorText: fieldErrors["borrower_home_phone"]) {
                            TextField("Số máy bàn", text: $draft.borrowerHomePhone)
                                .keyboardType(.phonePad)
                        }
                        FTFormField(label: "ĐT cơ quan (tùy chọn)", errorText: fieldErrors["borrower_work_phone"]) {
                            TextField("Số cơ quan", text: $draft.borrowerWorkPhone)
                                .keyboardType(.phonePad)
                        }
                    }

                    FTFormField(label: "Email *", errorText: fieldErrors["borrower_email"]) {
                        TextField("ban@example.com", text: $draft.borrowerEmail)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .textContentType(.emailAddress)
                            .accessibilityIdentifier("loan-field-borrower-email")
                    }

                    FTFormField(label: "Nghề nghiệp *", errorText: fieldErrors["borrower_occupation"]) {
                        TextField("Ví dụ: Kỹ sư phần mềm", text: $draft.borrowerOccupation)
                            .accessibilityIdentifier("loan-field-borrower-occupation")
                    }

                    Divider()

                    pickerRow(title: "Trình độ học vấn *", selection: $draft.education) { $0.labelVi }
                    pickerRow(title: "Tình trạng nơi ở *", selection: $draft.housing) { $0.labelVi }
                    pickerRow(title: "Tình trạng hôn nhân *", selection: $draft.maritalStatus) { $0.labelVi }

                    FTFormField(label: "Số người phụ thuộc kinh tế (tùy chọn)", errorText: fieldErrors["dependents_count"]) {
                        TextField("0", text: $draft.dependentsCount)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                    }
                }
            }

            if draft.showsSpouseSection {
                FTCard(accentColor: BrandColors.green) {
                    VStack(alignment: .leading, spacing: BrandSpacing.md) {
                        FTSectionHeader(
                            "Thông tin vợ / chồng",
                            subtitle: "Bắt buộc khi tình trạng hôn nhân là Có gia đình."
                        )

                        FTFormField(label: "Họ và tên vợ/chồng *", errorText: fieldErrors["spouse_name"]) {
                            TextField("Họ và tên", text: $draft.spouseName)
                                .accessibilityIdentifier("loan-field-spouse-name")
                        }

                        FTFormField(label: "Di động vợ/chồng *", errorText: fieldErrors["spouse_phone"]) {
                            TextField("0901234567", text: $draft.spousePhone)
                                .keyboardType(.phonePad)
                                .accessibilityIdentifier("loan-field-spouse-phone")
                        }

                        HStack(spacing: BrandSpacing.sm) {
                            FTFormField(label: "Ngày sinh (tùy chọn)", errorText: fieldErrors["spouse_dob"]) {
                                TextField("dd/mm/yyyy", text: $draft.spouseDob)
                                    .keyboardType(.numbersAndPunctuation)
                            }
                            FTFormField(label: "Số CCCD (tùy chọn)", errorText: fieldErrors["spouse_id"]) {
                                TextField("CCCD / hộ chiếu", text: $draft.spouseId)
                                    .textInputAutocapitalization(.characters)
                                    .autocorrectionDisabled()
                            }
                        }

                        FTFormField(label: "Email vợ/chồng (tùy chọn)", errorText: fieldErrors["spouse_email"]) {
                            TextField("email@example.com", text: $draft.spouseEmail)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }

                        FTFormField(label: "Nghề nghiệp / Nơi công tác (tùy chọn)", errorText: fieldErrors["spouse_occupation"]) {
                            TextField("Nghề nghiệp", text: $draft.spouseOccupation)
                        }

                        FTFormField(label: "Đơn vị công tác vợ/chồng (tùy chọn)", errorText: fieldErrors["spouse_employer"]) {
                            TextField("Tên công ty", text: $draft.spouseEmployer)
                        }
                    }
                }
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    Toggle("Có bảo hiểm nhân thọ (tùy chọn)", isOn: $draft.hasLifeInsurance)
                        .tint(BrandColors.green)
                        .font(.subheadline.weight(.medium))
                        .accessibilityIdentifier("loan-toggle-life-insurance")

                    if draft.hasLifeInsurance {
                        FTFormField(label: "Công ty bảo hiểm *", errorText: fieldErrors["life_insurance_provider"]) {
                            TextField("Ví dụ: Bảo Việt Nhân Thọ", text: $draft.lifeInsuranceProvider)
                                .accessibilityIdentifier("loan-field-insurance-provider")
                        }
                        FTFormField(label: "Giá trị bảo hiểm (VND) *", errorText: fieldErrors["life_insurance_value"]) {
                            TextField("Ví dụ: 500000000", text: $draft.lifeInsuranceValue)
                                .keyboardType(.numberPad)
                                .monospacedDigit()
                                .accessibilityIdentifier("loan-field-insurance-value")
                        }
                    }
                }
            }
        }
    }

    // MARK: - Step 2: Việc làm & thu nhập / chi phí

    private var step2EmploymentSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader(
                        "2. Đơn vị công tác & hợp đồng",
                        subtitle: "Tắt mục này nếu bạn kinh doanh tự do không có đơn vị quản lý."
                    )

                    Toggle("Có đơn vị công tác / hợp đồng lao động", isOn: $draft.hasEmployerDetails)
                        .tint(BrandColors.green)
                        .font(.subheadline.weight(.medium))
                        .accessibilityIdentifier("loan-toggle-employer")

                    if draft.hasEmployerDetails {
                        FTFormField(label: "Tên đơn vị công tác *", errorText: fieldErrors["employer_name"]) {
                            TextField("Công ty / Cơ quan", text: $draft.employerName)
                                .accessibilityIdentifier("loan-field-employer-name")
                        }

                        FTFormField(label: "Vị trí / chức danh công tác *", errorText: fieldErrors["employment_position"]) {
                            TextField("Ví dụ: Chuyên viên", text: $draft.employmentPosition)
                                .accessibilityIdentifier("loan-field-employment-position")
                        }

                        FTFormField(label: "Địa chỉ nơi công tác (tùy chọn)", errorText: fieldErrors["employer_address"]) {
                            TextField("Địa chỉ cơ quan", text: $draft.employerAddress)
                        }

                        HStack(spacing: BrandSpacing.sm) {
                            FTFormField(label: "Lĩnh vực (tùy chọn)", errorText: fieldErrors["industry"]) {
                                TextField("CNTT, Thương mại...", text: $draft.industry)
                            }
                            FTFormField(label: "Kinh nghiệm (tùy chọn)", errorText: fieldErrors["employment_experience"]) {
                                TextField("3 năm", text: $draft.employmentExperience)
                            }
                        }

                        FTFormField(label: "Loại hình cơ quan (tùy chọn)", errorText: fieldErrors["employer_type"]) {
                            TextField("Doanh nghiệp tư nhân / Nhà nước", text: $draft.employerType)
                        }

                        pickerRow(title: "Loại hợp đồng lao động", selection: $draft.contractType) { $0.labelVi }

                        if draft.contractType != .indefinite {
                            FTFormField(label: "Ngày hết hạn hợp đồng (tùy chọn)", errorText: fieldErrors["contract_expiry"]) {
                                TextField("dd/mm/yyyy", text: $draft.contractExpiry)
                                    .keyboardType(.numbersAndPunctuation)
                            }
                        }
                    }

                    FTFormField(label: "Ngân hàng nhận lương (tùy chọn)", errorText: fieldErrors["salary_bank"]) {
                        TextField("Ví dụ: Vietcombank", text: $draft.salaryBank)
                    }
                }
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader("Thu nhập & chi phí hàng tháng (VND)")

                    FTFormField(
                        label: "Lương sau thuế hàng tháng *",
                        helperText: LoanProfileDraft.parseDigits(draft.monthlySalary).map { FinTrustFormatters.vnd($0) },
                        errorText: fieldErrors["monthly_salary"]
                    ) {
                        TextField("Ví dụ: 18000000", text: $draft.monthlySalary)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                            .accessibilityIdentifier("loan-field-monthly-salary")
                    }

                    FTFormField(
                        label: "Thu nhập hợp pháp khác (tùy chọn)",
                        helperText: LoanProfileDraft.parseDigits(draft.monthlyOtherIncome).map { FinTrustFormatters.vnd($0) },
                        errorText: fieldErrors["monthly_other_income"]
                    ) {
                        TextField("0", text: $draft.monthlyOtherIncome)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                    }

                    Divider()

                    FTFormField(
                        label: "Chi phí sinh hoạt hàng tháng *",
                        helperText: LoanProfileDraft.parseDigits(draft.monthlyLivingExpenses).map { FinTrustFormatters.vnd($0) },
                        errorText: fieldErrors["monthly_living_expenses"]
                    ) {
                        TextField("Ví dụ: 7000000", text: $draft.monthlyLivingExpenses)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                            .accessibilityIdentifier("loan-field-monthly-living")
                    }

                    FTFormField(
                        label: "Chi phí khác (tùy chọn)",
                        helperText: LoanProfileDraft.parseDigits(draft.monthlyOtherExpenses).map { FinTrustFormatters.vnd($0) },
                        errorText: fieldErrors["monthly_other_expenses"]
                    ) {
                        TextField("0", text: $draft.monthlyOtherExpenses)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                    }

                    if let net = draft.computedMonthlyNetIncomeVnd {
                        Divider()
                        FTKeyValueRow(
                            "Thu nhập ròng ước tính",
                            value: FinTrustFormatters.vnd(net),
                            emphasize: true,
                            valueColor: net >= 0 ? BrandColors.greenDeep : BrandColors.danger
                        )
                    }
                }
            }
        }
    }

    // MARK: - Step 3: Nghĩa vụ nợ & lịch sử quá hạn

    private var step3DebtsSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader(
                        "3. Nghĩa vụ nợ hiện tại",
                        subtitle: "Khai báo tối đa 3 khoản vay/thẻ tín dụng đang có (nếu áp dụng)."
                    )

                    Toggle("Đang có khoản nợ / nghĩa vụ tín dụng khác", isOn: $draft.hasExistingDebts)
                        .tint(BrandColors.green)
                        .font(.subheadline.weight(.medium))
                        .accessibilityIdentifier("loan-toggle-existing-debts")

                    if draft.hasExistingDebts {
                        FTFormField(
                            label: "Tổng nghĩa vụ trả nợ hàng tháng (VND, tùy chọn)",
                            helperText: LoanProfileDraft.parseDigits(draft.monthlyDebtObligation).map { FinTrustFormatters.vnd($0) },
                        errorText: fieldErrors["monthly_debt_obligation"]
                        ) {
                            TextField("Ví dụ: 3000000", text: $draft.monthlyDebtObligation)
                                .keyboardType(.numberPad)
                                .monospacedDigit()
                        }

                        ForEach(draft.existingDebts.indices, id: \.self) { idx in
                            let num = idx + 1
                            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                                HStack {
                                    Text("Khoản nợ \(num)")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(BrandColors.textPrimary)
                                    Spacer()
                                    if draft.existingDebts.count > 1 {
                                        Button("Xóa", role: .destructive) {
                                            draft.existingDebts.remove(at: idx)
                                        }
                                        .font(.caption.weight(.medium))
                                    }
                                }

                                FTFormField(
                                    label: "Tổ chức tín dụng *",
                                    errorText: fieldErrors["debt_\(num)_lender"]
                                ) {
                                    TextField("Tên ngân hàng / công ty tài chính", text: $draft.existingDebts[idx].lender)
                                        .accessibilityIdentifier("loan-field-debt-\(num)-lender")
                                }

                                HStack(spacing: BrandSpacing.sm) {
                                    FTFormField(label: "Hạn mức (VND)", errorText: fieldErrors["debt_\(num)_limit_vnd"]) {
                                        TextField("50000000", text: $draft.existingDebts[idx].limitVnd)
                                            .keyboardType(.numberPad)
                                            .monospacedDigit()
                                    }
                                    FTFormField(
                                        label: "Dư nợ (VND) *",
                                        errorText: fieldErrors["debt_\(num)_balance_vnd"]
                                    ) {
                                        TextField("20000000", text: $draft.existingDebts[idx].balanceVnd)
                                            .keyboardType(.numberPad)
                                            .monospacedDigit()
                                    }
                                }

                                HStack(spacing: BrandSpacing.sm) {
                                    FTFormField(label: "Kỳ hạn (tùy chọn)", errorText: fieldErrors["debt_\(num)_term"]) {
                                        TextField("12 tháng", text: $draft.existingDebts[idx].term)
                                    }
                                    FTFormField(label: "Bảo đảm (tùy chọn)", errorText: fieldErrors["debt_\(num)_security"]) {
                                        TextField("Tín chấp / Thế chấp", text: $draft.existingDebts[idx].security)
                                    }
                                }
                            }
                            .padding(BrandSpacing.sm)
                            .background(
                                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                    .fill(BrandColors.surfaceMuted)
                            )
                        }

                        if draft.existingDebts.count < 3 {
                            FTSecondaryButton("Thêm khoản nợ (\(draft.existingDebts.count)/3)", systemImage: "plus.circle") {
                                draft.existingDebts.append(ExistingDebtEntry())
                            }
                        }
                    }
                }
            }

            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                    FTSectionHeader("Lịch sử quá hạn tín dụng")
                    pickerRow(title: "Tình trạng quá hạn *", selection: $draft.overdueHistory) { $0.labelVi }
                }
            }
        }
    }

    // MARK: - Step 4: Mục đích vay & nguồn trả nợ + Khoản vay đề nghị

    private var step4PurposeAndLoanSection: some View {
        VStack(alignment: .leading, spacing: BrandSpacing.md) {
            FTCard {
                VStack(alignment: .leading, spacing: BrandSpacing.md) {
                    FTSectionHeader("4. Mục đích vay & nguồn trả nợ")

                    FTFormField(label: "Mục đích vay vốn *", errorText: fieldErrors["loan_purpose"]) {
                        TextField("Ví dụ: Mua sắm thiết bị gia đình", text: $draft.loanPurpose)
                            .accessibilityIdentifier("loan-field-purpose")
                    }

                    FTFormField(label: "Nguồn trả nợ *", errorText: fieldErrors["repayment_source"]) {
                        TextField("Ví dụ: Lương hàng tháng từ công ty", text: $draft.repaymentSource)
                            .accessibilityIdentifier("loan-field-repayment-source")
                    }

                    pickerRow(title: "Hình thức thanh toán dự kiến *", selection: $draft.repaymentPreference) { $0.labelVi }
                }
            }

            formInputsCard

            if let liveEstimate {
                estimatePreviewCard(liveEstimate)
            }
        }
    }

    // MARK: - Navigation Buttons

    private func navigationButtons(scrollProxy: ScrollViewProxy) -> some View {
        VStack(spacing: BrandSpacing.sm) {
            if currentStep == .purpose {
                FTPrimaryButton("Xem lại và xác nhận", systemImage: "arrow.right.circle.fill") {
                    validateStepAndAdvance(scrollProxy: scrollProxy)
                }
                .accessibilityIdentifier("application-form-continue-cta")
            } else {
                FTPrimaryButton("Tiếp tục", systemImage: "arrow.right.circle.fill") {
                    validateStepAndAdvance(scrollProxy: scrollProxy)
                }
                .accessibilityIdentifier("application-step-next-cta")
            }

            if currentStep.rawValue > LoanApplicationStep.personal.rawValue {
                FTSecondaryButton("Quay lại bước trước", systemImage: "chevron.left") {
                    fieldErrors = [:]
                    if let prev = LoanApplicationStep(rawValue: currentStep.rawValue - 1) {
                        currentStep = prev
                        withAnimation { scrollProxy.scrollTo("wizard-top", anchor: .top) }
                    }
                }
                .accessibilityIdentifier("application-step-back-cta")
            }
        }
    }

    private func validationErrors(for step: LoanApplicationStep) -> [String: String] {
        var errors = draft.validate(step: step)
        guard step == .purpose else { return errors }

        let loanErrors = LoanEstimator.validate(amountVnd: parsedAmount, termMonths: parsedTerm, against: package.terms)
        errors.merge(loanErrors) { current, _ in current }
        if parsedAmount == nil { errors["amountVnd"] = "Nhập số tiền vay bằng VND nguyên." }
        if parsedTerm == nil { errors["termMonths"] = "Nhập kỳ hạn bằng số tháng nguyên." }
        if selectedPayoutAccount == nil {
            errors["payoutAccountId"] = appState.linkedBankAccounts.isEmpty
                ? "Vui lòng liên kết tài khoản ngân hàng nhận giải ngân."
                : "Tài khoản đã chọn không còn khả dụng. Vui lòng chọn lại."
        }
        return errors
    }

    private func firstInvalidStep(through lastStep: LoanApplicationStep) -> LoanApplicationStep? {
        LoanApplicationStep.inputSteps.first {
            $0.rawValue <= lastStep.rawValue && !validationErrors(for: $0).isEmpty
        }
    }

    private func validateStepAndAdvance(scrollProxy: ScrollViewProxy) {
        dismissKeyboard()
        if let invalidStep = firstInvalidStep(through: currentStep) {
            currentStep = invalidStep
            fieldErrors = validationErrors(for: invalidStep)
            withAnimation { scrollProxy.scrollTo("wizard-top", anchor: .top) }
            return
        }
        fieldErrors = [:]

        if currentStep == .purpose {
            guard let amount = parsedAmount, let term = parsedTerm,
                  let payoutAccount = selectedPayoutAccount else { return }
            selectedPayoutAccountId = payoutAccount.id
            persistDraft(flush: true, step: .review)
            confirmationRequest = makeConfirmation(amount: amount, term: term, account: payoutAccount)
        } else if let next = LoanApplicationStep(rawValue: currentStep.rawValue + 1) {
            currentStep = next
            withAnimation { scrollProxy.scrollTo("wizard-top", anchor: .top) }
        }
    }

    private func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    private func returnToEditor(_ requestedStep: LoanApplicationStep?, _ errors: [String: String]) {
        let invalidStep = LoanApplicationStep.inputSteps.first { step in
            errors.keys.contains { LoanApplicationStep.inputStep(for: $0) == step }
        }
        currentStep = requestedStep ?? invalidStep ?? .purpose
        fieldErrors = errors.filter { LoanApplicationStep.inputStep(for: $0.key) == currentStep }
        confirmationRequest = nil
        editorScrollRevision += 1
        persistDraft(flush: true)
    }

    // MARK: - Helpers

    private func pickerRow<Option: Hashable & CaseIterable & Identifiable>(
        title: String,
        selection: Binding<Option>,
        label: @escaping (Option) -> String
    ) -> some View where Option.AllCases: RandomAccessCollection {
        VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
            Text(title)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(BrandColors.textPrimary)
            Picker(title, selection: selection) {
                ForEach(Array(Option.allCases)) { option in
                    Text(label(option)).tag(option)
                }
            }
            .pickerStyle(.menu)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .padding(.horizontal, BrandSpacing.sm)
            .background(
                RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                    .fill(BrandColors.surfaceMuted)
            )
        }
    }

    private var packageSummaryStrip: some View {
        let cleanName = FTDisplaySanitizer.cleanPackageName(package.name)
        let cleanOrg = FTDisplaySanitizer.cleanOrganization(package.organization.name)

        return FTCard(accentColor: BrandColors.greenDeep) {
            VStack(alignment: .leading, spacing: BrandSpacing.xxs) {
                if let cleanOrg {
                    Text(cleanOrg)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(BrandColors.green)
                }
                Text(cleanName)
                    .font(.headline)
                    .foregroundStyle(BrandColors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: BrandSpacing.sm) {
                    Text("Lãi suất \(FinTrustFormatters.annualRatePercent(package.terms.annualInterestPct))")
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(BrandColors.greenDeep)

                    Text("·")
                        .foregroundStyle(BrandColors.textMuted)
                        .accessibilityHidden(true)

                    Text(package.terms.repaymentMethod.shortLabelVi)
                        .font(.caption)
                        .foregroundStyle(BrandColors.textSecondary)
                }
            }
        }
    }

    private var formInputsCard: some View {
        FTCard {
            VStack(alignment: .leading, spacing: BrandSpacing.md) {
                FTSectionHeader("Thông tin khoản vay đề nghị")

                FTFormField(
                    label: "Số tiền muốn vay (VND) *",
                    helperText: "Giới hạn: \(FinTrustFormatters.compactMillionVnd(package.terms.minAmountVnd)) – \(FinTrustFormatters.compactMillionVnd(package.terms.maxAmountVnd))"
                        + (parsedAmount.map { " · Đang nhập: \(FinTrustFormatters.vnd($0))" } ?? ""),
                    errorText: fieldErrors["amountVnd"]
                ) {
                    TextField("Ví dụ: 20000000", text: $amountText)
                        .keyboardType(.numberPad)
                        .monospacedDigit()
                        .accessibilityLabel("Số tiền muốn vay tính bằng VND")
                        .accessibilityIdentifier("application-amount-field")
                }

                Divider()

                FTFormField(
                    label: "Kỳ hạn vay (tháng) *",
                    helperText: "Kỳ hạn hợp lệ: \(package.terms.minTermMonths) – \(package.terms.maxTermMonths) tháng",
                    errorText: fieldErrors["termMonths"]
                ) {
                    HStack(spacing: BrandSpacing.sm) {
                        TextField("Ví dụ: 12", text: $termText)
                            .keyboardType(.numberPad)
                            .monospacedDigit()
                            .accessibilityLabel("Kỳ hạn vay tính bằng tháng")
                            .accessibilityIdentifier("application-term-field")

                        Stepper(
                            "",
                            value: Binding(
                                get: { parsedTerm ?? package.terms.minTermMonths },
                                set: { newValue in
                                    let clamped = min(max(newValue, package.terms.minTermMonths), package.terms.maxTermMonths)
                                    termText = "\(clamped)"
                                }
                            ),
                            in: package.terms.minTermMonths...package.terms.maxTermMonths
                        )
                        .labelsHidden()
                    }
                }

                Divider()

                VStack(alignment: .leading, spacing: BrandSpacing.xs) {
                    Text("Tài khoản nhận giải ngân *")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(BrandColors.textPrimary)

                    if appState.linkedBankAccounts.isEmpty {
                        FTInlineBanner(
                            tone: .danger,
                            message: "Chưa có tài khoản ngân hàng đã liên kết. Vui lòng liên kết tài khoản trước khi nộp hồ sơ."
                        )
                    } else if appState.linkedBankAccounts.count == 1, let single = selectedPayoutAccount {
                        HStack(spacing: BrandSpacing.sm) {
                            Image(systemName: "building.columns.fill")
                                .foregroundStyle(BrandColors.green)
                                .accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(FTDisplaySanitizer.clean(single.displayLabel))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(BrandColors.textPrimary)
                                Text(FTDisplaySanitizer.clean(single.accountPurpose))
                                    .font(.caption)
                                    .foregroundStyle(BrandColors.textSecondary)
                            }
                            Spacer()
                            if single.isPrimary {
                                StatusBadge(
                                    label: "Chính",
                                    systemImage: "star.fill",
                                    foreground: BrandColors.success,
                                    background: BrandColors.successSoft
                                )
                            }
                        }
                        .padding(BrandSpacing.sm)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.surfaceMuted)
                        )
                    } else {
                        Picker("Tài khoản nhận giải ngân", selection: $selectedPayoutAccountId) {
                            if !appState.linkedBankAccounts.contains(where: { $0.id == selectedPayoutAccountId }) {
                                Text("Chọn tài khoản nhận giải ngân").tag(selectedPayoutAccountId)
                            }
                            ForEach(appState.linkedBankAccounts) { account in
                                let cleanLabel = FTDisplaySanitizer.clean(account.displayLabel)
                                Text("\(cleanLabel)\(account.isPrimary ? " (Chính)" : "")")
                                    .tag(account.id)
                            }
                        }
                        .pickerStyle(.menu)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .padding(.horizontal, BrandSpacing.sm)
                        .background(
                            RoundedRectangle(cornerRadius: BrandRadius.button, style: .continuous)
                                .fill(BrandColors.surfaceMuted)
                        )
                        .accessibilityIdentifier("payout-account-picker")
                    }

                    if let error = fieldErrors["payoutAccountId"] {
                        Label(error, systemImage: "exclamationmark.circle.fill")
                            .font(.caption)
                            .foregroundStyle(BrandColors.danger)
                    }
                }
            }
        }
    }

    private func estimatePreviewCard(_ estimate: Estimate) -> some View {
        FTCard(accentColor: BrandColors.green) {
            VStack(alignment: .leading, spacing: BrandSpacing.sm) {
                FTSectionHeader("Ước tính khoản trả", subtitle: "Tham khảo theo lãi suất công bố.")

                FTKeyValueRow(
                    package.terms.repaymentMethod == .equalPrincipal ? "Kỳ đầu ước tính" : "Ước tính/tháng",
                    value: FinTrustFormatters.vnd(estimate.monthlyVnd),
                    emphasize: true,
                    valueColor: BrandColors.greenDeep
                )
                Divider()
                FTKeyValueRow("Tổng lãi ước tính", value: FinTrustFormatters.vnd(estimate.totalInterestVnd))
                Divider()
                FTKeyValueRow("Tổng phải trả ước tính", value: FinTrustFormatters.vnd(estimate.totalPaidVnd), emphasize: true)
            }
        }
    }
}
