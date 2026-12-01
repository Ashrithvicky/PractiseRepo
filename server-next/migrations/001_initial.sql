CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  city text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE TABLE organization_owners (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  subject text NOT NULL CHECK (length(trim(subject)) > 0),
  PRIMARY KEY (organization_id, subject)
);

CREATE TABLE property_admins (
  property_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  subject text NOT NULL CHECK (length(trim(subject)) > 0),
  PRIMARY KEY (property_id, subject),
  FOREIGN KEY (property_id, organization_id) REFERENCES properties(id, organization_id)
);

CREATE TABLE resident_stays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  subject text NOT NULL CHECK (length(trim(subject)) > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (property_id, organization_id) REFERENCES properties(id, organization_id)
);

CREATE INDEX idx_organization_owners_subject ON organization_owners(subject, organization_id);
CREATE INDEX idx_property_admins_subject ON property_admins(subject, property_id);
CREATE INDEX idx_resident_stays_subject ON resident_stays(subject, property_id) WHERE status = 'active';
