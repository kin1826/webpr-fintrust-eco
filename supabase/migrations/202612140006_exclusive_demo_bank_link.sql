BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE FUNCTION fintrust.guard_exclusive_demo_bank_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,fintrust AS $$
DECLARE
  account_ref text;
BEGIN
  SELECT a.demo_account_ref INTO STRICT account_ref
  FROM bank_accounts a WHERE a.id=NEW.account_id AND a.borrower_id=NEW.borrower_id;

  IF account_ref IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fintrust:demo-bank-link:' || account_ref,0));

  IF EXISTS (
    SELECT 1 FROM bank_accounts a
    JOIN demo_bank_links l ON (l.account_id,l.borrower_id)=(a.id,a.borrower_id)
    JOIN consents c ON (c.id,c.borrower_id)=(l.consent_id,l.borrower_id)
    WHERE a.demo_account_ref=account_ref AND a.borrower_id<>NEW.borrower_id AND a.linked
      AND c.revoked_at IS NULL AND c.granted_at<=clock_timestamp() AND c.expires_at>clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'Tài khoản ngân hàng mẫu đã có liên kết đang hoạt động.'
      USING ERRCODE='23505', CONSTRAINT='exclusive_demo_bank_link';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION fintrust.guard_exclusive_demo_bank_link() FROM PUBLIC;
CREATE TRIGGER check_exclusive_demo_bank_link
BEFORE INSERT ON fintrust.demo_bank_links
FOR EACH ROW EXECUTE FUNCTION fintrust.guard_exclusive_demo_bank_link();

COMMIT;
