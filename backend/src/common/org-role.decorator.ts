import { SetMetadata } from '@nestjs/common';
import { OrgRole } from '@prisma/client';

export const ORG_ROLE_KEY = 'orgRole';
/** Minimum org-membership role required. */
export const RequireOrgRole = (role: OrgRole) => SetMetadata(ORG_ROLE_KEY, role);
