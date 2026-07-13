import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { OrgRole, Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  orgId?: string;
  orgRole?: OrgRole;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest();
  return req.user as AuthUser;
});

/** Resolves the effective org ID from either the JWT or the X-Org-Id header. */
export const CurrentOrgId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest();
  return (req.orgId ?? req.user?.orgId) as string;
});
