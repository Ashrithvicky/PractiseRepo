ALTER TABLE rooms ADD CONSTRAINT rooms_id_property_unique UNIQUE (id, property_id);
ALTER TABLE beds ADD CONSTRAINT beds_id_room_unique UNIQUE (id, room_id);

CREATE TABLE residents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  subject text CHECK (subject IS NULL OR length(trim(subject)) > 0),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  phone text NOT NULL CHECK (length(trim(phone)) BETWEEN 1 AND 30),
  email text CHECK (email IS NULL OR length(email) <= 254),
  id_type text CHECK (id_type IS NULL OR length(id_type) <= 100),
  id_detail text CHECK (id_detail IS NULL OR length(id_detail) <= 200),
  emergency_name text CHECK (emergency_name IS NULL OR length(emergency_name) <= 150),
  emergency_phone text CHECK (emergency_phone IS NULL OR length(emergency_phone) <= 30),
  share_contact boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (property_id, organization_id) REFERENCES properties(id, organization_id),
  UNIQUE (id, property_id, organization_id),
  UNIQUE (id, property_id, organization_id, subject)
);

CREATE INDEX idx_residents_property ON residents(property_id, id);
CREATE INDEX idx_residents_subject ON residents(subject) WHERE subject IS NOT NULL;

ALTER TABLE resident_stays ADD COLUMN resident_id uuid;
ALTER TABLE resident_stays ADD CONSTRAINT resident_stays_resident_subject_fk
  FOREIGN KEY (resident_id, property_id, organization_id, subject)
  REFERENCES residents(id, property_id, organization_id, subject);
CREATE UNIQUE INDEX idx_resident_stays_active_resident
  ON resident_stays(resident_id) WHERE status = 'active' AND resident_id IS NOT NULL;

CREATE TABLE resident_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resident_id uuid NOT NULL,
  room_id uuid NOT NULL,
  bed_id uuid NOT NULL,
  joined_on date NOT NULL,
  ended_on date,
  rent numeric(12, 2) NOT NULL CHECK (rent > 0),
  deposit numeric(12, 2) NOT NULL DEFAULT 0 CHECK (deposit >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_on IS NULL OR ended_on >= joined_on),
  FOREIGN KEY (resident_id, property_id, organization_id) REFERENCES residents(id, property_id, organization_id),
  FOREIGN KEY (room_id, property_id) REFERENCES rooms(id, property_id),
  FOREIGN KEY (bed_id, room_id) REFERENCES beds(id, room_id),
  UNIQUE (id, resident_id, property_id, organization_id)
);

CREATE UNIQUE INDEX idx_resident_assignments_active_bed
  ON resident_assignments(bed_id) WHERE ended_on IS NULL;
CREATE UNIQUE INDEX idx_resident_assignments_active_resident
  ON resident_assignments(resident_id) WHERE ended_on IS NULL;
CREATE INDEX idx_resident_assignments_property ON resident_assignments(property_id, resident_id);

CREATE FUNCTION check_assignment_bed_availability() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bed_status text;
BEGIN
  IF NEW.ended_on IS NULL THEN
    SELECT status INTO bed_status FROM beds WHERE id = NEW.bed_id FOR UPDATE;
    IF bed_status = 'maintenance' THEN
      RAISE EXCEPTION 'A bed under maintenance cannot be assigned' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER resident_assignment_bed_availability
  BEFORE INSERT OR UPDATE OF bed_id, ended_on ON resident_assignments
  FOR EACH ROW EXECUTE FUNCTION check_assignment_bed_availability();

CREATE FUNCTION check_bed_maintenance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'maintenance' AND EXISTS (
    SELECT 1 FROM resident_assignments WHERE bed_id = NEW.id AND ended_on IS NULL
  ) THEN
    RAISE EXCEPTION 'An assigned bed cannot be placed under maintenance' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER bed_maintenance_availability
  BEFORE UPDATE OF status ON beds
  FOR EACH ROW EXECUTE FUNCTION check_bed_maintenance();

CREATE TABLE rent_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resident_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL,
  method text NOT NULL CHECK (method IN ('UPI', 'Cash', 'Bank transfer', 'Cheque', 'Other')),
  reference text NOT NULL CHECK (length(trim(reference)) BETWEEN 1 AND 200),
  receipt_no text NOT NULL UNIQUE CHECK (length(trim(receipt_no)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (assignment_id, resident_id, property_id, organization_id)
    REFERENCES resident_assignments(id, resident_id, property_id, organization_id)
);

CREATE INDEX idx_rent_payments_property_period ON rent_payments(property_id, period);
CREATE INDEX idx_rent_payments_resident ON rent_payments(resident_id, paid_on DESC);

CREATE TABLE resident_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resident_id uuid NOT NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 4000),
  category text NOT NULL DEFAULT 'General' CHECK (length(trim(category)) BETWEEN 1 AND 100),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'resolved')),
  resolution_note text CHECK (resolution_note IS NULL OR length(resolution_note) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  FOREIGN KEY (resident_id, property_id, organization_id) REFERENCES residents(id, property_id, organization_id)
);

CREATE INDEX idx_resident_complaints_property ON resident_complaints(property_id, created_at DESC);
CREATE INDEX idx_resident_complaints_resident ON resident_complaints(resident_id, created_at DESC);

CREATE TABLE resident_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resident_id uuid NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('Bed Change', 'Room Change', 'Visitor', 'Move Out')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 4000),
  target_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'approved', 'rejected', 'completed')),
  admin_remark text CHECK (admin_remark IS NULL OR length(admin_remark) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  FOREIGN KEY (resident_id, property_id, organization_id) REFERENCES residents(id, property_id, organization_id)
);

CREATE INDEX idx_resident_requests_property ON resident_requests(property_id, created_at DESC);
CREATE INDEX idx_resident_requests_resident ON resident_requests(resident_id, created_at DESC);
