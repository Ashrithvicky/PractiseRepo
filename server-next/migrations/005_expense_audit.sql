CREATE TABLE expense_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL,
  property_id uuid NOT NULL REFERENCES properties(id),
  subject text NOT NULL CHECK (length(trim(subject)) > 0),
  action text NOT NULL CHECK (action IN ('created', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_expense_audit_property ON expense_audit(property_id, created_at DESC);
