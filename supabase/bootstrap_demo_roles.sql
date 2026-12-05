-- Run once as the project database administrator after review. This creates
-- role identities only; it does not set passwords or read/write business data.
-- Set each login password through a secure psql session before connecting as it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_migrator') THEN
    CREATE ROLE fintrust_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_runtime') THEN
    CREATE ROLE fintrust_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='fintrust_provisioner') THEN
    CREATE ROLE fintrust_provisioner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
  END IF;
END $$;

DO $$
BEGIN
  EXECUTE format('GRANT CREATE ON DATABASE %I TO fintrust_migrator',current_database());
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN
       ('fintrust_migrator','fintrust_runtime','fintrust_provisioner')
       AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN
    RAISE EXCEPTION 'FinTrust roles must not have administrative attributes';
  END IF;
END $$;
