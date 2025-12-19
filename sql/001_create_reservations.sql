-- Enables GiST indexing for equality on text/uuid/etc (needed for the exclusion constraint)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Enables gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id text NOT NULL,
  user_id text NOT NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_time_order CHECK (start_time < end_time)
);

-- Prevent overlapping reservations for the same resource.
-- Treat intervals as [start, end) so end==next start is allowed.
ALTER TABLE reservations
  ADD CONSTRAINT reservations_no_overlap
  EXCLUDE USING gist (
    resource_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  );

-- Helpful for listing/filtering
CREATE INDEX IF NOT EXISTS idx_reservations_resource_start
  ON reservations (resource_id, start_time);
