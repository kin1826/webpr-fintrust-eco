BEGIN;
SET LOCAL ROLE fintrust_migrator;

CREATE TABLE fintrust.wizard_drafts (
  user_id uuid NOT NULL REFERENCES fintrust.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('LENDER_PACKAGE','BORROWER_APPLICATION')),
  draft_key text NOT NULL CHECK (length(draft_key) BETWEEN 1 AND 80),
  revision bigint NOT NULL CHECK (revision > 0),
  payload jsonb CHECK (payload IS NULL OR jsonb_typeof(payload) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id,scope,draft_key)
);

GRANT SELECT, INSERT, UPDATE ON fintrust.wizard_drafts TO fintrust_runtime;
COMMIT;
