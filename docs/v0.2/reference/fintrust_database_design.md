# FinTrust — Database Design v0.2
2026-12-04 | Proposal for Ideathon Track 5

Source: FinTech_MVP_Specification_v0.1_Detailed.docx (24 pages, 02/12/2026), 10 VẠN CÂU HỎI VÌ SAO (2).docx, Ideathon rules and subsequent decisions. FHS scale updated to 100. PostgreSQL is proposed, not confirmed existing stack.

## Database catalog
55 physical PostgreSQL tables; all have UUID `id` and `created_at`. SQL schema contains types, FKs and constraints. All tables are OFF-CHAIN; blockchain mirror tables are still stored off-chain.


### 01. Tài khoản và tổ chức

**`users`** — Tài khoản cá nhân; xác thực qua Auth Provider hoặc backend riêng.
```sql
auth_subject text UNIQUE, email text NOT NULL, phone_ciphertext bytea, display_name text NOT NULL, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','CLOSED')), email_verified_at timestamptz
```

**`roles`** — Danh mục vai trò theo phạm vi.
```sql
code text NOT NULL UNIQUE, scope text NOT NULL CHECK (scope IN ('PLATFORM','ORGANIZATION')), description text,
UNIQUE (id, scope)
```

**`permissions`** — Danh mục quyền nghiệp vụ.
```sql
code text NOT NULL UNIQUE, description text
```

**`role_permissions`** — Quyền của từng vai trò.
```sql
role_id uuid NOT NULL REFERENCES roles(id), permission_id uuid NOT NULL REFERENCES permissions(id),
UNIQUE (role_id, permission_id)
```

**`user_roles`** — Vai trò cấp nền tảng: BORROWER, PLATFORM_ADMIN.
```sql
user_id uuid NOT NULL REFERENCES users(id), role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'PLATFORM' CHECK (scope = 'PLATFORM'),
FOREIGN KEY (role_id, scope) REFERENCES roles(id, scope), UNIQUE (user_id, role_id)
```

**`organizations`** — Ngân hàng / công ty tài chính; không phải tài khoản đăng nhập.
```sql
code text NOT NULL UNIQUE, legal_name text NOT NULL, public_name text NOT NULL, organization_type text NOT NULL CHECK (organization_type IN ('BANK','FINANCE_COMPANY')), registration_no text UNIQUE, description text, logo_url text, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED','CLOSED')), created_by uuid NOT NULL REFERENCES users(id)
```

**`organization_members`** — Mỗi nhân viên có một tài khoản; quyền theo tổ chức.
```sql
organization_id uuid NOT NULL REFERENCES organizations(id), user_id uuid NOT NULL REFERENCES users(id), role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'ORGANIZATION' CHECK (scope = 'ORGANIZATION'), status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
FOREIGN KEY (role_id, scope) REFERENCES roles(id,scope), UNIQUE (organization_id,user_id), UNIQUE (id,organization_id)
```

**`organization_invitations`** — Lời mời nhân viên, lưu token hash.
```sql
organization_id uuid NOT NULL REFERENCES organizations(id), email text NOT NULL, role_id uuid NOT NULL, scope text NOT NULL DEFAULT 'ORGANIZATION' CHECK (scope = 'ORGANIZATION'), invited_by uuid NOT NULL, token_hash bytea NOT NULL UNIQUE, expires_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REVOKED','EXPIRED')),
FOREIGN KEY (role_id,scope) REFERENCES roles(id,scope), FOREIGN KEY (invited_by,organization_id) REFERENCES organization_members(id,organization_id)
```

**`organization_verifications`** — Hồ sơ xác minh tổ chức; object key riêng tư, lịch sử duyệt.
```sql
organization_id uuid NOT NULL REFERENCES organizations(id), document_refs jsonb NOT NULL DEFAULT '[]', status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')), reviewed_by uuid REFERENCES users(id), reviewed_at timestamptz, reason text, is_mock boolean NOT NULL DEFAULT true
```

### 02. Người vay, eKYC, tích hợp

**`borrower_profiles`** — Hồ sơ người vay Việt Nam hoặc người nước ngoài.
```sql
user_id uuid NOT NULL UNIQUE REFERENCES users(id), legal_name_ciphertext bytea, birth_date_ciphertext bytea, nationality char(2), residence_country char(2), status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CLOSED'))
```

**`data_providers`** — Danh mục nguồn dữ liệu/giải ngân; đối tác không cần role UI.
```sql
code text NOT NULL UNIQUE, name text NOT NULL, kind text NOT NULL CHECK (kind IN ('IDENTITY','BANK','CREDIT','PAYMENT')), mode text NOT NULL CHECK (mode IN ('MOCK','SANDBOX','LIVE')), organization_id uuid REFERENCES organizations(id), status text NOT NULL DEFAULT 'ACTIVE', config_ref text
```

**`identity_verifications`** — Lịch sử eKYC, chỉ lưu dữ liệu tối thiểu đã mã hóa.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), method text NOT NULL CHECK (method IN ('VNEID','PASSPORT','OTHER')), external_ref text, identity_ciphertext bytea, document_ref text, status text NOT NULL CHECK (status IN ('PENDING','VERIFIED','FAILED','EXPIRED')), verified_at timestamptz, expires_at timestamptz, is_mock boolean NOT NULL DEFAULT true
```

**`data_consents`** — Quyền thu thập/chia sẻ theo mục đích, nguồn, phạm vi và thời hạn.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid REFERENCES data_providers(id), recipient_org_id uuid REFERENCES organizations(id), purpose text NOT NULL CHECK (purpose IN ('BANK_READ','CREDIT_READ','ASSESSMENT','LENDER_SHARE','PAYMENT')), scopes text[] NOT NULL, policy_version text NOT NULL, granted_at timestamptz NOT NULL, expires_at timestamptz, revoked_at timestamptz, evidence_ref text,
UNIQUE (id, borrower_id), CHECK (expires_at IS NULL OR expires_at > granted_at), CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
```

**`bank_connections`** — Kết nối ngân hàng; secret_ref tham chiếu kho bí mật, không chứa access token.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), consent_id uuid NOT NULL, external_ref text, secret_ref text, status text NOT NULL CHECK (status IN ('CONNECTED','REVOKED','EXPIRED','ERROR')), connected_at timestamptz NOT NULL DEFAULT now(), last_synced_at timestamptz,
FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), UNIQUE (id,borrower_id)
```

**`bank_accounts`** — Tài khoản thuộc kết nối; chỉ dùng số mask và ciphertext/reference.
```sql
borrower_id uuid NOT NULL, connection_id uuid NOT NULL, provider_account_ref text NOT NULL, account_mask text NOT NULL, account_number_ciphertext bytea, holder_ciphertext bytea, account_type text NOT NULL, currency char(3) NOT NULL DEFAULT 'VND', verified_at timestamptz, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
FOREIGN KEY (connection_id,borrower_id) REFERENCES bank_connections(id,borrower_id), UNIQUE (connection_id,provider_account_ref), UNIQUE (id,borrower_id)
```

**`data_sync_runs`** — Mỗi lần thu thập nguồn dữ liệu và tình trạng đầy đủ.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), provider_id uuid NOT NULL REFERENCES data_providers(id), consent_id uuid NOT NULL, status text NOT NULL CHECK (status IN ('PENDING','SUCCESS','PARTIAL','FAILED')), coverage jsonb NOT NULL DEFAULT '{}', started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, is_mock boolean NOT NULL DEFAULT true, error_code text,
FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), UNIQUE (id,borrower_id)
```

**`lender_integration_authorizations`** — Phạm vi ngân hàng cho phép FinTrust gọi API nghiệp vụ; không phải quyền sở hữu tiền.
```sql
organization_id uuid NOT NULL REFERENCES organizations(id), provider_id uuid NOT NULL REFERENCES data_providers(id), scopes text[] NOT NULL, mode text NOT NULL CHECK (mode IN ('MOCK','SANDBOX','LIVE')), approval_mode text NOT NULL CHECK (approval_mode IN ('BANK_FINAL','BANK_AUTHORIZED_AUTO')), max_transfer_vnd bigint CHECK (max_transfer_vnd > 0), valid_from timestamptz NOT NULL, valid_until timestamptz, revoked_at timestamptz, agreement_ref text, secret_ref text, status text NOT NULL CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED','EXPIRED')),
UNIQUE (id,provider_id), CHECK (valid_until IS NULL OR valid_until > valid_from)
```

### 03. Dữ liệu tài chính và FHS

**`bank_balance_snapshots`** — Số dư tại thời điểm thu thập, không ghi đè lịch sử.
```sql
borrower_id uuid NOT NULL, bank_account_id uuid NOT NULL, sync_run_id uuid NOT NULL, balance_vnd bigint NOT NULL, available_vnd bigint, observed_at timestamptz NOT NULL,
FOREIGN KEY (bank_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (bank_account_id,observed_at)
```

**`bank_transactions`** — Giao dịch ngân hàng đã chuẩn hóa; số tiền dương + chiều.
```sql
borrower_id uuid NOT NULL, bank_account_id uuid NOT NULL, sync_run_id uuid NOT NULL, external_tx_ref text NOT NULL, direction text NOT NULL CHECK (direction IN ('IN','OUT')), amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), occurred_at timestamptz NOT NULL, category text, description_ciphertext bytea, is_internal_transfer boolean NOT NULL DEFAULT false,
FOREIGN KEY (bank_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (bank_account_id,external_tx_ref)
```

**`credit_reports`** — Báo cáo tín dụng theo thời điểm; không đồng nghĩa CIC đã cấp quyền.
```sql
borrower_id uuid NOT NULL, sync_run_id uuid NOT NULL, external_report_ref text, observed_at timestamptz NOT NULL, total_debt_vnd bigint CHECK (total_debt_vnd >= 0), monthly_debt_payment_vnd bigint CHECK (monthly_debt_payment_vnd >= 0), active_loan_count integer CHECK (active_loan_count >= 0), credit_score numeric, worst_debt_group smallint CHECK (worst_debt_group BETWEEN 1 AND 5), completeness text NOT NULL CHECK (completeness IN ('COMPLETE','PARTIAL','UNKNOWN')), raw_report_ref text,
FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (id,borrower_id)
```

**`credit_obligations`** — Chi tiết nghĩa vụ nợ bên ngoài FinTrust; snapshot theo báo cáo.
```sql
credit_report_id uuid NOT NULL REFERENCES credit_reports(id), source_loan_ref text NOT NULL, creditor_name text, product_type text, outstanding_vnd bigint CHECK (outstanding_vnd >= 0), monthly_payment_vnd bigint CHECK (monthly_payment_vnd >= 0), debt_group smallint CHECK (debt_group BETWEEN 1 AND 5), status text, due_at date,
UNIQUE (credit_report_id,source_loan_ref)
```

**`financial_snapshots`** — Tổng hợp dữ liệu đầu vào FHS có thời gian, độ đầy đủ và nguồn gốc.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), window_start date NOT NULL, window_end date NOT NULL, monthly_income_vnd bigint CHECK (monthly_income_vnd >= 0), monthly_expense_vnd bigint CHECK (monthly_expense_vnd >= 0), essential_expense_vnd bigint CHECK (essential_expense_vnd >= 0), liquid_assets_vnd bigint CHECK (liquid_assets_vnd >= 0), monthly_debt_payment_vnd bigint CHECK (monthly_debt_payment_vnd >= 0), total_debt_vnd bigint CHECK (total_debt_vnd >= 0), income_cv numeric(12,6), completeness text NOT NULL CHECK (completeness IN ('COMPLETE','PARTIAL','UNKNOWN')), is_mock boolean NOT NULL DEFAULT true, observed_at timestamptz NOT NULL DEFAULT now(),
CHECK (window_end >= window_start), UNIQUE (id,borrower_id)
```

**`snapshot_sources`** — Liên kết snapshot với những lần thu thập cụ thể.
```sql
snapshot_id uuid NOT NULL, borrower_id uuid NOT NULL, sync_run_id uuid NOT NULL,
FOREIGN KEY (snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id), FOREIGN KEY (sync_run_id,borrower_id) REFERENCES data_sync_runs(id,borrower_id), UNIQUE (snapshot_id,sync_run_id)
```

**`fhs_model_versions`** — Phiên bản công thức, bảng quy đổi và trạng thái thẩm định.
```sql
version text NOT NULL UNIQUE, weights jsonb NOT NULL, scoring_rules jsonb, status text NOT NULL CHECK (status IN ('DRAFT','DEMO','VALIDATED','RETIRED')), effective_at timestamptz, notes text
```

**`fhs_assessments`** — Điểm FHS và các thành phần 0–100; bất biến theo mỗi lần tính.
```sql
borrower_id uuid NOT NULL, snapshot_id uuid NOT NULL, model_version_id uuid NOT NULL REFERENCES fhs_model_versions(id), dti_ratio numeric(12,6), savings_ratio numeric(12,6), emergency_months numeric(12,6), income_cv numeric(12,6), d_score numeric(7,4) CHECK (d_score BETWEEN 0 AND 100), a_score numeric(7,4) CHECK (a_score BETWEEN 0 AND 100), r_score numeric(7,4) CHECK (r_score BETWEEN 0 AND 100), i_score numeric(7,4) CHECK (i_score BETWEEN 0 AND 100), fhs_score numeric(7,4) CHECK (fhs_score BETWEEN 0 AND 100), status text NOT NULL CHECK (status IN ('COMPLETE','INSUFFICIENT','ERROR')), is_fixture boolean NOT NULL DEFAULT false, calculated_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, explanation text,
FOREIGN KEY (snapshot_id,borrower_id) REFERENCES financial_snapshots(id,borrower_id), UNIQUE (id,borrower_id), CHECK (status <> 'COMPLETE' OR (fhs_score IS NOT NULL AND d_score IS NOT NULL AND a_score IS NOT NULL AND r_score IS NOT NULL AND i_score IS NOT NULL))
```

**`ai_analysis_runs`** — Kết quả phân loại, giải thích AI và phiên bản model; không là quyết định cuối.
```sql
snapshot_id uuid NOT NULL REFERENCES financial_snapshots(id), assessment_id uuid REFERENCES fhs_assessments(id), model_name text NOT NULL, prompt_version text, status text NOT NULL CHECK (status IN ('PENDING','SUCCESS','FAILED')), result jsonb, error_code text
```

### 04. Marketplace và chính sách

**`loan_packages`** — Gói vay thuộc tổ chức; nội dung công khai và trạng thái.
```sql
organization_id uuid NOT NULL REFERENCES organizations(id), created_by uuid NOT NULL, code text NOT NULL UNIQUE, name text NOT NULL, description text, purpose text, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISH_PENDING','OPEN','PAUSED','CLOSED','EXPIRED')), hidden_at timestamptz, execution_mode text NOT NULL DEFAULT 'STELLAR' CHECK (execution_mode IN ('STELLAR','DB_PREVIEW')),
FOREIGN KEY (created_by,organization_id) REFERENCES organization_members(id,organization_id), UNIQUE (id,organization_id)
```

**`loan_package_versions`** — Điều khoản bất biến sau công bố; hồ sơ tham chiếu phiên bản cố định.
```sql
package_id uuid NOT NULL REFERENCES loan_packages(id), version_no integer NOT NULL CHECK (version_no > 0), min_amount_vnd bigint NOT NULL CHECK (min_amount_vnd > 0), max_amount_vnd bigint NOT NULL, annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), min_term_months integer NOT NULL CHECK (min_term_months > 0), max_term_months integer NOT NULL, repayment_method text NOT NULL, approval_mode text NOT NULL CHECK (approval_mode IN ('BANK_FINAL','BANK_AUTHORIZED_AUTO')), status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISH_PENDING','PUBLISHED','SUPERSEDED','WITHDRAWN')), effective_at timestamptz, expires_at timestamptz, policy_hash bytea CHECK (octet_length(policy_hash)=32),
UNIQUE (package_id,version_no), UNIQUE (id,package_id), CHECK (max_amount_vnd >= min_amount_vnd), CHECK (max_term_months >= min_term_months), CHECK (expires_at IS NULL OR effective_at IS NULL OR expires_at > effective_at), CHECK (status NOT IN ('PUBLISHED','SUPERSEDED') OR policy_hash IS NOT NULL)
```

**`loan_package_rules`** — Các điều kiện FHS, DTI, thu nhập, độ tuổi, quốc tịch, nợ hiện có.
```sql
package_version_id uuid NOT NULL REFERENCES loan_package_versions(id), rule_code text NOT NULL, metric text NOT NULL, operator text NOT NULL CHECK (operator IN ('GTE','LTE','EQ','IN','BETWEEN')), expected_value jsonb NOT NULL, execution_layer text NOT NULL CHECK (execution_layer IN ('OFFCHAIN','ONCHAIN')), required boolean NOT NULL DEFAULT true,
UNIQUE (package_version_id,rule_code)
```

**`package_budgets`** — Hạn mức cam kết của ngân hàng; bản chiếu chain nếu STELLAR, không phải tiền.
```sql
package_id uuid NOT NULL UNIQUE REFERENCES loan_packages(id), committed_vnd bigint NOT NULL CHECK (committed_vnd >= 0), reserved_vnd bigint NOT NULL DEFAULT 0 CHECK (reserved_vnd >= 0), disbursed_vnd bigint NOT NULL DEFAULT 0 CHECK (disbursed_vnd >= 0), chain_ledger bigint, revision bigint NOT NULL DEFAULT 0,
CHECK (reserved_vnd + disbursed_vnd <= committed_vnd)
```

### 05. Hồ sơ, đánh giá và cam kết

**`loan_applications`** — Hồ sơ vay; không đồng nghĩa khoản vay đã hình thành.
```sql
borrower_id uuid NOT NULL REFERENCES borrower_profiles(id), organization_id uuid NOT NULL, package_id uuid NOT NULL, package_version_id uuid NOT NULL, consent_id uuid NOT NULL, requested_amount_vnd bigint NOT NULL CHECK (requested_amount_vnd > 0), term_months integer NOT NULL CHECK (term_months > 0), purpose text, payout_account_id uuid, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','ASSESSING','DATA_REQUIRED','INELIGIBLE','CHAIN_PENDING','CONDITIONALLY_ELIGIBLE','BANK_APPROVED','BANK_DECLINED','OFFER_ACCEPTED','CANCELLED','EXPIRED','CONVERTED')), submitted_at timestamptz, idempotency_key text NOT NULL,
FOREIGN KEY (package_id,organization_id) REFERENCES loan_packages(id,organization_id), FOREIGN KEY (package_version_id,package_id) REFERENCES loan_package_versions(id,package_id), FOREIGN KEY (consent_id,borrower_id) REFERENCES data_consents(id,borrower_id), FOREIGN KEY (payout_account_id,borrower_id) REFERENCES bank_accounts(id,borrower_id), UNIQUE (borrower_id,idempotency_key), UNIQUE (id,organization_id), UNIQUE (id,borrower_id), UNIQUE (id,package_id), UNIQUE (id,package_version_id)
```

**`application_assignments`** — Phân công hồ sơ cho nhân viên đúng tổ chức.
```sql
application_id uuid NOT NULL, organization_id uuid NOT NULL, member_id uuid NOT NULL, assigned_by uuid NOT NULL, revoked_at timestamptz,
FOREIGN KEY (application_id,organization_id) REFERENCES loan_applications(id,organization_id), FOREIGN KEY (member_id,organization_id) REFERENCES organization_members(id,organization_id), FOREIGN KEY (assigned_by,organization_id) REFERENCES organization_members(id,organization_id)
```

**`loan_assessments`** — Kết quả sàng lọc từng lần; FHS phải thuộc đúng người vay.
```sql
application_id uuid NOT NULL, borrower_id uuid NOT NULL, fhs_assessment_id uuid NOT NULL, projected_dti_ratio numeric(12,6), result text NOT NULL CHECK (result IN ('PASS','FAIL','INSUFFICIENT','ERROR')), reason_codes text[] NOT NULL DEFAULT '{}', evaluated_at timestamptz NOT NULL DEFAULT now(),
FOREIGN KEY (application_id,borrower_id) REFERENCES loan_applications(id,borrower_id), FOREIGN KEY (fhs_assessment_id,borrower_id) REFERENCES fhs_assessments(id,borrower_id), UNIQUE (id,application_id)
```

**`assessment_rule_results`** — Kết quả từng điều kiện, dữ liệu chi tiết riêng tư.
```sql
assessment_id uuid NOT NULL REFERENCES loan_assessments(id), rule_id uuid NOT NULL REFERENCES loan_package_rules(id), result text NOT NULL CHECK (result IN ('PASS','FAIL','UNKNOWN')), observed_value jsonb, reason_code text,
UNIQUE (assessment_id,rule_id)
```

**`financial_attestations`** — Bằng chứng riêng từng hồ sơ/chính sách; hash có nonce ngẫu nhiên lưu riêng.
```sql
application_id uuid NOT NULL, assessment_id uuid NOT NULL, package_version_id uuid NOT NULL, chain_ref bytea NOT NULL UNIQUE CHECK (octet_length(chain_ref)=32), commitment_hash bytea NOT NULL CHECK (octet_length(commitment_hash)=32), nonce_ciphertext bytea NOT NULL, issuer_ref text NOT NULL, status text NOT NULL CHECK (status IN ('DRAFT','PENDING','VALID','REVOKED','EXPIRED','CONSUMED')), issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz, eligible boolean NOT NULL,
FOREIGN KEY (assessment_id,application_id) REFERENCES loan_assessments(id,application_id), FOREIGN KEY (application_id,package_version_id) REFERENCES loan_applications(id,package_version_id), CHECK (expires_at > issued_at)
```

**`capital_reservations`** — Giữ hạn mức riêng từng hồ sơ; không phải khóa tiền VND.
```sql
application_id uuid NOT NULL, package_id uuid NOT NULL, amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), chain_ref bytea UNIQUE CHECK (octet_length(chain_ref)=32), status text NOT NULL CHECK (status IN ('PENDING','HELD','RELEASED','CONSUMED','EXPIRED')), expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
FOREIGN KEY (application_id,package_id) REFERENCES loan_applications(id,package_id)
```

**`lender_decisions`** — Quyết định tín dụng của lender; phân biệt với kết quả smart contract.
```sql
application_id uuid NOT NULL, organization_id uuid NOT NULL, decision text NOT NULL CHECK (decision IN ('APPROVED','DECLINED','REVOKED')), approved_amount_vnd bigint CHECK (approved_amount_vnd > 0), external_decision_ref text, decided_by_member_id uuid, decision_source text NOT NULL CHECK (decision_source IN ('BANK_API','BANK_AUTHORIZED_AUTO','MANUAL_CONFIRMATION','MOCK_BANK')), decided_at timestamptz NOT NULL DEFAULT now(), reason_code text, is_mock boolean NOT NULL DEFAULT true,
FOREIGN KEY (application_id,organization_id) REFERENCES loan_applications(id,organization_id), FOREIGN KEY (decided_by_member_id,organization_id) REFERENCES organization_members(id,organization_id), UNIQUE (id,application_id), CHECK (decision <> 'APPROVED' OR approved_amount_vnd IS NOT NULL)
```

**`loan_agreements`** — Thỏa thuận vay phiên bản bất biến; chấp thuận người vay/ngân hàng.
```sql
application_id uuid NOT NULL, lender_decision_id uuid NOT NULL, document_ref text NOT NULL, terms_hash bytea NOT NULL CHECK (octet_length(terms_hash)=32), principal_vnd bigint NOT NULL CHECK (principal_vnd > 0), annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), term_months integer NOT NULL CHECK (term_months > 0), status text NOT NULL CHECK (status IN ('OFFERED','ACCEPTED','SIGNED','EXPIRED','CANCELLED')), borrower_accepted_at timestamptz, lender_confirmed_at timestamptz, expires_at timestamptz,
FOREIGN KEY (lender_decision_id,application_id) REFERENCES lender_decisions(id,application_id), UNIQUE (id,application_id)
```

**`application_status_history`** — Nhật ký chuyển trạng thái hồ sơ.
```sql
application_id uuid NOT NULL REFERENCES loan_applications(id), from_status text, to_status text NOT NULL, actor_user_id uuid REFERENCES users(id), source text NOT NULL, reason_code text
```

### 06. Khoản vay và dòng tiền

**`loans`** — Khoản vay chính thức, một hồ sơ tạo tối đa một khoản vay.
```sql
application_id uuid NOT NULL UNIQUE, agreement_id uuid NOT NULL UNIQUE, principal_vnd bigint NOT NULL CHECK (principal_vnd > 0), annual_interest_pct numeric(9,6) NOT NULL CHECK (annual_interest_pct >= 0), term_months integer NOT NULL CHECK (term_months > 0), outstanding_principal_vnd bigint NOT NULL CHECK (outstanding_principal_vnd >= 0), status text NOT NULL CHECK (status IN ('PENDING_DISBURSEMENT','ACTIVE','OVERDUE','SETTLED','CANCELLED')), lender_loan_ref text, started_at timestamptz, settled_at timestamptz,
FOREIGN KEY (agreement_id,application_id) REFERENCES loan_agreements(id,application_id), CHECK (outstanding_principal_vnd <= principal_vnd)
```

**`disbursements`** — Yêu cầu giải ngân/đối soát; ngân hàng thực hiện, hỗ trợ người thụ hưởng hợp lệ.
```sql
loan_id uuid NOT NULL REFERENCES loans(id), provider_id uuid NOT NULL REFERENCES data_providers(id), authorization_id uuid NOT NULL, amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), recipient_type text NOT NULL CHECK (recipient_type IN ('BORROWER','BENEFICIARY')), recipient_account_id uuid REFERENCES bank_accounts(id), recipient_ref_ciphertext bytea, idempotency_key text NOT NULL UNIQUE, bank_transaction_ref text, status text NOT NULL CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','CANCELLED')), requested_at timestamptz NOT NULL DEFAULT now(), confirmed_at timestamptz, is_mock boolean NOT NULL DEFAULT true,
FOREIGN KEY (authorization_id,provider_id) REFERENCES lender_integration_authorizations(id,provider_id), UNIQUE (provider_id,bank_transaction_ref), CHECK (recipient_type <> 'BORROWER' OR recipient_account_id IS NOT NULL), CHECK (recipient_type <> 'BENEFICIARY' OR recipient_ref_ciphertext IS NOT NULL), CHECK (status <> 'SUCCESS' OR (bank_transaction_ref IS NOT NULL AND confirmed_at IS NOT NULL))
```

**`repayment_installments`** — Lịch trả nợ theo hợp đồng.
```sql
loan_id uuid NOT NULL REFERENCES loans(id), installment_no integer NOT NULL CHECK (installment_no > 0), due_date date NOT NULL, principal_due_vnd bigint NOT NULL CHECK (principal_due_vnd >= 0), interest_due_vnd bigint NOT NULL CHECK (interest_due_vnd >= 0), fee_due_vnd bigint NOT NULL DEFAULT 0 CHECK (fee_due_vnd >= 0), status text NOT NULL CHECK (status IN ('SCHEDULED','PARTIAL','PAID','OVERDUE','WAIVED')),
UNIQUE (loan_id,installment_no), UNIQUE (id,loan_id)
```

**`repayments`** — Giao dịch trả nợ ngân hàng xác nhận; không phải số dư ví.
```sql
loan_id uuid NOT NULL REFERENCES loans(id), provider_id uuid NOT NULL REFERENCES data_providers(id), amount_vnd bigint NOT NULL CHECK (amount_vnd > 0), idempotency_key text NOT NULL UNIQUE, bank_transaction_ref text, status text NOT NULL CHECK (status IN ('PENDING','SENT','UNKNOWN','SUCCESS','FAILED','REVERSED')), paid_at timestamptz, is_mock boolean NOT NULL DEFAULT true,
UNIQUE (provider_id,bank_transaction_ref), UNIQUE (id,loan_id), CHECK (status <> 'SUCCESS' OR (bank_transaction_ref IS NOT NULL AND paid_at IS NOT NULL))
```

**`repayment_allocations`** — Phân bổ khoản trả vào kỳ nợ, gốc/lãi/phí.
```sql
repayment_id uuid NOT NULL, installment_id uuid NOT NULL, loan_id uuid NOT NULL, principal_vnd bigint NOT NULL DEFAULT 0 CHECK (principal_vnd >= 0), interest_vnd bigint NOT NULL DEFAULT 0 CHECK (interest_vnd >= 0), fee_vnd bigint NOT NULL DEFAULT 0 CHECK (fee_vnd >= 0),
FOREIGN KEY (repayment_id,loan_id) REFERENCES repayments(id,loan_id), FOREIGN KEY (installment_id,loan_id) REFERENCES repayment_installments(id,loan_id), UNIQUE (repayment_id,installment_id), CHECK (principal_vnd+interest_vnd+fee_vnd>0)
```

**`loan_status_history`** — Lịch sử chuyển trạng thái khoản vay.
```sql
loan_id uuid NOT NULL REFERENCES loans(id), from_status text, to_status text NOT NULL, actor_user_id uuid REFERENCES users(id), source text NOT NULL, reason_code text
```

### 07. Blockchain và đồng bộ

**`blockchain_accounts`** — Địa chỉ platform/oracle/lender; key_ref không chứa private key.
```sql
network text NOT NULL CHECK (network IN ('TESTNET','MAINNET','FUTURENET')), address text NOT NULL, purpose text NOT NULL CHECK (purpose IN ('PLATFORM','ORACLE','LENDER','PAYMENT_ORACLE')), organization_id uuid REFERENCES organizations(id), key_ref text, status text NOT NULL DEFAULT 'ACTIVE',
UNIQUE (network,address)
```

**`smart_contracts`** — Registry các contract đã deploy và phiên bản.
```sql
network text NOT NULL CHECK (network IN ('TESTNET','MAINNET','FUTURENET')), contract_address text NOT NULL, contract_type text NOT NULL, version text NOT NULL, wasm_hash bytea CHECK (octet_length(wasm_hash)=32), deployed_at timestamptz, status text NOT NULL DEFAULT 'ACTIVE',
UNIQUE (network,contract_address), UNIQUE (id,network)
```

**`chain_object_links`** — Ánh xạ ID riêng DB với ref ngẫu nhiên trên chain; đúng một loại thực thể.
```sql
contract_id uuid NOT NULL REFERENCES smart_contracts(id), object_ref bytea NOT NULL CHECK (octet_length(object_ref)=32), organization_id uuid REFERENCES organizations(id), package_version_id uuid REFERENCES loan_package_versions(id), application_id uuid REFERENCES loan_applications(id), attestation_id uuid REFERENCES financial_attestations(id), reservation_id uuid REFERENCES capital_reservations(id), loan_id uuid REFERENCES loans(id), disbursement_id uuid REFERENCES disbursements(id), repayment_id uuid REFERENCES repayments(id),
UNIQUE (contract_id,object_ref), CHECK (num_nonnulls(organization_id,package_version_id,application_id,attestation_id,reservation_id,loan_id,disbursement_id,repayment_id)=1)
```

**`outbox_jobs`** — Ghi tác vụ trong cùng transaction nghiệp vụ; worker gửi chain/API sau commit.
```sql
operation text NOT NULL, idempotency_key text NOT NULL UNIQUE, aggregate_type text NOT NULL, aggregate_id uuid NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','RETRY','DONE','DEAD')), attempt_count integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, last_error_code text
```

**`blockchain_transactions`** — Giao dịch thực tế theo từng lần gửi; không dùng hash giả làm bằng chứng.
```sql
job_id uuid NOT NULL REFERENCES outbox_jobs(id), contract_id uuid NOT NULL, network text NOT NULL, operation text NOT NULL, attempt_no integer NOT NULL CHECK (attempt_no>0), tx_hash text, status text NOT NULL CHECK (status IN ('PREPARED','SUBMITTED','UNKNOWN','CONFIRMED','FAILED')), ledger_seq bigint, confirmed_at timestamptz, error_code text,
FOREIGN KEY (contract_id,network) REFERENCES smart_contracts(id,network), UNIQUE (job_id,attempt_no), UNIQUE (network,tx_hash), CHECK (status <> 'CONFIRMED' OR (tx_hash IS NOT NULL AND ledger_seq IS NOT NULL AND confirmed_at IS NOT NULL))
```

**`blockchain_events`** — Sự kiện chain đã đọc; khóa chống xử lý trùng.
```sql
contract_id uuid NOT NULL, network text NOT NULL, event_id text NOT NULL, tx_hash text NOT NULL, ledger_seq bigint NOT NULL, event_type text NOT NULL, object_ref bytea CHECK (octet_length(object_ref)=32), payload jsonb NOT NULL, applied_at timestamptz,
FOREIGN KEY (contract_id,network) REFERENCES smart_contracts(id,network), UNIQUE (network,event_id)
```

**`chain_sync_checkpoints`** — Cursor đồng bộ theo mạng và nguồn RPC/indexer.
```sql
network text NOT NULL, stream_key text NOT NULL, cursor text, last_ledger bigint, updated_at timestamptz NOT NULL DEFAULT now(),
UNIQUE (network,stream_key)
```

### 08. Vận hành

**`notifications`** — Thông báo cho tài khoản theo nghiệp vụ.
```sql
user_id uuid NOT NULL REFERENCES users(id), category text NOT NULL, title text NOT NULL, body text, reference_type text, reference_id uuid, read_at timestamptz
```

**`audit_logs`** — Nhật ký thao tác và thay đổi quyền; không ghi raw PII.
```sql
actor_user_id uuid REFERENCES users(id), organization_id uuid REFERENCES organizations(id), action text NOT NULL, entity_type text NOT NULL, entity_id uuid, correlation_id text, metadata jsonb NOT NULL DEFAULT '{}'
```

**`integration_logs`** — Theo dõi lỗi và đối soát API; không chứa token hay raw payload.
```sql
provider_id uuid NOT NULL REFERENCES data_providers(id), operation text NOT NULL, correlation_id text, status text NOT NULL, error_code text, duration_ms integer CHECK (duration_ms>=0), is_mock boolean NOT NULL DEFAULT true
```

## ERD (core business)
```mermaid
erDiagram
 USERS ||--o| BORROWER_PROFILES : owns
 USERS ||--o{ ORGANIZATION_MEMBERS : joins
 ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : employs
 ORGANIZATIONS ||--o{ LOAN_PACKAGES : owns
 LOAN_PACKAGES ||--o{ LOAN_PACKAGE_VERSIONS : versions
 LOAN_PACKAGE_VERSIONS ||--o{ LOAN_PACKAGE_RULES : defines
 LOAN_PACKAGES ||--o| PACKAGE_BUDGETS : allocates
 BORROWER_PROFILES ||--o{ DATA_CONSENTS : grants
 BORROWER_PROFILES ||--o{ BANK_CONNECTIONS : links
 BANK_CONNECTIONS ||--o{ BANK_ACCOUNTS : contains
 BANK_ACCOUNTS ||--o{ BANK_TRANSACTIONS : records
 BORROWER_PROFILES ||--o{ CREDIT_REPORTS : receives
 CREDIT_REPORTS ||--o{ CREDIT_OBLIGATIONS : contains
 BORROWER_PROFILES ||--o{ FINANCIAL_SNAPSHOTS : owns
 FINANCIAL_SNAPSHOTS ||--o{ FHS_ASSESSMENTS : scores
 FHS_MODEL_VERSIONS ||--o{ FHS_ASSESSMENTS : uses
 BORROWER_PROFILES ||--o{ LOAN_APPLICATIONS : submits
 LOAN_PACKAGE_VERSIONS ||--o{ LOAN_APPLICATIONS : pins
 LOAN_APPLICATIONS ||--o{ LOAN_ASSESSMENTS : evaluates
 FHS_ASSESSMENTS ||--o{ LOAN_ASSESSMENTS : references
 LOAN_ASSESSMENTS ||--o{ FINANCIAL_ATTESTATIONS : attests
 LOAN_APPLICATIONS ||--o{ CAPITAL_RESERVATIONS : reserves
 LOAN_APPLICATIONS ||--o{ LENDER_DECISIONS : decides
 LENDER_DECISIONS ||--o{ LOAN_AGREEMENTS : offers
 LOAN_APPLICATIONS ||--o| LOANS : converts
 LOANS ||--o{ DISBURSEMENTS : sends
 LOANS ||--o{ REPAYMENT_INSTALLMENTS : schedules
 LOANS ||--o{ REPAYMENTS : receives
 REPAYMENTS ||--o{ REPAYMENT_ALLOCATIONS : allocates
 REPAYMENT_INSTALLMENTS ||--o{ REPAYMENT_ALLOCATIONS : receives
```
## On-chain state (Soroban, not SQL tables)
| State | Fields proposed | SQL mapping |
|---|---|---|
| Lender authority | random organization ref, authorized address, active flag | organizations, blockchain_accounts, chain_object_links |
| Policy | random package ref, version, commitment, public limits, term limits, status | loan_packages, loan_package_versions, loan_package_rules |
| Budget | package ref, limit, reserved, disbursed, revision | package_budgets (mirror only in STELLAR mode) |
| Attestation | random per-application ref, policy commitment, authorized issuer, pass flag, expiry, used/revoked flag | financial_attestations |
| Reservation | random ref, policy version, amount (demo), expiry, state | capital_reservations |
| Loan lifecycle | random loan ref, allowed transitions, payment proof refs, settlement status | loans, disbursements, repayments |
| Replay protection | operation/reference IDs, used flags | outbox_jobs, blockchain_transactions, blockchain_events |

Public-chain warning: all arguments, events and storage are public, including amounts, eligibility flags and metadata. The above full numerical allocation/repayment demo uses synthetic data ONLY. Production: privacy impact assessment; aggregate budget only if authorized; consider commitments/private execution or keep individual amount/status off-chain and anchor batches. No CCCD, names, customer IDs, account numbers, detailed FHS/DTI, transaction history, raw CIC, secrets or real documents on public chain. Random IDs do not ensure anonymity. Attestation hash = SHA-256 over canonical versioned payload plus cryptographically random nonce (kept private), bind application, policy, amount/term, expiry and unique purpose. Authorized issuer checks and replay protection are essential. A hash does not prove truth or confidentiality.

## Execution and authority
- OFF-CHAIN is authoritative for personal data, FHS, contracts, bank decisions, bank disbursement and repayment facts. STELLAR is authoritative for contract policy, allocation and confirmed contract state in Stellar mode. SQL mirrors chain only after confirmed events. A conditional eligibility decision does not mean bank approval or money transfer.
- Lender approves/publishes policy; Backend calculates FHS and private conditions; Oracle signs attestation bound to specific application/policy/terms. Contract checks issuer, validity, pass flag, limits, amount, term, budget, idempotency and reserves atomically. No direct access from Contract to bank APIs.
- Lender confirms decision through approved API or authorized automation; borrower accepts agreement. Backend verifies payout account ownership or approved beneficiary. Bank validates and executes transfer, returns authoritative confirmation. Contract consumes reservation after confirmed bank transfer (verified payment oracle); retries use same payment idempotency key. Unknown status is reconciled before retry. Never release a reservation with pending/unknown bank transfer. Refund/expiry/cancel must be explicit, authorized transitions. Contract expiry requires a transaction trigger.
- Repayments directly to lender; only verified bank success updates allocations, principal and settlement. Don't count existing FinTrust loans twice if already in credit report. No token or VND custody in core MVP. Escrow with test token is optional and not included in schema.
- Use outbox for all chain/API calls, idempotent event inbox with cursor, retry/dead letter, reconciliation, no DB transaction held while awaiting network. Chain errors are technical, not credit rejection.
- Service-layer transactional guards still required: consent scopes/expiry/recipient; source-provider match; data completeness; FHS model validity and expiry; policy rule ownership; approved lender; package open; current version or valid pinned offer; tenant membership + assignment; bank decision/amount/terms consistency; check active lender API authorization, organization/provider match and amount/scope; payout ownership; allocation sum <= payment/remaining due; one active loan per lender if agreed; serialize concurrent applications by borrower and re-check obligations. No live payments with mock data; separate environments/credentials. Use restricted backend roles, RLS if client-direct access, encrypted PII, append-only audit, external Auth and secret manager, retention and backup. SQL is not a full authorization or financial transaction engine.

## Run locally (fresh DB only)
```sh
createdb fintrust_db
psql -v ON_ERROR_STOP=1 -d fintrust_db -f fintrust_schema.sql
psql -v ON_ERROR_STOP=1 -d fintrust_db -f fintrust_seed.sql
```
Supabase: use SQL editor/migrations in a fresh project; do not expose fintrust schema through client API. Auth provider accounts must be created separately and mapped to users.auth_subject. No actual login credentials are seeded. No live database connection or on-chain deployment was performed.

Seed: one fictional lender, owner/manager/staff/admin, two borrowers, 6 months of synthetic transactions, credit obligations, consent, a draft package and two draft applications. FHS 82 and 52 are fixtures based on weighted component scores, not validated model output; the synthetic salary series has matching population CV; conversion rules are missing, and identity/age fixtures and projected DTI still need completion before end-to-end approval. Replace with approved data and scoring rules. Draft package is not exposed by public marketplace until actual publish (or explicitly separate DB_PREVIEW path). No fake transaction hash or successful bank payment is seeded.

## Remaining decisions
- Confirm actual DB/ORM stack and current migrations; do not apply fresh-schema SQL blindly to existing project.
- FHS component conversion thresholds/validity, eligible nationalities and age, interest schedule and fees, exposure limits and expiry/renewal rules, lender API and lawful access, custody model, exact policy approval scope.
- The schema provides structure and selected integrity constraints; no deployed Smart Contract, real bank integration, production RLS or complete domain transaction functions. PostgreSQL runtime test required before merging.
