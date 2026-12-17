-- Sprint 53, CC-482: one row per Pacific-time day with how many status checks passed and failed.
-- Only counts: no addresses, no error text, nothing about who looked.
CREATE TABLE health_days (
  day         date PRIMARY KEY,
  ok          integer NOT NULL DEFAULT 0 CHECK (ok >= 0),
  failed      integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  updated_at  timestamptz NOT NULL
);
