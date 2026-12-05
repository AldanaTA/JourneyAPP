
-- The head admin: created by the API on first start from ADMIN_PASSWORD (HeadAdminInitializer). Only the head admin can make other users admins
-- or take admin rights away, and nobody can block it or remove its admin rights. Every admin manages official
-- content (Core, Calthora, ...) and users.

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_head_admin BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_head_admin_is_admin') THEN
        -- The head admin is always an admin.
        ALTER TABLE users ADD CONSTRAINT chk_users_head_admin_is_admin CHECK (NOT is_head_admin OR is_admin);
    END IF;
END $$;

-- At most one head admin.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_one_head_admin
ON users (is_head_admin)
WHERE is_head_admin;

-- Databases from before the head admin existed: their "admin" sign-in (seeded by older versions of V2__users.sql)
-- becomes the head admin, unless there already is one. Does nothing on a new database.
UPDATE users SET is_head_admin = TRUE, is_admin = TRUE
WHERE id = (SELECT user_id FROM auth_identities WHERE provider = 'password' AND provider_subject = 'admin')
  AND NOT EXISTS (SELECT 1 FROM users WHERE is_head_admin);

