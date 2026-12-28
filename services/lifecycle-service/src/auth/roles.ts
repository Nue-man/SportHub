import { SetMetadata } from '@nestjs/common';

// Application roles: ADMIN, RECEPTIONIST, MEMBER (never OFFICER).
// Machine-to-machine role for /internal/* endpoints: INTERNAL_SERVICE.
export enum AppRole {
  ADMIN = 'ADMIN',
  RECEPTIONIST = 'RECEPTIONIST',
  MEMBER = 'MEMBER',
  INTERNAL_SERVICE = 'INTERNAL_SERVICE',
}

export const ROLES_KEY = 'roles';
export const PUBLIC_KEY = 'isPublic';

export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export interface AuthenticatedUser {
  sub: string;
  email?: string;
  preferredUsername?: string;
  roles: string[];
}

export interface AuthenticatedRequest {
  user: AuthenticatedUser;
  headers: Record<string, string | string[] | undefined>;
}
