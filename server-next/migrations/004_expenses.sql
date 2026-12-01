CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  category text NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 100),
  amount numeric(10, 2) NOT NULL CHECK (amount > 0),
  date date NOT NULL,
  note text NOT NULL CHECK (length(trim(note)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_expenses_property_date ON expenses(property_id, date DESC, id);
