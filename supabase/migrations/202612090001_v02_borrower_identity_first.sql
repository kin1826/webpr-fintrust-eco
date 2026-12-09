BEGIN;
SET LOCAL ROLE fintrust_migrator;

ALTER TABLE fintrust.borrowers
  ADD COLUMN full_name text,
  ADD COLUMN date_of_birth date,
  ADD COLUMN phone text,
  ADD COLUMN occupation_summary text,
  ADD COLUMN profile_version integer NOT NULL DEFAULT 0,
  ADD COLUMN identity_profile_version integer NOT NULL DEFAULT 0,
  ADD COLUMN legacy_identity_allowed boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT borrower_profile_complete CHECK (
    (profile_version=0 AND identity_profile_version=0 AND num_nonnulls(full_name,date_of_birth,phone,occupation_summary)=0)
    OR (identity_profile_version BETWEEN 1 AND profile_version
      AND num_nonnulls(full_name,date_of_birth,phone,occupation_summary)=4
      AND char_length(full_name) BETWEEN 1 AND 120 AND char_length(occupation_summary) BETWEEN 1 AND 240
      AND phone ~ '^\+84[35789][0-9]{8}$')
  );
ALTER TABLE fintrust.borrowers ALTER COLUMN legacy_identity_allowed SET DEFAULT false;

CREATE TABLE fintrust.borrower_identity_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES fintrust.borrowers(user_id),
  profile_version integer NOT NULL CHECK (profile_version > 0),
  full_name text NOT NULL,
  date_of_birth date NOT NULL,
  front_captured boolean NOT NULL DEFAULT false,
  back_captured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (statement_timestamp()+interval '30 minutes'),
  verified_at timestamptz,
  cancelled_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (verified_at IS NULL OR (front_captured AND back_captured AND cancelled_at IS NULL
    AND verified_at >= created_at AND verified_at < expires_at)),
  CHECK (cancelled_at IS NULL OR (cancelled_at >= created_at AND cancelled_at < expires_at))
);

CREATE INDEX borrower_identity_session_history
  ON fintrust.borrower_identity_sessions (borrower_id, created_at DESC, id DESC);

GRANT SELECT, INSERT ON fintrust.borrower_identity_sessions TO fintrust_runtime;
GRANT UPDATE (front_captured, back_captured, verified_at, cancelled_at)
  ON fintrust.borrower_identity_sessions TO fintrust_runtime;

COMMIT;
