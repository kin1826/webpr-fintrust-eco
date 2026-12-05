SET ROLE fintrust_runtime;
SET search_path = fintrust, pg_catalog;

CREATE FUNCTION pg_temp.reviewed_pdf(app uuid, report uuid, actor uuid) RETURNS uuid
LANGUAGE plpgsql AS $test$
DECLARE version uuid;
BEGIN
  INSERT INTO fintrust.report_pdf_versions(report_id,application_id,version_no,template_version,generated_at,pdf_bytes)
    VALUES(report,app,1,'sql-constraint-fixture',now(),convert_to('%PDF-1.4'||repeat(' ',64),'UTF8')) RETURNING id INTO version;
  INSERT INTO fintrust.report_pdf_views(pdf_version_id,application_id,actor_id,actor_role)
    VALUES(version,app,actor,'PLATFORM_ADMIN');
  RETURN version;
END $test$;

DO $$
DECLARE
  a applications;
  b applications;
  admin uuid;
  report uuid;
  pdf uuid;
  owner_id uuid;
  other_owner uuid;
  staff_id uuid;
  expired_id uuid := gen_random_uuid();
  stale_id uuid := gen_random_uuid();
  valid_id uuid := gen_random_uuid();
  payout_id uuid := gen_random_uuid();
  call text;
BEGIN
  SELECT * INTO STRICT a FROM applications WHERE submitted_at IS NOT NULL;
  SELECT * INTO STRICT b FROM applications WHERE submitted_at IS NULL;
  SELECT id INTO STRICT admin FROM users WHERE fixture_key='user-admin';
  SELECT id INTO STRICT report FROM assessment_reports WHERE application_id=a.id;
  SELECT id INTO STRICT owner_id FROM members WHERE organization_id=a.organization_id AND role='LENDER_OWNER';
  SELECT id INTO STRICT other_owner FROM members WHERE organization_id=b.organization_id AND role='LENDER_OWNER';
  SELECT id INTO STRICT staff_id FROM members WHERE organization_id=a.organization_id AND role='LENDER_STAFF';
  IF (SELECT count(*) FROM staff_reports WHERE member_id=staff_id)<>1
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='fintrust'
         AND table_name='staff_reports' AND column_name IN ('components','reviewer_summary')) THEN
    RAISE EXCEPTION 'Staff report projection is incorrect';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM notifications WHERE user_id=admin AND report_id=report)
     OR NOT EXISTS (SELECT 1 FROM notifications n JOIN members m ON n.user_id=m.user_id
         WHERE m.id=owner_id AND n.report_id=report) THEN RAISE EXCEPTION 'Shared report inbox evidence missing'; END IF;

  FOREACH call IN ARRAY ARRAY[
    format('UPDATE assignments SET member_id=%L WHERE application_id=%L',other_owner,a.id),
    format('UPDATE applications SET payout_account_id=%L WHERE id=%L',a.payout_account_id,b.id),
    format('UPDATE applications SET sharing_consent_id=%L WHERE id=%L',a.sharing_consent_id,b.id),
    format('UPDATE applications SET package_version_id=%L WHERE id=%L',a.package_version_id,b.id),
    format('INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason) VALUES (%L,%L,%L,%L,%L)',a.id,a.organization_id,owner_id,'AGREE','premature')
  ] LOOP
    BEGIN
      EXECUTE call;
      RAISE EXCEPTION 'Expected foreign_key_violation';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
  END LOOP;

  BEGIN
    UPDATE package_versions SET annual_interest_pct=99 WHERE id=a.package_version_id;
    RAISE EXCEPTION 'Expected immutable published version';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE applications SET amount_vnd=amount_vnd+1 WHERE id=a.id;
    RAISE EXCEPTION 'Expected immutable submitted application';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    CREATE TABLE fintrust.runtime_cannot_create (id integer);
    RAISE EXCEPTION 'Runtime can create schema tables';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE users SET kind='PLATFORM_ADMIN' WHERE id=a.borrower_id;
    RAISE EXCEPTION 'Runtime can update user role directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO admin_decisions (application_id,report_id,actor_id,decision,reason)
      VALUES (a.id,report,admin,'APPROVE','without PDF confirmation');
    RAISE EXCEPTION 'Admin decision without PDF confirmation was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  pdf := pg_temp.reviewed_pdf(a.id,report,admin);
  INSERT INTO admin_decisions (application_id,report_id,actor_id,decision,reason,pdf_version_id)
    VALUES (a.id,report,admin,'APPROVE','manual demo review',pdf);
  BEGIN
    INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason)
      VALUES (a.id,a.organization_id,staff_id,'AGREE','staff must be blocked');
    RAISE EXCEPTION 'Expected Staff to be denied';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason)
    VALUES (a.id,a.organization_id,owner_id,'AGREE','manual bank confirmation');
  INSERT INTO terms_versions (id,application_id,version_no,package_version_id,amount_vnd,term_months,document_ref,terms_payload,offered_at,expires_at)
    VALUES (expired_id,a.id,1,a.package_version_id,a.amount_vnd,a.term_months,'demo-expired','{}',now()-interval '2 hours',now()-interval '1 hour');
  BEGIN
    INSERT INTO terms_acceptances (application_id,terms_version_id,borrower_id) VALUES (a.id,expired_id,a.borrower_id);
    RAISE EXCEPTION 'Expected expired terms to be denied';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO terms_versions (id,application_id,version_no,package_version_id,amount_vnd,term_months,document_ref,terms_payload,expires_at)
    VALUES (stale_id,a.id,2,a.package_version_id,a.amount_vnd,a.term_months,'demo-stale','{}',now()+interval '1 hour'),
           (valid_id,a.id,3,a.package_version_id,a.amount_vnd,a.term_months,'demo-current','{}',now()+interval '1 hour');
  BEGIN
    INSERT INTO terms_acceptances (application_id,terms_version_id,borrower_id) VALUES (a.id,stale_id,a.borrower_id);
    RAISE EXCEPTION 'Expected superseded offer to be denied';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO payouts (application_id,terms_version_id,recipient_account_id,amount_vnd,request_key)
      VALUES (a.id,valid_id,a.payout_account_id,a.amount_vnd,'premature');
    RAISE EXCEPTION 'Expected no payout before acceptance';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  INSERT INTO terms_acceptances (application_id,terms_version_id,borrower_id) VALUES (a.id,valid_id,a.borrower_id);
  INSERT INTO payouts (id,application_id,terms_version_id,recipient_account_id,amount_vnd,request_key)
    VALUES (payout_id,a.id,valid_id,a.payout_account_id,a.amount_vnd,'first');
  UPDATE bank_accounts SET linked=false,is_primary=false WHERE id=a.payout_account_id;
  BEGIN
    UPDATE payouts SET status='SENT' WHERE id=payout_id;
    RAISE EXCEPTION 'Expected disconnected account to block sending';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE bank_accounts SET linked=true,is_primary=true WHERE id=a.payout_account_id;
  UPDATE payouts SET status='SENT' WHERE id=payout_id;
  UPDATE payouts SET status='UNKNOWN' WHERE id=payout_id;
  BEGIN
    INSERT INTO payouts (application_id,terms_version_id,recipient_account_id,amount_vnd,request_key)
      VALUES (a.id,valid_id,a.payout_account_id,a.amount_vnd,'retry-unknown');
    RAISE EXCEPTION 'Expected UNKNOWN to block payout retry';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE payouts SET status='FAILED' WHERE id=payout_id;
    RAISE EXCEPTION 'Expected reconciliation requirement';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT total_disbursed_vnd FROM successful_payout_totals WHERE borrower_id=a.borrower_id)<>0 THEN
    RAISE EXCEPTION 'UNKNOWN counted as credited';
  END IF;
  UPDATE payouts SET status='SUCCESS',provider_reference='SIM-PAYOUT-01',
    reconciliation_reference='SIM-RECON-01',confirmed_at=now() WHERE id=payout_id;
  BEGIN
    INSERT INTO payouts (application_id,terms_version_id,recipient_account_id,amount_vnd,request_key)
      VALUES (a.id,valid_id,a.payout_account_id,a.amount_vnd,'duplicate-credit');
    RAISE EXCEPTION 'Expected SUCCESS to prevent second credit';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF (SELECT total_disbursed_vnd FROM successful_payout_totals WHERE borrower_id=a.borrower_id)<>a.amount_vnd
     OR (SELECT total_disbursed_vnd FROM successful_payout_totals WHERE borrower_id=b.borrower_id)<>0 THEN
    RAISE EXCEPTION 'Payout total is incorrect or leaked between borrowers';
  END IF;
  RAISE NOTICE 'Cross-tenant, report, grants, immutable version, decision, terms, UNKNOWN and payout totals passed';
END $$;

BEGIN;
DO $$
DECLARE
  base_app applications;
  denied_app uuid := gen_random_uuid();
  bank_declined_app uuid := gen_random_uuid();
  candidate uuid;
  report uuid;
  pdf uuid;
  admin uuid;
  manager uuid;
  other_owner uuid;
BEGIN
  SELECT * INTO STRICT base_app FROM applications WHERE submitted_at IS NOT NULL;
  SELECT id INTO STRICT admin FROM users WHERE fixture_key='user-admin';
  SELECT id INTO STRICT manager FROM members WHERE organization_id=base_app.organization_id AND role='LENDER_MANAGER';
  SELECT id INTO STRICT other_owner FROM members WHERE organization_id<>base_app.organization_id AND role='LENDER_OWNER'
    AND status='ACTIVE' ORDER BY id LIMIT 1;
  FOREACH candidate IN ARRAY ARRAY[denied_app,bank_declined_app] LOOP
    INSERT INTO applications (id,borrower_id,organization_id,package_id,package_version_id,fhs_assessment_id,
      assessment_consent_id,sharing_consent_id,payout_account_id,amount_vnd,term_months,submitted_at)
    VALUES (candidate,base_app.borrower_id,base_app.organization_id,base_app.package_id,base_app.package_version_id,
      base_app.fhs_assessment_id,base_app.assessment_consent_id,base_app.sharing_consent_id,base_app.payout_account_id,
      base_app.amount_vnd,base_app.term_months,now());
    INSERT INTO assessment_reports (application_id,version,reviewer_summary,staff_summary)
      VALUES (candidate,'test','demo','demo') RETURNING id INTO report;
    BEGIN
      INSERT INTO admin_decisions (application_id,report_id,actor_id,decision,reason)
        VALUES (candidate,report,admin,'APPROVE','outside review scope');
      RAISE EXCEPTION 'Admin outside review scope can decide';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO admin_review_scopes (application_id,admin_id) VALUES (candidate,admin);
    pdf := pg_temp.reviewed_pdf(candidate,report,admin);
    INSERT INTO admin_decisions (application_id,report_id,actor_id,decision,reason,pdf_version_id)
      VALUES (candidate,report,admin,CASE WHEN candidate=denied_app THEN 'DECLINE' ELSE 'APPROVE' END,'demo decision',pdf);
  END LOOP;
  BEGIN
    INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason)
      VALUES (denied_app,base_app.organization_id,manager,'AGREE','must be denied');
    RAISE EXCEPTION 'Bank can confirm after Admin decline';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason)
      VALUES (bank_declined_app,base_app.organization_id,other_owner,'AGREE','must be denied');
    RAISE EXCEPTION 'Bank actor from another tenant can decide';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO bank_decisions (application_id,organization_id,actor_member_id,decision,reason)
    VALUES (bank_declined_app,base_app.organization_id,manager,'DECLINE','demo bank decline');
  BEGIN
    INSERT INTO terms_versions (application_id,version_no,package_version_id,amount_vnd,term_months,document_ref,terms_payload,expires_at)
      VALUES (bank_declined_app,1,base_app.package_version_id,base_app.amount_vnd,base_app.term_months,'demo','{}',now()+interval '1 hour');
    RAISE EXCEPTION 'Bank decline can issue terms';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  RAISE NOTICE 'Unscoped Admin, cross-tenant Owner, Admin decline and bank decline passed';
END $$;
ROLLBACK;
