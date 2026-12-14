-- Sprint 49, CC-431, CC-432: each session gets an opaque id that the account's owner can name in
-- "Sign out this device", and a rough description of the device: the browser's name and whether it's a
-- phone, tablet or computer. The raw user-agent string and the IP address are never stored.
-- CC-441: the time zone a person picked for their account. Null means they haven't picked one yet.

ALTER TABLE sessions ADD COLUMN public_id text;
UPDATE sessions SET public_id = replace(gen_random_uuid()::text, '-', '') WHERE public_id IS NULL;
ALTER TABLE sessions ALTER COLUMN public_id SET DEFAULT replace(gen_random_uuid()::text, '-', '');
ALTER TABLE sessions ALTER COLUMN public_id SET NOT NULL;
CREATE UNIQUE INDEX sessions_public_id_idx ON sessions(public_id);
ALTER TABLE sessions ADD COLUMN browser text NOT NULL DEFAULT 'Browser';
ALTER TABLE sessions ADD COLUMN device text NOT NULL DEFAULT 'computer' CHECK (device IN ('phone', 'tablet', 'computer'));

ALTER TABLE users ADD COLUMN time_zone text;
