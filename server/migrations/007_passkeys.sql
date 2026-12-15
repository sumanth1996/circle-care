-- Sprint 51, CC-382: sign in with a passkey. Only the passkey's public key is kept; its private key never leaves the
-- person's device. `public_id` is the random id the owner uses to remove one. `label` is a rough description of the
-- device it was added on ("Safari on a phone"). Challenges are kept only as a hash, for five minutes, and used once.

CREATE TABLE passkey_credentials (
  public_id      text PRIMARY KEY DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 24),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id  text NOT NULL UNIQUE,
  public_key     text NOT NULL,
  alg            integer NOT NULL CHECK (alg IN (-7, -257)),
  sign_count     bigint NOT NULL DEFAULT 0,
  label          text NOT NULL,
  created_at     timestamptz NOT NULL,
  last_used_at   timestamptz
);
CREATE INDEX passkey_credentials_user_idx ON passkey_credentials(user_id);

CREATE TABLE passkey_challenges (
  challenge_hash  text PRIMARY KEY,
  user_id         uuid REFERENCES users(id) ON DELETE CASCADE,
  purpose         text NOT NULL CHECK (purpose IN ('register', 'signin')),
  created_at      timestamptz NOT NULL,
  expires_at      timestamptz NOT NULL
);
CREATE INDEX passkey_challenges_expires_idx ON passkey_challenges(expires_at);
