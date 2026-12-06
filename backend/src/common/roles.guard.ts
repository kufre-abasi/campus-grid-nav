import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest();
    const user = req.user as { role?: Role } | undefined;
    if (!user || !user.role) throw new ForbiddenException('No role on request');

    const order: Record<Role, number> = { USER: 0, EDITOR: 1, ADMIN: 2, SUPERADMIN: 3 };
    const userRank = order[user.role];
    const minRank = Math.min(...required.map((r) => order[r]));
    if (userRank < minRank) throw new ForbiddenException('Insufficient role');
    return true;
  }
}
