BEGIN;

-- Account email changes, block reasons, and feedback / bug reports.

-- ----------------------------
-- Changing the account email
-- ----------------------------

-- One row per "change my email" request. The user enters their password; a confirmation link (raw token) goes to
-- the new address, and the email only changes when it is opened, so a typo cannot lock the user out of password
-- resets. Only the SHA-256 hash of the token is stored. A link works once and only until expires_at; a newer
-- request makes older ones unusable.
CREATE TABLE IF NOT EXISTS email_change_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    new_email TEXT NOT NULL,

    -- Hex SHA-256 of the raw token.
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    requested_ip INET,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    CONSTRAINT uq_email_change_tokens_token_hash UNIQUE (token_hash),
    CONSTRAINT chk_email_change_tokens_expiry CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_email_change_tokens_user_id
ON email_change_tokens (user_id, created_at DESC);

-- ----------------------------
-- Block reasons
-- ----------------------------

-- Why an admin blocked the account (emailed to the user, shown to admins and on a refused sign-in). Cleared on
-- unblock, like disabled_at.
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_reason TEXT;

-- ----------------------------
-- Feedback and bug reports
-- ----------------------------

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_kind') THEN
        CREATE TYPE feedback_kind AS ENUM ('bug', 'idea', 'other');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_status') THEN
        CREATE TYPE feedback_status AS ENUM ('new', 'read', 'resolved');
    END IF;
END $$;

-- What users send from "Report a bug / give feedback". Admins read them in the Admin page; each new one is also
-- emailed to the admins.
CREATE TABLE IF NOT EXISTS feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Kept when the account is deleted (the report may still matter), just without the author.
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,

    kind feedback_kind NOT NULL,
    message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 5000),
    -- Where the user was (app path, no query string), their browser, and an error reference if they had one.
    page TEXT CHECK (char_length(page) <= 500),
    user_agent TEXT CHECK (char_length(user_agent) <= 500),
    error_reference TEXT CHECK (char_length(error_reference) <= 100),

    status feedback_status NOT NULL DEFAULT 'new',
    -- A private note for other admins ("fixed in the next release").
    admin_note TEXT CHECK (char_length(admin_note) <= 2000),
    handled_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_status_created
ON feedback (status, created_at DESC);

COMMIT;
