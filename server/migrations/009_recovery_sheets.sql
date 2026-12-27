-- Sprint 69, CC-695 to CC-702: a printed recovery sheet for an account nobody can sign in to.
--
-- recovery_sheets: at most one per account. Only a keyed hash of the sheet's key is kept, with the wait its owner
-- chose (7 or 3 days) for when the sheet is all they have.
-- sheet_recoveries: one row per sheet-only recovery. The wait is copied from the sheet when it starts, so nothing a
-- request says can change it. After a finished recovery the old sign-in is kept for 30 days, only so its owner can
-- undo a recovery they didn't ask for, and then deleted.
-- recovery_undo_passkeys: the passkeys the account had before, for the same 30 days.
-- recovery_tickets: ten minutes and one use between proving it's you and choosing a new password.

CREATE TABLE recovery_sheets (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key_hash    text NOT NULL UNIQUE,
  wait_days   integer NOT NULL CHECK (wait_days IN (3, 7)),
  created_at  timestamptz NOT NULL
);

CREATE TABLE sheet_recoveries (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wait_days            integer NOT NULL CHECK (wait_days IN (3, 7)),
  started_at           timestamptz NOT NULL,
  ready_at             timestamptz NOT NULL,
  stopped_at           timestamptz,
  notice_seen_at       timestamptz,
  finished_at          timestamptz,
  undo_until           timestamptz,
  undone_at            timestamptz,
  old_password_hash    text,
  old_mfa_secret_enc   text,
  old_mfa_enabled_at   timestamptz,
  old_totp_counter     bigint
);
-- One recovery at a time per account, even when two requests arrive together.
CREATE UNIQUE INDEX sheet_recoveries_open_idx ON sheet_recoveries(user_id) WHERE stopped_at IS NULL AND finished_at IS NULL;
CREATE INDEX sheet_recoveries_user_idx ON sheet_recoveries(user_id);

CREATE TABLE recovery_undo_passkeys (
  recovery_id    uuid NOT NULL REFERENCES sheet_recoveries(id) ON DELETE CASCADE,
  credential_id  text NOT NULL,
  public_key     text NOT NULL,
  alg            integer NOT NULL,
  sign_count     bigint NOT NULL DEFAULT 0,
  label          text NOT NULL,
  created_at     timestamptz NOT NULL,
  last_used_at   timestamptz,
  PRIMARY KEY (recovery_id, credential_id)
);
CREATE INDEX recovery_undo_passkeys_credential_idx ON recovery_undo_passkeys(credential_id);

CREATE TABLE recovery_tickets (
  token_hash   text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose      text NOT NULL CHECK (purpose IN ('sheet_code', 'sheet_wait', 'undo')),
  recovery_id  uuid REFERENCES sheet_recoveries(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL
);
CREATE INDEX recovery_tickets_user_idx ON recovery_tickets(user_id);

-- Turning on two-step sign-in checks a code, so the recovery sheet offered right after it doesn't ask for another one.
ALTER TABLE sessions ADD COLUMN proven_at timestamptz;

-- A passkey can also prove it's still its owner, signed in already (CC-695, CC-701, CC-702).
ALTER TABLE passkey_challenges DROP CONSTRAINT passkey_challenges_purpose_check;
ALTER TABLE passkey_challenges ADD CONSTRAINT passkey_challenges_purpose_check CHECK (purpose IN ('register', 'signin', 'proof'));
