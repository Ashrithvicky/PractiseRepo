export const managedPropertyPredicate = `(
  EXISTS (SELECT 1 FROM organization_owners o WHERE o.organization_id = p.organization_id AND o.subject = $1)
  OR EXISTS (SELECT 1 FROM property_admins a WHERE a.property_id = p.id AND a.organization_id = p.organization_id AND a.subject = $1)
)`;

export const accessiblePropertyPredicate = `(
  ${managedPropertyPredicate}
  OR EXISTS (SELECT 1 FROM resident_stays s WHERE s.property_id = p.id AND s.organization_id = p.organization_id AND s.subject = $1 AND s.status = 'active')
)`;
