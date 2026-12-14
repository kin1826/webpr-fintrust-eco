BEGIN;
SET LOCAL ROLE fintrust_migrator;
SET LOCAL search_path = fintrust, pg_catalog;
SELECT pg_advisory_xact_lock(hashtext('fintrust.v02.demo.seed'));
CREATE TABLE IF NOT EXISTS seed_history (
  version text PRIMARY KEY,
  installed_at timestamptz NOT NULL DEFAULT now()
);
DO $compat$
DECLARE
  seed_sql text := $statement$
DO $seed$
BEGIN
  IF EXISTS (SELECT 1 FROM seed_history WHERE version='v02-demo-01') THEN
    RETURN;
  END IF;

  INSERT INTO users (id,fixture_key,email,display_name,kind) VALUES
    ('55aeadd0-3095-5b80-8744-9ba9c07c9370', 'user-admin', 'user-admin@example.invalid', 'FinTrust Demo Admin', 'PLATFORM_ADMIN'),
    ('78286032-a7a6-50a7-89e7-641596aa095d', 'user-hd-owner', 'user-hd-owner@example.invalid', 'Hải Đăng Demo Owner', 'LENDER'),
    ('5d4d9410-305e-5dcb-90ca-277e7f6f5a7b', 'user-hd-manager', 'user-hd-manager@example.invalid', 'Hải Đăng Demo Manager', 'LENDER'),
    ('ea8afba7-d672-58ff-b84a-f29cb96f3c51', 'user-hd-staff', 'user-hd-staff@example.invalid', 'Hải Đăng Demo Staff', 'LENDER'),
    ('58fffec9-f288-590d-ac06-512b4ae8caba', 'user-ma-owner', 'user-ma-owner@example.invalid', 'Mộc Ánh Demo Owner', 'LENDER'),
    ('58b80eed-9a19-5a31-9267-573d452e5f93', 'user-vs-owner', 'user-vs-owner@example.invalid', 'Vườn Sáng Demo Owner', 'LENDER'),
    ('cedf8bfa-4ff2-5402-bd40-73be2b5518cc', 'user-bm-owner', 'user-bm-owner@example.invalid', 'Bến Mây Demo Owner', 'LENDER'),
    ('3992cd65-f6f0-5782-8f79-9b3f20709580', 'user-borrower-1', 'user-borrower-1@example.invalid', 'Minh Anh Demo', 'BORROWER'),
    ('07c8c57e-b44a-530e-b4ea-ba1607f59330', 'user-borrower-2', 'user-borrower-2@example.invalid', 'Khánh Linh Demo', 'BORROWER'),
    ('62f01374-87d7-5f83-83a2-dadf3a3e1e04', 'user-borrower-missing', 'user-borrower-missing@example.invalid', 'Borrower thiếu dữ liệu Demo', 'BORROWER');
  INSERT INTO organizations (id,code,name,kind,status) VALUES
    ('08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', 'org-hai-dang', 'Hải Đăng Demo', 'BANK', 'ACTIVE'),
    ('9c0c6aeb-23ce-5189-8530-f87d1ea6485f', 'org-moc-anh', 'Mộc Ánh Demo', 'FINANCE_COMPANY', 'ACTIVE'),
    ('722578bd-5203-5279-9b21-726dec7400d8', 'org-vuon-sang', 'Vườn Sáng Demo', 'FINANCE_COMPANY', 'DRAFT'),
    ('00925313-11d1-51c6-8223-e03f18289685', 'org-ben-may', 'Bến Mây Demo', 'BANK', 'PENDING_VERIFICATION'),
    ('36f2b801-29c0-52a4-924d-9a0206d21f92', 'org-doi-gio', 'Đồi Gió Demo', 'FINANCE_COMPANY', 'SUSPENDED');
  INSERT INTO members (id,organization_id,user_id,role) VALUES
    ('5a3ee0d2-2e36-540f-8c83-89460c7f60fa', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', '78286032-a7a6-50a7-89e7-641596aa095d', 'LENDER_OWNER'),
    ('bcd1cdfe-5f2e-519f-880c-9bef5130060e', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', '5d4d9410-305e-5dcb-90ca-277e7f6f5a7b', 'LENDER_MANAGER'),
    ('30207c86-9e6c-53b4-a8e5-134209517589', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', 'ea8afba7-d672-58ff-b84a-f29cb96f3c51', 'LENDER_STAFF'),
    ('72ca61ed-7a11-56bf-9330-0521f4321988', '9c0c6aeb-23ce-5189-8530-f87d1ea6485f', '58fffec9-f288-590d-ac06-512b4ae8caba', 'LENDER_OWNER'),
    ('7612cb85-0dc2-516c-9c33-256beca1f879', '722578bd-5203-5279-9b21-726dec7400d8', '58b80eed-9a19-5a31-9267-573d452e5f93', 'LENDER_OWNER'),
    ('ab4db796-a914-51a2-8deb-b5490aca18eb', '00925313-11d1-51c6-8223-e03f18289685', 'cedf8bfa-4ff2-5402-bd40-73be2b5518cc', 'LENDER_OWNER');
  INSERT INTO borrowers (user_id,identity_status,identity_verified_at) VALUES
    ('3992cd65-f6f0-5782-8f79-9b3f20709580', 'VERIFIED', now()),
    ('07c8c57e-b44a-530e-b4ea-ba1607f59330', 'UNVERIFIED', NULL),
    ('62f01374-87d7-5f83-83a2-dadf3a3e1e04', 'UNVERIFIED', NULL);
  INSERT INTO fts_models (version) VALUES ('FTS-DEMO-0.1');
  INSERT INTO financial_snapshots (id,borrower_id,source_version,captured_at,synthetic_inputs) VALUES
    ('d5bf2b44-eb9a-5936-9442-ff31b9f31a6b', '3992cd65-f6f0-5782-8f79-9b3f20709580', 'fixture-v1', now(), '{"monthlyIncomeVnd": 20000000, "monthlyExpenseVnd": 12000000, "monthlyDebtPaymentVnd": 3000000, "essentialExpenseVnd": 8000000, "liquidAssetsVnd": 48000000, "incomeCv": 0.1}'),
    ('3a115540-a137-5331-8027-7268899db4eb', '07c8c57e-b44a-530e-b4ea-ba1607f59330', 'fixture-v1', now(), '{"monthlyIncomeVnd": 12000000, "monthlyExpenseVnd": 11000000, "monthlyDebtPaymentVnd": 6000000, "essentialExpenseVnd": 8000000, "liquidAssetsVnd": 4000000, "incomeCv": 0.4}'),
    ('1d9afa36-c8c7-554a-9c4e-c9de6b23113c', '62f01374-87d7-5f83-83a2-dadf3a3e1e04', 'fixture-v1', now(), '{"monthlyIncomeVnd": null}');
  INSERT INTO fts_assessments (id,borrower_id,snapshot_id,model_version,readiness,score,assessed_at,is_fixture) VALUES ('9514cdf7-f4fa-5bd7-922f-4585ae510e56', '3992cd65-f6f0-5782-8f79-9b3f20709580', 'd5bf2b44-eb9a-5936-9442-ff31b9f31a6b', 'FTS-DEMO-0.1', 'READY', 82, now(), true);
  INSERT INTO fts_assessments (id,borrower_id,snapshot_id,model_version,readiness,score,assessed_at,is_fixture) VALUES ('b6b85e70-037a-5ed9-91a2-3f5ebbed575e', '07c8c57e-b44a-530e-b4ea-ba1607f59330', '3a115540-a137-5331-8027-7268899db4eb', 'FTS-DEMO-0.1', 'READY', 52, now(), true);
  INSERT INTO fts_assessments (id,borrower_id,snapshot_id,model_version,readiness,score,assessed_at,is_fixture) VALUES ('a637406c-1bb5-569e-95ae-0f6a2749e291', '62f01374-87d7-5f83-83a2-dadf3a3e1e04', '1d9afa36-c8c7-554a-9c4e-c9de6b23113c', 'FTS-DEMO-0.1', 'INSUFFICIENT_DATA', NULL, now(), true);
  INSERT INTO bank_accounts (id,borrower_id,account_mask,linked,is_primary) VALUES ('5b715635-5779-58f6-9ebf-f8d7e439ba7e','3992cd65-f6f0-5782-8f79-9b3f20709580','****0001',true,true);
  INSERT INTO bank_accounts (id,borrower_id,account_mask,linked,is_primary) VALUES ('bb24d7c5-8b67-5117-a65d-ca6b8dfa53ac','07c8c57e-b44a-530e-b4ea-ba1607f59330','****0002',false,false);
  INSERT INTO consents (id,borrower_id,recipient_org_id,purpose,scopes,policy_version,granted_at,expires_at) VALUES ('c50b5fab-cf3c-51e4-a99b-2b18e2acae35','3992cd65-f6f0-5782-8f79-9b3f20709580',NULL,'ASSESSMENT',ARRAY['fts','eligibility'],'DEMO-1',now(),now()+interval '30 days');
  INSERT INTO consents (id,borrower_id,recipient_org_id,purpose,scopes,policy_version,granted_at,expires_at) VALUES ('ec1c3575-e118-56d1-8176-1a699f29c756','3992cd65-f6f0-5782-8f79-9b3f20709580','08ee7e70-941f-55d6-89c9-1f0ae7eb62f6','LENDER_SHARE',ARRAY['fts','eligibility'],'DEMO-1',now(),now()+interval '30 days');
  INSERT INTO consents (id,borrower_id,recipient_org_id,purpose,scopes,policy_version,granted_at,expires_at) VALUES ('ea896f30-5c86-5271-aab0-eb24ee64d6cd','07c8c57e-b44a-530e-b4ea-ba1607f59330',NULL,'ASSESSMENT',ARRAY['fts','eligibility'],'DEMO-1',now(),now()+interval '30 days');
  INSERT INTO consents (id,borrower_id,recipient_org_id,purpose,scopes,policy_version,granted_at,expires_at) VALUES ('fe4f773c-30a1-5fa6-80a7-c576b029f56f','07c8c57e-b44a-530e-b4ea-ba1607f59330','9c0c6aeb-23ce-5189-8530-f87d1ea6485f','LENDER_SHARE',ARRAY['fts','eligibility'],'DEMO-1',now(),now()+interval '30 days');
  INSERT INTO packages (id,organization_id,code) VALUES
    ('338324da-1140-5df7-90bb-cd6813217676', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', 'demo-org-hai-dang');
  INSERT INTO package_versions (id,package_id,organization_id,version_no,name,status,min_vnd,max_vnd,min_months,max_months,annual_interest_pct,repayment_method,published_at) VALUES
    ('8ff64106-220d-5552-a3fe-007319c0edda', '338324da-1140-5df7-90bb-cd6813217676', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', 1, 'Gói vay org-hai-dang', 'PUBLISHED', 10000000, 100000000, 6, 24, 12, 'EQUAL_PRINCIPAL', now());
  INSERT INTO packages (id,organization_id,code) VALUES
    ('0bc3a5d1-f9f9-5abf-add7-0880ed97bc25', '9c0c6aeb-23ce-5189-8530-f87d1ea6485f', 'demo-org-moc-anh');
  INSERT INTO package_versions (id,package_id,organization_id,version_no,name,status,min_vnd,max_vnd,min_months,max_months,annual_interest_pct,repayment_method,published_at) VALUES
    ('2463f3b9-cdc9-58a3-96cb-af1a3f8ad4cc', '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25', '9c0c6aeb-23ce-5189-8530-f87d1ea6485f', 1, 'Gói vay org-moc-anh', 'PUBLISHED', 10000000, 100000000, 6, 24, 12, 'EQUAL_PRINCIPAL', now());
  INSERT INTO packages (id,organization_id,code) VALUES
    ('1a12f288-2f20-5abc-a1b7-21481fedcbe4', '36f2b801-29c0-52a4-924d-9a0206d21f92', 'demo-org-doi-gio');
  INSERT INTO package_versions (id,package_id,organization_id,version_no,name,status,min_vnd,max_vnd,min_months,max_months,annual_interest_pct,repayment_method,published_at) VALUES
    ('02bf3723-a1fb-5d63-a941-f60bf8943fa3', '1a12f288-2f20-5abc-a1b7-21481fedcbe4', '36f2b801-29c0-52a4-924d-9a0206d21f92', 1, 'Gói vay org-doi-gio', 'DRAFT', 10000000, 100000000, 6, 24, 12, 'EQUAL_PRINCIPAL', NULL);
  INSERT INTO applications (id,borrower_id,organization_id,package_id,package_version_id,fts_assessment_id,assessment_consent_id,sharing_consent_id,payout_account_id,amount_vnd,term_months,submitted_at) VALUES
    ('fc37641b-9712-50e2-8f4c-e688e95a227a', '3992cd65-f6f0-5782-8f79-9b3f20709580', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', '338324da-1140-5df7-90bb-cd6813217676', '8ff64106-220d-5552-a3fe-007319c0edda', '9514cdf7-f4fa-5bd7-922f-4585ae510e56', 'c50b5fab-cf3c-51e4-a99b-2b18e2acae35', 'ec1c3575-e118-56d1-8176-1a699f29c756', '5b715635-5779-58f6-9ebf-f8d7e439ba7e', 30000000, 12, now());
  INSERT INTO applications (id,borrower_id,organization_id,package_id,package_version_id,fts_assessment_id,assessment_consent_id,sharing_consent_id,payout_account_id,amount_vnd,term_months,submitted_at) VALUES
    ('cc957f8c-9852-5ad8-8c83-b43c28a12437', '07c8c57e-b44a-530e-b4ea-ba1607f59330', '9c0c6aeb-23ce-5189-8530-f87d1ea6485f', '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25', '2463f3b9-cdc9-58a3-96cb-af1a3f8ad4cc', 'b6b85e70-037a-5ed9-91a2-3f5ebbed575e', 'ea896f30-5c86-5271-aab0-eb24ee64d6cd', 'fe4f773c-30a1-5fa6-80a7-c576b029f56f', 'bb24d7c5-8b67-5117-a65d-ca6b8dfa53ac', 30000000, 12, NULL);
  INSERT INTO assessment_reports (id,application_id,version,reviewer_summary,staff_summary,components) VALUES
    ('b0acda5c-dc8e-5861-a5ac-a11fb0db835f', 'fc37641b-9712-50e2-8f4c-e688e95a227a', 'demo-report-v1', 'Báo cáo từ fixture tổng hợp 82/100.', 'Báo cáo mô phỏng đã sẵn sàng.', '{"D": 80, "A": 80, "R": 80, "I": 90}');
  INSERT INTO assignments (application_id,organization_id,member_id) VALUES
    ('fc37641b-9712-50e2-8f4c-e688e95a227a', '08ee7e70-941f-55d6-89c9-1f0ae7eb62f6', '30207c86-9e6c-53b4-a8e5-134209517589');
  INSERT INTO admin_review_scopes (application_id,admin_id) VALUES
    ('fc37641b-9712-50e2-8f4c-e688e95a227a', '55aeadd0-3095-5b80-8744-9ba9c07c9370');
  INSERT INTO notifications (user_id,application_id,report_id,event_key) VALUES
    ('55aeadd0-3095-5b80-8744-9ba9c07c9370', 'fc37641b-9712-50e2-8f4c-e688e95a227a', 'b0acda5c-dc8e-5861-a5ac-a11fb0db835f', 'REPORT_READY:app-a:v1'),
    ('78286032-a7a6-50a7-89e7-641596aa095d', 'fc37641b-9712-50e2-8f4c-e688e95a227a', 'b0acda5c-dc8e-5861-a5ac-a11fb0db835f', 'REPORT_READY:app-a:v1'),
    ('5d4d9410-305e-5dcb-90ca-277e7f6f5a7b', 'fc37641b-9712-50e2-8f4c-e688e95a227a', 'b0acda5c-dc8e-5861-a5ac-a11fb0db835f', 'REPORT_READY:app-a:v1'),
    ('ea8afba7-d672-58ff-b84a-f29cb96f3c51', 'fc37641b-9712-50e2-8f4c-e688e95a227a', 'b0acda5c-dc8e-5861-a5ac-a11fb0db835f', 'REPORT_READY:app-a:v1');
  INSERT INTO seed_history(version) VALUES ('v02-demo-01');
END;
$seed$;
$statement$;
BEGIN
  -- The early v0.2 upgrade smoke also seeds before the terminology migration.
  IF to_regclass('fintrust.fts_assessments') IS NULL THEN
    seed_sql := replace(replace(seed_sql,'fts','fhs'),'FTS','FHS');
  END IF;
  EXECUTE seed_sql;
END;
$compat$;
COMMIT;
