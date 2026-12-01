CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  room_number text NOT NULL CHECK (length(trim(room_number)) BETWEEN 1 AND 50),
  floor integer NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 12),
  rent_per_bed numeric(10, 2) NOT NULL CHECK (rent_per_bed >= 0),
  room_type text NOT NULL CHECK (length(trim(room_type)) BETWEEN 1 AND 50),
  has_bathroom boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, room_number)
);

CREATE TABLE beds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  bed_number text NOT NULL CHECK (length(trim(bed_number)) BETWEEN 1 AND 20),
  status text NOT NULL DEFAULT 'vacant' CHECK (status IN ('vacant', 'occupied', 'maintenance')),
  UNIQUE (room_id, bed_number)
);
