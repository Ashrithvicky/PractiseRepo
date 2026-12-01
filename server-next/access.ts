export type Membership =
  | { subject: string; organizationId: string; role: 'organization_owner' }
  | { subject: string; organizationId: string; role: 'property_admin' | 'resident'; propertyId: string };

export interface PropertyResource {
  organizationId: string;
  propertyId: string;
  residentSubject?: string;
}

export type PropertyAction = 'manage' | 'read_resident';

// Memberships must come from the trusted authorization store, never from client claims.
export function canAccessProperty(
  subject: string,
  resource: PropertyResource,
  action: PropertyAction,
  memberships: readonly Membership[],
): boolean {
  if (!subject || !resource.organizationId || !resource.propertyId ||
      (action !== 'manage' && action !== 'read_resident')) return false;
  return memberships.some((membership) => {
    if (membership.subject !== subject || membership.organizationId !== resource.organizationId) return false;
    if (membership.role === 'organization_owner') return true;
    if (membership.propertyId !== resource.propertyId) return false;
    if (membership.role === 'property_admin') return true;
    return membership.role === 'resident' && action === 'read_resident' && resource.residentSubject === subject;
  });
}
