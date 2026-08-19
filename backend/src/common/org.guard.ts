import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrgRole } from '@prisma/client';
import { ORG_ROLE_KEY } from './org-role.decorator';

const RANK: Record<OrgRole, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

@Injectable()
export class OrgGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<OrgRole>(ORG_ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest();
    const user = req.user as { orgId?: string; orgRole?: OrgRole; role?: string } | undefined;
    if (!user) throw new UnauthorizedException();
    // Header override for org switching (client may pass X-Org-Id).
    const headerOrg = req.headers['x-org-id'];
    if (typeof headerOrg === 'string' && headerOrg) req.orgId = headerOrg;
    else req.orgId = user.orgId;
    req.orgRole = user.orgRole;
    if (!required) return true;
    if (user.role === 'SUPERADMIN') return true;
    if (!user.orgRole) throw new ForbiddenException('No organization membership');
    if (RANK[user.orgRole] < RANK[required]) {
      throw new ForbiddenException(`Requires ${required} role`);
    }
    return true;
  }
}
