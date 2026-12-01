import type { AuthUser } from './http.ts';

export interface AuthIdentity extends AuthUser {
  propertyIds: number[];
}

export interface TenantProfile {
  name: string;
  phone: string;
  emergencyPhone?: string | null;
}

export interface AuthMe {
  tenantDetails: Record<string, unknown> | null;
  properties: Record<string, unknown>[];
}

export type AuthPersistenceErrorCode = 'invalid-credentials' | 'forbidden' | 'conflict' | 'incorrect-password';

export class AuthPersistenceError extends Error {
  readonly code: AuthPersistenceErrorCode;
  constructor(code: AuthPersistenceErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface AuthPersistence {
  signIn(email: string, password: string, ip?: string): Promise<{ tokenId: string; user: AuthIdentity }>;
  authenticate(tokenId: string, userId: number, now: number): Promise<AuthUser | null>;
  signOut(sessionId: string, userId: number): Promise<void>;
  updateProfile(user: AuthUser, sessionId: string, profile: TenantProfile, ip?: string): Promise<void>;
  changePassword(user: AuthUser, sessionId: string, currentPassword: string, newPassword: string, ip?: string): Promise<void>;
  getMe(user: AuthUser): Promise<AuthMe>;
}
