-- FinTrust v0.2 | PostgreSQL 15+ | fresh development database only
-- Run as migration owner; do NOT expose private schema to clients.
BEGIN;
CREATE SCHEMA fintrust;
SET LOCAL search_path TO fintrust, public;

-- 01. Tài khoản và tổ chức | Tài khoản cá nhân; xác thực qua Auth Provider hoặc backend riêng.
CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_subject text UNIQUE, email text NOT NULL, phone_ciphertext bytea, display_name text NOT NULL, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','CLOSED')), email_verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 01. Tài khoản và tổ chức | Danh mục vai trò theo phạm vi.
CREATE TABLE roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE, scope text NOT NULL CHECK (scope IN ('PLATFORM','ORGANIZATION')), description text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, scope)
);

-- 01. Tài khoản và tổ chức | Danh mục quyền nghiệp vụ.
CREATE TABLE permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE, description text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 01. Tài khoản và tổ chức | Quyền của từng vai trò.
CREATE TABLE role_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES roles(id), permission_id uuid NOT NULL REFERENCES permissions(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (role_id, permission_id)
);

-- 01. Tài khoản và tổ chức | Vai trò cấp nền tảng: BORROWER, PLATFORM_ADMIN.
CREATE TABLE user_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id), role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'PLATFORM' CHECK (scope = 'PLATFORM'),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (role_id, scope) REFERENCES roles(id, scope), UNIQUE (user_id, role_id)
);

-- 01. Tài khoản và tổ chức | Ngân hàng / công ty tài chính; không phải tài khoản đăng nhập.
CREATE TABLE organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE, legal_name text NOT NULL, public_name text NOT NULL, organization_type text NOT NULL CHECK (organization_type IN ('BANK','FINANCE_COMPANY')), registration_no text UNIQUE, description text, logo_url text, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED','CLOSED')), created_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 01. Tài khoản và tổ chức | Mỗi nhân viên có một tài khoản; quyền theo tổ chức.
CREATE TABLE organization_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id), user_id uuid NOT NULL REFERENCES users(id), role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'ORGANIZATION' CHECK (scope = 'ORGANIZATION'), status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (role_id, scope) REFERENCES roles(id,scope), UNIQUE (organization_id,user_id), UNIQUE (id,organization_id)
);

-- 01. Tài khoản và tổ chức | Lời mời nhân viên, lưu token hash.
CREATE TABLE organization_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id), email text NOT NULL, role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'ORGANIZATION' CHECK (scope = 'ORGANIZATION'), invited_by uuid NOT NULL, token_hash bytea NOT NULL UNIQUE, expires_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REVOKED','EXPIRED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (role_id,scope) REFERENCES roles(id,scope), FOREIGN KEY (invited_by,organization_id) REFERENCES organization_members(id,organization_id)
);

-- 01. Tài khoản và tổ chức | Hồ sơ xác minh tổ chức; object key riêng tư, lịch sử duyệt.
CREATE TABLE organization_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id), document_refs jsonb NOT NULL DEFAULT '[]', status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')), reviewed_by uuid REFERENCES users(id), reviewed_at timestamptz, reason text, is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 02. Người vay, eKYC, tích hợp | Hồ sơ người vay Việt Nam hoặc người nước ngoài.
CREATE TABLE borrower_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL UNIQUE REFERENCES users(id), legal_name_ciphertext bytea, birth_date_ciphertext bytea, nationality char(2), residence_country char(2), status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 02. Người vay, eKYC, tích hợp | Danh mục nguồn dữ liệu/giải ngân; đối tác không cần role UI.
CREATE TABLE data_providers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE, name text NOT NULL, kind text NOT NULL CHECK (kind IN ('IDENTITY','BANK','CREDIT','PAYMENT')), mode text NOT NULL CHECK (mode IN ('MOCK','SANDBOX','LIVE')), organization_id uuid REFERENCES organizations(id), status text NOT NULL DEFAULT 'ACTIVE', config_ref text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 02. Người vay, eKYC, tích hợp | Lịch sử eKYC, chỉ lưu dữ liệu tối thiểu đã mã hóa.
CREATE TABLE identity_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), method text NOT NULL CHECK (method IN ('VNEID','PASSPORT','OTHER')), external_ref text, identity_ciphertext bytea, document_ref text, status text NOT NULL CHECK (status IN ('PENDING','VERIFIED','FAILED','EXPIRED')), verified_at timestamptz, expires_at timestamptz, is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 02. Người vay, eKYC, tích hợp | Quyền thu thập/chia sẻ theo mục đích, nguồn, phạm vi và thời hạn.
CREATE TABLE data_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid REFERENCES data_providers(id), recipient_org_id uuid REFERENCES organizations(id), purpose text NOT NULL CHECK (purpose IN ('BANK_READ','CREDIT_READ','ASSESSMENT','LENDER_SHARE','PAYMENT')), scopes text[] NOT NULL, policy_version text NOT NULL, granted_at timestamptz NOT NULL, expires_at timestamptz, revoked_at timestamptz, evidence_ref text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, borrower_id), CHECK (expires_at IS NULL OR expires_at > granted_at), CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

-- 02. Người vay, eKYC, tích hợp | Kết nối ngân hàng; secret_ref tham chiếu kho bí mật, không chứa access token.
CREATE TABLE bank_connections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), consent_id uuid NOT NULL, external_ref text, secret_ref text, status text NOT NULL CHECK (status IN ('CONNECTED','REVOKED','EXPIRED','ERROR')), connected_at timestamptz NOT NULL DEFAULT now(), last_synced_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), UNIQUE (id,borrower_id)
);

-- 02. Người vay, eKYC, tích hợp | Tài khoản thuộc kết nối; chỉ dùng số mask và ciphertext/reference.
CREATE TABLE bank_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL, connection_id uuid NOT NULL, provider_account_ref text NOT NULL, account_mask text NOT NULL, account_number_ciphertext bytea, holder_ciphertext bytea, account_type text NOT NULL, currency char(3) NOT NULL DEFAULT 'VND', verified_at timestamptz, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (connection_id,borrower_id) REFERENCES bank_connections(id,borrower_id), UNIQUE (connection_id,provider_account_ref), UNIQUE (id,borrower_id)
);

-- 02. Người vay, eKYC, tích hợp | Mỗi lần thu thập nguồn dữ liệu và tình trạng đầy đủ.
CREATE TABLE data_sync_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), consent_id uuid NOT NULL, status text NOT NULL CHECK (status IN ('PENDING','SUCCESS','PARTIAL','FAILED')), coverage jsonb NOT NULL DEFAULT '{}', started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, is_mock boolean NOT NULL DEFAULT true, error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), UNIQUE (id,borrower_id)
);

-- 02. Người vay, eKYC, tích hợp | Phạm vi ngân hàng cho phép FinTrust gọi API nghiệp vụ; không phải quyền sở hữu tiền.
CREATE TABLE lender_integration_authorizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id), provider_id uuid NOT NULL REFERENCES data_providers(id), scopes text[] NOT NULL, mode text NOT NULL CHECK (mode IN ('MOCK','SANDBOX','LIVE')), approval_mode text NOT NULL CHECK (approval_mode IN ('BANK_FINAL','BANK_AUTHORIZED_AUTO')), max_transfer_vnd bigint CHECK (max_transfer_vnd > 0), valid_from timestamptz NOT NULL, valid_until timestamptz, revoked_at timestamptz, agreement_ref text, secret_ref text, status text NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED','EXPIRED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id,provider_id), CHECK (valid_until IS NULL OR valid_until > valid_from)
);

-- 03. Dữ liệu tài chính và FHS | Số dư tại thời điểm thu thập, không ghi đè lịch sử.
CREATE TABLE bank_balance_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL, bank_account_id uuid NOT NULL, sync_run_id uuid NOT NULL, balance_vnd bigint NOT NULL, available_vnd bigint, observed_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (bank_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (bank_account_id,observed_at)
);

-- 03. Dữ liệu tài chính và FHS | Giao dịch ngân hàng đã chuẩn hóa; số tiền dương + chiều.
CREATE TABLE bank_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL, bank_account_id uuid NOT NULL, sync_run_id uuid NOT NULL, external_tx_ref text NOT NULL, direction text NOT NULL CHECK (direction IN ('IN','OUT')), amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), occurred_at timestamptz NOT NULL, category text, description_ciphertext bytea, is_internal_transfer boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (bank_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (bank_account_id,external_tx_ref)
);

-- 03. Dữ liệu tài chính và FHS | Báo cáo tín dụng theo thời điểm; không đồng nghĩa CIC đã cấp quyền.
CREATE TABLE credit_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL, sync_run_id uuid NOT NULL, external_report_ref text, observed_at timestamptz NOT NULL, total_debt_vnd bigint CHECK (total_debt_vnd >= 0), monthly_debt_payment_vnd bigint CHECK (monthly_debt_payment_vnd >= 0), active_loan_count integer CHECK (active_loan_count >= 0), credit_score numeric, worst_debt_group smallint CHECK (worst_debt_group BETWEEN 1 AND 5), completeness text NOT NULL CHECK (completeness IN ('COMPLETE','PARTIAL','UNKNOWN')), raw_report_ref text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (id,borrower_id)
);

-- 03. Dữ liệu tài chính và FHS | Chi tiết nghĩa vụ nợ bên ngoài FinTrust; snapshot theo báo cáo.
CREATE TABLE credit_obligations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_report_id uuid NOT NULL REFERENCES credit_reports(id), source_loan_ref text NOT NULL, creditor_name text, product_type text, outstanding_vnd bigint CHECK (outstanding_vnd >= 0), monthly_payment_vnd bigint CHECK (monthly_payment_vnd >= 0), debt_group smallint CHECK (debt_group BETWEEN 1 AND 5), status text, due_at date,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (credit_report_id,source_loan_ref)
);

-- 03. Dữ liệu tài chính và FHS | Tổng hợp dữ liệu đầu vào FHS có thời gian, độ đầy đủ và nguồn gốc.
CREATE TABLE financial_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), window_start date NOT NULL, window_end date NOT NULL, monthly_income_vnd bigint CHECK (monthly_income_vnd >= 0), monthly_expense_vnd bigint CHECK (monthly_expense_vnd >= 0), essential_expense_vnd bigint CHECK (essential_expense_vnd >= 0), liquid_assets_vnd bigint CHECK (liquid_assets_vnd >= 0), monthly_debt_payment_vnd bigint CHECK (monthly_debt_payment_vnd >= 0), total_debt_vnd bigint CHECK (total_debt_vnd >= 0), income_cv numeric(12,6), completeness text NOT NULL CHECK (completeness IN ('COMPLETE','PARTIAL','UNKNOWN')), is_mock boolean NOT NULL DEFAULT true, observed_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (window_end >= window_start), UNIQUE (id,borrower_id)
);

-- 03. Dữ liệu tài chính và FHS | Liên kết snapshot với những lần thu thập cụ thể.
CREATE TABLE snapshot_sources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id uuid NOT NULL, borrower_id uuid NOT NULL, sync_run_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (snapshot_id,sync_run_id)
);

-- 03. Dữ liệu tài chính và FHS | Phiên bản công thức, bảng quy đổi và trạng thái thẩm định.
CREATE TABLE fhs_model_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version text NOT NULL UNIQUE, weights jsonb NOT NULL, scoring_rules jsonb, status text NOT NULL CHECK (status IN ('DRAFT','DEMO','VALIDATED','RETIRED')), effective_at timestamptz, notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 03. Dữ liệu tài chính và FHS | Điểm FHS và các thành phần 0–100; bất biến theo mỗi lần tính.
CREATE TABLE fhs_assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL, snapshot_id uuid NOT NULL, model_version_id uuid NOT NULL REFERENCES fhs_model_versions(id), dti_ratio numeric(12,6), savings_ratio numeric(12,6), emergency_months numeric(12,6), income_cv numeric(12,6), d_score numeric(7,4) CHECK (d_score BETWEEN 0 AND 100), a_score numeric(7,4) CHECK (a_score BETWEEN 0 AND 100), r_score numeric(7,4) CHECK (r_score BETWEEN 0 AND 100), i_score numeric(7,4) CHECK (i_score BETWEEN 0 AND 100), fhs_score numeric(7,4) CHECK (fhs_score BETWEEN 0 AND 100), status text NOT NULL CHECK (status IN ('COMPLETE','INSUFFICIENT','ERROR')), is_fixture boolean NOT NULL DEFAULT false, calculated_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, explanation text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id), UNIQUE (id,borrower_id), CHECK (status <> 'COMPLETE' OR (fhs_score IS NOT NULL AND d_score IS NOT NULL AND a_score IS NOT NULL AND r_score IS NOT NULL AND i_score IS NOT NULL))
);

-- 03. Dữ liệu tài chính và FHS | Kết quả phân loại, giải thích AI và phiên bản model; không là quyết định cuối.
CREATE TABLE ai_analysis_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id uuid NOT NULL REFERENCES financial_snapshots(id), assessment_id uuid REFERENCES fhs_assessments(id), model_name text NOT NULL, prompt_version text, status text NOT NULL CHECK (status IN ('PENDING','SUCCESS','FAILED')), result jsonb, error_code text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 04. Marketplace và chính sách | Gói vay thuộc tổ chức; nội dung công khai và trạng thái.
CREATE TABLE loan_packages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organizations(id), created_by uuid NOT NULL, code text NOT NULL UNIQUE, name text NOT NULL, description text, purpose text, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISH_PENDING','OPEN','PAUSED','CLOSED','EXPIRED')), hidden_at timestamptz, execution_mode text NOT NULL DEFAULT 'STELLAR' CHECK (execution_mode IN ('STELLAR','DB_PREVIEW')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (created_by,organization_id) REFERENCES organization_members(id,organization_id), UNIQUE (id,organization_id)
);

-- 04. Marketplace và chính sách | Điều khoản bất biến sau công bố; hồ sơ tham chiếu phiên bản cố định.
CREATE TABLE loan_package_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id uuid NOT NULL REFERENCES loan_packages(id), version_no integer NOT NULL CHECK (version_no > 0), min_amount_vnd bigint NOT NULL CHECK (min_amount_vnd > 0), max_amount_vnd bigint NOT NULL, annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), min_term_months integer NOT NULL CHECK (min_term_months > 0), max_term_months integer NOT NULL, repayment_method text NOT NULL, approval_mode text NOT NULL CHECK (approval_mode IN ('BANK_FINAL','BANK_AUTHORIZED_AUTO')), status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISH_PENDING','PUBLISHED','SUPERSEDED','WITHDRAWN')), effective_at timestamptz, expires_at timestamptz, policy_hash bytea CHECK (octet_length(policy_hash)=32),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (package_id,version_no), UNIQUE (id,package_id), CHECK (max_amount_vnd >= min_amount_vnd), CHECK (max_term_months >= min_term_months), CHECK (expires_at IS NULL OR effective_at IS NULL OR expires_at > effective_at), CHECK (status NOT IN ('PUBLISHED','SUPERSEDED') OR policy_hash IS NOT NULL)
);

-- 04. Marketplace và chính sách | Các điều kiện FHS, DTI, thu nhập, độ tuổi, quốc tịch, nợ hiện có.
CREATE TABLE loan_package_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    package_version_id uuid NOT NULL REFERENCES loan_package_versions(id), rule_code text NOT NULL, metric text NOT NULL, operator text NOT NULL CHECK (operator IN ('GTE','LTE','EQ','IN','BETWEEN')), expected_value jsonb NOT NULL, execution_layer text NOT NULL CHECK (execution_layer IN ('OFFCHAIN','ONCHAIN')), required boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (package_version_id,rule_code)
);

-- 04. Marketplace và chính sách | Hạn mức cam kết của ngân hàng; bản chiếu chain nếu STELLAR, không phải tiền.
CREATE TABLE package_budgets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id uuid NOT NULL UNIQUE REFERENCES loan_packages(id), committed_vnd bigint NOT NULL CHECK (committed_vnd >= 0), reserved_vnd bigint NOT NULL DEFAULT 0 CHECK (reserved_vnd >= 0), disbursed_vnd bigint NOT NULL DEFAULT 0 CHECK (disbursed_vnd >= 0), chain_ledger bigint, revision bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (reserved_vnd + disbursed_vnd <= committed_vnd)
);

-- 05. Hồ sơ, đánh giá và cam kết | Hồ sơ vay; không đồng nghĩa khoản vay đã hình thành.
CREATE TABLE loan_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), organization_id uuid NOT NULL, package_id uuid NOT NULL, package_version_id uuid NOT NULL, consent_id uuid NOT NULL, requested_amount_vnd bigint NOT NULL CHECK (requested_amount_vnd > 0), term_months integer NOT NULL CHECK (term_months > 0), purpose text, payout_account_id uuid, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','ASSESSING','DATA_REQUIRED','INELIGIBLE','CHAIN_PENDING','CONDITIONALLY_ELIGIBLE','BANK_APPROVED','BANK_DECLINED','OFFER_ACCEPTED','CANCELLED','EXPIRED','CONVERTED')), submitted_at timestamptz, idempotency_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (package_id,organization_id) REFERENCES loan_packages(id,organization_id), FOREIGN KEY (package_version_id,package_id) REFERENCES loan_package_versions(id,package_id), FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), FOREIGN KEY (payout_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), UNIQUE (borrower_id,idempotency_key), UNIQUE (id,organization_id), UNIQUE (id,borrower_id), UNIQUE (id,package_id), UNIQUE (id,package_version_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Phân công hồ sơ cho nhân viên đúng tổ chức.
CREATE TABLE application_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, organization_id uuid NOT NULL, member_id uuid NOT NULL, assigned_by uuid NOT NULL, revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (application_id,organization_id) REFERENCES loan_applications(id,organization_id), FOREIGN KEY (member_id,organization_id) REFERENCES organization_members(id,organization_id), FOREIGN KEY (assigned_by,organization_id) REFERENCES organization_members(id,organization_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Kết quả sàng lọc từng lần; FHS phải thuộc đúng người vay.
CREATE TABLE loan_assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, borrower_id uuid NOT NULL, fhs_assessment_id uuid NOT NULL, projected_dti_ratio numeric(12,6), result text NOT NULL CHECK (result IN ('PASS','FAIL','INSUFFICIENT','ERROR')), reason_codes text[] NOT NULL DEFAULT '{}', evaluated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (application_id,borrower_id) REFERENCES loan_applications(id,borrower_id), FOREIGN KEY (fhs_assessment_id,borrower_id) REFERENCES fhs_assessments(id,borrower_id), UNIQUE (id,application_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Kết quả từng điều kiện, dữ liệu chi tiết riêng tư.
CREATE TABLE assessment_rule_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id uuid NOT NULL REFERENCES loan_assessments(id), rule_id uuid NOT NULL REFERENCES loan_package_rules(id), result text NOT NULL CHECK (result IN ('PASS','FAIL','UNKNOWN')), observed_value jsonb, reason_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (assessment_id,rule_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Bằng chứng riêng từng hồ sơ/chính sách; hash có nonce ngẫu nhiên lưu riêng.
CREATE TABLE financial_attestations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, assessment_id uuid NOT NULL, package_version_id uuid NOT NULL, chain_ref bytea NOT NULL UNIQUE CHECK (octet_length(chain_ref)=32), commitment_hash bytea NOT NULL CHECK (octet_length(commitment_hash)=32), nonce_ciphertext bytea NOT NULL, issuer_ref text NOT NULL, status text NOT NULL CHECK (status IN ('DRAFT','PENDING','VALID','REVOKED','EXPIRED','CONSUMED')), issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz, eligible boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (assessment_id,application_id) REFERENCES loan_assessments(id,application_id), FOREIGN KEY (application_id,package_version_id) REFERENCES loan_applications(id,package_version_id), CHECK (expires_at > issued_at)
);

-- 05. Hồ sơ, đánh giá và cam kết | Giữ hạn mức riêng từng hồ sơ; không phải khóa tiền VND.
CREATE TABLE capital_reservations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, package_id uuid NOT NULL, amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), chain_ref bytea UNIQUE CHECK (octet_length(chain_ref)=32), status text NOT NULL CHECK (status IN ('PENDING','HELD','RELEASED','CONSUMED','EXPIRED')), expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (application_id,package_id) REFERENCES loan_applications(id,package_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Quyết định tín dụng của lender; phân biệt với kết quả smart contract.
CREATE TABLE lender_decisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, organization_id uuid NOT NULL, decision text NOT NULL CHECK (decision IN ('APPROVED','DECLINED','REVOKED')), approved_amount_vnd bigint CHECK (approved_amount_vnd > 0), external_decision_ref text, decided_by_member_id uuid, decision_source text NOT NULL CHECK (decision_source IN ('BANK_API','BANK_AUTHORIZED_AUTO','MANUAL_CONFIRMATION','MOCK_BANK')), decided_at timestamptz NOT NULL DEFAULT now(), reason_code text, is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (application_id,organization_id) REFERENCES loan_applications(id,organization_id), FOREIGN KEY (decided_by_member_id,organization_id) REFERENCES organization_members(id,organization_id), UNIQUE (id,application_id), CHECK (decision <> 'APPROVED' OR approved_amount_vnd IS NOT NULL)
);

-- 05. Hồ sơ, đánh giá và cam kết | Thỏa thuận vay phiên bản bất biến; chấp thuận người vay/ngân hàng.
CREATE TABLE loan_agreements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL, lender_decision_id uuid NOT NULL, document_ref text NOT NULL, terms_hash bytea NOT NULL CHECK (octet_length(terms_hash)=32), principal_vnd bigint NOT NULL CHECK (principal_vnd > 0), annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), term_months integer NOT NULL CHECK (term_months > 0), status text NOT NULL CHECK (status IN ('OFFERED','ACCEPTED','SIGNED','EXPIRED','CANCELLED')), borrower_accepted_at timestamptz, lender_confirmed_at timestamptz, expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (lender_decision_id,application_id) REFERENCES lender_decisions(id,application_id), UNIQUE (id,application_id)
);

-- 05. Hồ sơ, đánh giá và cam kết | Nhật ký chuyển trạng thái hồ sơ.
CREATE TABLE application_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL REFERENCES loan_applications(id), from_status text, to_status text NOT NULL, actor_user_id uuid REFERENCES users(id), source text NOT NULL, reason_code text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 06. Khoản vay và dòng tiền | Khoản vay chính thức, một hồ sơ tạo tối đa một khoản vay.
CREATE TABLE loans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL UNIQUE, agreement_id uuid NOT NULL UNIQUE, principal_vnd bigint NOT NULL CHECK (principal_vnd > 0), annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), term_months integer NOT NULL CHECK (term_months > 0), outstanding_principal_vnd bigint NOT NULL CHECK (outstanding_principal_vnd >= 0), status text NOT NULL CHECK (status IN ('PENDING_DISBURSEMENT','ACTIVE','OVERDUE','SETTLED','CANCELLED')), lender_loan_ref text, started_at timestamptz, settled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (agreement_id,application_id) REFERENCES loan_agreements(id,application_id), CHECK (outstanding_principal_vnd <= principal_vnd)
);

-- 06. Khoản vay và dòng tiền | Yêu cầu giải ngân/đối soát; ngân hàng thực hiện, hỗ trợ người thụ hưởng hợp lệ.
CREATE TABLE disbursements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    loan_id uuid NOT NULL REFERENCES loans(id), provider_id uuid NOT NULL REFERENCES data_providers(id), authorization_id uuid NOT NULL, amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), recipient_type text NOT NULL CHECK (recipient_type IN ('BORROWER','BENEFICIARY')), recipient_account_id uuid REFERENCES bank_accounts(id), recipient_ref_ciphertext bytea, idempotency_key text NOT NULL UNIQUE, bank_transaction_ref text, status text NOT NULL CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','CANCELLED')), requested_at timestamptz NOT NULL DEFAULT now(), confirmed_at timestamptz, is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (authorization_id,provider_id) REFERENCES lender_integration_authorizations(id,provider_id), UNIQUE (provider_id,bank_transaction_ref), CHECK (recipient_type <> 'BORROWER' OR recipient_account_id IS NOT NULL), CHECK (recipient_type <> 'BENEFICIARY' OR recipient_ref_ciphertext IS NOT NULL), CHECK (status <> 'SUCCESS' OR (bank_transaction_ref IS NOT NULL AND confirmed_at IS NOT NULL))
);

-- 06. Khoản vay và dòng tiền | Lịch trả nợ theo hợp đồng.
CREATE TABLE repayment_installments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    loan_id uuid NOT NULL REFERENCES loans(id), installment_no integer NOT NULL CHECK (installment_no > 0), due_date date NOT NULL, principal_due_vnd bigint NOT NULL CHECK (principal_due_vnd >= 0), interest_due_vnd bigint NOT NULL CHECK (interest_due_vnd >= 0), fee_due_vnd bigint NOT NULL DEFAULT 0 CHECK (fee_due_vnd >= 0), status text NOT NULL CHECK (status IN ('SCHEDULED','PARTIAL','PAID','OVERDUE','WAIVED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (loan_id,installment_no), UNIQUE (id,loan_id)
);

-- 06. Khoản vay và dòng tiền | Giao dịch trả nợ ngân hàng xác nhận; không phải số dư ví.
CREATE TABLE repayments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    loan_id uuid NOT NULL REFERENCES loans(id), provider_id uuid NOT NULL REFERENCES data_providers(id), amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), idempotency_key text NOT NULL UNIQUE, bank_transaction_ref text, status text NOT NULL CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','REVERSED')), paid_at timestamptz, is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider_id,bank_transaction_ref), UNIQUE (id,loan_id), CHECK (status <> 'SUCCESS' OR (bank_transaction_ref IS NOT NULL AND paid_at IS NOT NULL))
);

-- 06. Khoản vay và dòng tiền | Phân bổ khoản trả vào kỳ nợ, gốc/lãi/phí.
CREATE TABLE repayment_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    repayment_id uuid NOT NULL, installment_id uuid NOT NULL, loan_id uuid NOT NULL, principal_vnd bigint NOT NULL DEFAULT 0 CHECK (principal_vnd >= 0), interest_vnd bigint NOT NULL DEFAULT 0 CHECK (interest_vnd >= 0), fee_vnd bigint NOT NULL DEFAULT 0 CHECK (fee_vnd >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (repayment_id,loan_id) REFERENCES repayments(id,loan_id), FOREIGN KEY (installment_id,loan_id) REFERENCES repayment_installments(id,loan_id), UNIQUE (repayment_id,installment_id), CHECK (principal_vnd+interest_vnd+fee_vnd>0)
);

-- 06. Khoản vay và dòng tiền | Lịch sử chuyển trạng thái khoản vay.
CREATE TABLE loan_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    loan_id uuid NOT NULL REFERENCES loans(id), from_status text, to_status text NOT NULL, actor_user_id uuid REFERENCES users(id), source text NOT NULL, reason_code text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 07. Blockchain và đồng bộ | Địa chỉ platform/oracle/lender; key_ref không chứa private key.
CREATE TABLE blockchain_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    network text NOT NULL CHECK (network IN ('TESTNET','MAINNET','FUTURENET')), address text NOT NULL, purpose text NOT NULL CHECK (purpose IN ('PLATFORM','ORACLE','LENDER','PAYMENT_ORACLE')), organization_id uuid REFERENCES organizations(id), key_ref text, status text NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (network,address)
);

-- 07. Blockchain và đồng bộ | Registry các contract đã deploy và phiên bản.
CREATE TABLE smart_contracts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    network text NOT NULL CHECK (network IN ('TESTNET','MAINNET','FUTURENET')), contract_address text NOT NULL, contract_type text NOT NULL, version text NOT NULL, wasm_hash bytea CHECK (octet_length(wasm_hash)=32), deployed_at timestamptz, status text NOT NULL DEFAULT 'ACTIVE',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (network,contract_address), UNIQUE (id,network)
);

-- 07. Blockchain và đồng bộ | Ánh xạ ID riêng DB với ref ngẫu nhiên trên chain; đúng một loại thực thể.
CREATE TABLE chain_object_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid NOT NULL REFERENCES smart_contracts(id), object_ref bytea NOT NULL CHECK (octet_length(object_ref)=32), organization_id uuid REFERENCES organizations(id), package_version_id uuid REFERENCES loan_package_versions(id), application_id uuid REFERENCES loan_applications(id), attestation_id uuid REFERENCES financial_attestations(id), reservation_id uuid REFERENCES capital_reservations(id), loan_id uuid REFERENCES loans(id), disbursement_id uuid REFERENCES disbursements(id), repayment_id uuid REFERENCES repayments(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (contract_id,object_ref), CHECK (num_nonnulls(organization_id,package_version_id,application_id,attestation_id,reservation_id,loan_id,disbursement_id,repayment_id)=1)
);

-- 07. Blockchain và đồng bộ | Ghi tác vụ trong cùng transaction nghiệp vụ; worker gửi chain/API sau commit.
CREATE TABLE outbox_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operation text NOT NULL, idempotency_key text NOT NULL UNIQUE, aggregate_type text NOT NULL, aggregate_id uuid NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','RETRY','DONE','DEAD')), attempt_count integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, last_error_code text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 07. Blockchain và đồng bộ | Giao dịch thực tế theo từng lần gửi; không dùng hash giả làm bằng chứng.
CREATE TABLE blockchain_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid NOT NULL REFERENCES outbox_jobs(id), contract_id uuid NOT NULL, network text NOT NULL, operation text NOT NULL, attempt_no integer NOT NULL CHECK (attempt_no>0), tx_hash text, status text NOT NULL CHECK (status IN ('PREPARED','SUBMITTED','UNKNOWN','CONFIRMED','FAILED')), ledger_seq bigint, confirmed_at timestamptz, error_code text,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (contract_id,network) REFERENCES smart_contracts(id,network), UNIQUE (job_id,attempt_no), UNIQUE (network,tx_hash), CHECK (status <> 'CONFIRMED' OR (tx_hash IS NOT NULL AND ledger_seq IS NOT NULL AND confirmed_at IS NOT NULL))
);

-- 07. Blockchain và đồng bộ | Sự kiện chain đã đọc; khóa chống xử lý trùng.
CREATE TABLE blockchain_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id uuid NOT NULL, network text NOT NULL, event_id text NOT NULL, tx_hash text NOT NULL, ledger_seq bigint NOT NULL, event_type text NOT NULL, object_ref bytea CHECK (octet_length(object_ref)=32), payload jsonb NOT NULL, applied_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (contract_id,network) REFERENCES smart_contracts(id,network), UNIQUE (network,event_id)
);

-- 07. Blockchain và đồng bộ | Cursor đồng bộ theo mạng và nguồn RPC/indexer.
CREATE TABLE chain_sync_checkpoints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    network text NOT NULL, stream_key text NOT NULL, cursor text, last_ledger bigint, updated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (network,stream_key)
);

-- 08. Vận hành | Thông báo cho tài khoản theo nghiệp vụ.
CREATE TABLE notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id), category text NOT NULL, title text NOT NULL, body text, reference_type text, reference_id uuid, read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 08. Vận hành | Nhật ký thao tác và thay đổi quyền; không ghi raw PII.
CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid REFERENCES users(id), organization_id uuid REFERENCES organizations(id), action text NOT NULL, entity_type text NOT NULL, entity_id uuid, correlation_id text, metadata jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 08. Vận hành | Theo dõi lỗi và đối soát API; không chứa token hay raw payload.
CREATE TABLE integration_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id uuid NOT NULL REFERENCES data_providers(id), operation text NOT NULL, correlation_id text, status text NOT NULL, error_code text, duration_ms integer CHECK (duration_ms>=0), is_mock boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_ci ON users(lower(email));
CREATE UNIQUE INDEX one_published_version ON loan_package_versions(package_id) WHERE status='PUBLISHED';
CREATE UNIQUE INDEX one_live_reservation ON capital_reservations(application_id) WHERE status IN ('PENDING','HELD','CONSUMED');
CREATE UNIQUE INDEX one_signed_agreement ON loan_agreements(application_id) WHERE status='SIGNED';
CREATE UNIQUE INDEX one_disbursement_in_flight ON disbursements(loan_id) WHERE status IN ('PENDING','SENT','UNKNOWN','SUCCESS');
CREATE INDEX application_borrower_status ON loan_applications(borrower_id,status);
CREATE INDEX application_org_status ON loan_applications(organization_id,status);
CREATE INDEX assessment_history ON fhs_assessments(borrower_id,calculated_at DESC);
CREATE INDEX bank_tx_history ON bank_transactions(bank_account_id,occurred_at DESC);
CREATE INDEX installment_due ON repayment_installments(loan_id,due_date);
CREATE INDEX outbox_ready ON outbox_jobs(status,next_attempt_at);
CREATE INDEX event_ledger ON blockchain_events(network,ledger_seq);
CREATE INDEX notification_inbox ON notifications(user_id,read_at,created_at DESC);
CREATE INDEX audit_org_time ON audit_logs(organization_id,created_at DESC);

-- Prevent modification of published terms/rules. Status changes only after publish.
CREATE FUNCTION guard_published_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('PUBLISHED','SUPERSEDED','WITHDRAWN') THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Published version cannot be deleted'; END IF;
    IF (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') OR NEW.status NOT IN ('PUBLISHED','SUPERSEDED','WITHDRAWN') THEN
      RAISE EXCEPTION 'Published terms are immutable';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER immutable_terms BEFORE UPDATE OR DELETE ON loan_package_versions FOR EACH ROW EXECUTE FUNCTION guard_published_version();
CREATE FUNCTION guard_published_rule() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF EXISTS(SELECT 1 FROM loan_package_versions WHERE id=OLD.package_version_id AND status <> 'DRAFT' FOR UPDATE) THEN RAISE EXCEPTION 'Policy rules are locked'; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF EXISTS(SELECT 1 FROM loan_package_versions WHERE id=NEW.package_version_id AND status <> 'DRAFT' FOR UPDATE) THEN RAISE EXCEPTION 'Policy rules are locked'; END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER immutable_rules BEFORE INSERT OR UPDATE OR DELETE ON loan_package_rules FOR EACH ROW EXECUTE FUNCTION guard_published_rule();

-- Public allowlist view; no borrower, credit or payment data.
CREATE VIEW public_loan_marketplace AS
SELECT p.id AS package_id,p.code,p.name,p.description,p.purpose,o.public_name,o.logo_url,
       v.id AS version_id,v.min_amount_vnd,v.max_amount_vnd,v.annual_interest_pct,
       v.min_term_months,v.max_term_months,v.repayment_method,v.expires_at,p.execution_mode
FROM loan_packages p JOIN organizations o ON o.id=p.organization_id
JOIN loan_package_versions v ON v.package_id=p.id
WHERE p.status='OPEN' AND p.hidden_at IS NULL AND o.status='APPROVED'
AND v.status='PUBLISHED' AND v.effective_at<=now() AND (v.expires_at IS NULL OR v.expires_at>now());
REVOKE ALL ON SCHEMA fintrust FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA fintrust FROM PUBLIC;
COMMIT;
