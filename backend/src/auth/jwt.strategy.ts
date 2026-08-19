import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { OrgRole, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  orgId?: string | null;
  orgRole?: OrgRole | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET ?? 'dev-access',
      passReqToCallback: true,
    });
  }

  async validate(req: any, payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new UnauthorizedException();
    // Allow header-based org switching without re-issuing token.
    let orgId = payload.orgId ?? undefined;
    let orgRole = payload.orgRole ?? undefined;
    const headerOrg = req?.headers?.['x-org-id'];
    if (typeof headerOrg === 'string' && headerOrg && headerOrg !== orgId) {
      const m = await this.prisma.membership.findUnique({
        where: { orgId_userId: { orgId: headerOrg, userId: user.id } },
      });
      if (m) {
        orgId = m.orgId;
        orgRole = m.role;
      }
    }
    return { id: user.id, email: user.email, role: user.role, orgId, orgRole };
  }
}
