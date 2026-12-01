import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessProperty } from '../server-next/access.ts';

const property = { organizationId: 'abc', propertyId: 'hyd' };
const memberships = [
  { subject: 'owner', organizationId: 'abc', role: 'organization_owner' },
  { subject: 'admin', organizationId: 'abc', role: 'property_admin', propertyId: 'hyd' },
  { subject: 'resident', organizationId: 'abc', role: 'resident', propertyId: 'hyd' },
  { subject: 'other-owner', organizationId: 'other', role: 'organization_owner' },
];

test('organization owners and assigned admins can manage only their properties', () => {
  assert.equal(canAccessProperty('owner', property, 'manage', memberships), true);
  assert.equal(canAccessProperty('admin', property, 'manage', memberships), true);
  assert.equal(canAccessProperty('admin', { ...property, propertyId: 'blr' }, 'manage', memberships), false);
  assert.equal(canAccessProperty('other-owner', property, 'manage', memberships), false);
  assert.equal(canAccessProperty('owner', { ...property, organizationId: 'other' }, 'manage', memberships), false);
});

test('residents can read only their own record in their assigned property', () => {
  assert.equal(canAccessProperty('resident', { ...property, residentSubject: 'resident' }, 'read_resident', memberships), true);
  assert.equal(canAccessProperty('resident', { ...property, residentSubject: 'someone-else' }, 'read_resident', memberships), false);
  assert.equal(canAccessProperty('resident', property, 'read_resident', memberships), false);
  assert.equal(canAccessProperty('resident', property, 'manage', memberships), false);
  assert.equal(canAccessProperty('resident', { ...property, propertyId: 'blr', residentSubject: 'resident' }, 'read_resident', memberships), false);
  assert.equal(canAccessProperty('unknown', property, 'manage', memberships), false);
});

test('unassigned or malformed access fails closed', () => {
  assert.equal(canAccessProperty('', property, 'manage', memberships), false);
  assert.equal(canAccessProperty('owner', { organizationId: '', propertyId: 'hyd' }, 'manage', memberships), false);
  assert.equal(canAccessProperty('admin', { ...property, propertyId: '' }, 'manage', memberships), false);
  assert.equal(canAccessProperty('owner', property, 'unknown', memberships), false);
  assert.equal(canAccessProperty('owner', property, 'manage', []), false);
});
