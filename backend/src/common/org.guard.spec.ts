import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrgRole } from '@prisma/client';
import { OrgGuard } from './org.guard';
import { ORG_ROLE_KEY } from './org-role.decorator';

function ctx(user: any, headers: any = {}): ExecutionContext {
  const req = { user, headers };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as any;
}

describe('OrgGuard', () => {
  const guard = new OrgGuard(new Reflector());

  it('allows when no required role', () => {
    jest.spyOn(Reflector.prototype, 'getAllAndOverride').mockReturnValueOnce(undefined);
    expect(guard.canActivate(ctx({ orgId: 'o1', orgRole: 'VIEWER' }))).toBe(true);
  });

  it('rejects insufficient role', () => {
    jest.spyOn(Reflector.prototype, 'getAllAndOverride').mockReturnValueOnce(OrgRole.ADMIN);
    expect(() => guard.canActivate(ctx({ orgId: 'o1', orgRole: 'EDITOR' }))).toThrow(
      ForbiddenException,
    );
  });

  it('honors SUPERADMIN bypass', () => {
    jest.spyOn(Reflector.prototype, 'getAllAndOverride').mockReturnValueOnce(OrgRole.OWNER);
    expect(guard.canActivate(ctx({ orgId: 'o1', role: 'SUPERADMIN' }))).toBe(true);
  });

  it('accepts equal role', () => {
    jest.spyOn(Reflector.prototype, 'getAllAndOverride').mockReturnValueOnce(OrgRole.EDITOR);
    expect(guard.canActivate(ctx({ orgId: 'o1', orgRole: 'EDITOR' }))).toBe(true);
  });
});
