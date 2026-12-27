-- Sprint 70, CC-704 and CC-705: account email once a provider is connected.
--
-- users.email_confirmed_at: when the owner opened a link sent to that address, signed in to this account. Until then the
-- address gets nothing but that link, so a typo can't hand an account to whoever owns the mistyped address.
-- email_links: the links that confirm an address, and the ones that go with a recovery sheet. Hashes only, single use.
-- password_waits: a new password chosen with an emailed link on an account with no second step. The mailbox is the only
-- proof there, so the password starts working after a wait that any sign-in stops.

ALTER TABLE users ADD COLUMN email_confirmed_at timestamptz;
ALTER TABLE users ADD COLUMN email_asked_at timestamptz;

CREATE TABLE email_links (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     text NOT NULL CHECK (purpose IN ('confirm', 'sheet')),
  email       text NOT NULL,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX email_links_user_idx ON email_links(user_id);

CREATE TABLE password_waits (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  password_hash   text,
  started_at      timestamptz NOT NULL,
  ready_at        timestamptz NOT NULL,
  stopped_at      timestamptz,
  notice_seen_at  timestamptz,
  finished_at     timestamptz
);
-- One at a time per account, even when two requests arrive together.
CREATE UNIQUE INDEX password_waits_open_idx ON password_waits(user_id) WHERE stopped_at IS NULL AND finished_at IS NULL;
CREATE INDEX password_waits_user_idx ON password_waits(user_id);
