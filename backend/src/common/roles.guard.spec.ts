import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from './roles.guard';

function ctx(user?: { role?: Role }): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  it('allows when no roles required', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    expect(new RolesGuard(reflector).canActivate(ctx({ role: Role.USER }))).toBe(true);
  });

  it('rejects when role insufficient', () => {
    const reflector = { getAllAndOverride: () => [Role.ADMIN] } as unknown as Reflector;
    expect(() => new RolesGuard(reflector).canActivate(ctx({ role: Role.USER }))).toThrow(
      ForbiddenException,
    );
  });

  it('accepts when role satisfies minimum (editor passes for editor-required)', () => {
    const reflector = { getAllAndOverride: () => [Role.EDITOR] } as unknown as Reflector;
    expect(new RolesGuard(reflector).canActivate(ctx({ role: Role.ADMIN }))).toBe(true);
  });
});
