BEGIN;
SET LOCAL ROLE fintrust_migrator;
-- Lists and identity checks are tenant/user scoped. Published joins use the
-- original one_published_version partial unique index.
CREATE INDEX IF NOT EXISTS members_user_status_v02 ON fintrust.members(user_id,status);
CREATE INDEX IF NOT EXISTS invitations_org_expiry_v02 ON fintrust.invitations(organization_id,expires_at DESC,id);
CREATE INDEX IF NOT EXISTS package_versions_org_list_v02 ON fintrust.package_versions(organization_id,package_id,version_no DESC);
COMMIT;
