CREATE TABLE notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  message text NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 4000),
  priority text NOT NULL CHECK (priority IN ('normal', 'high', 'urgent')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notices_property_created ON notices(property_id, created_at DESC, id);
