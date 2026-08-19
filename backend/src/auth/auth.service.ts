import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OrgRole, Role, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { OrgsService } from '../orgs/orgs.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends TokenPair {
  user: User;
  orgId: string | null;
  orgRole: OrgRole | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly orgs: OrgsService,
  ) {}

  async register(email: string, password: string, displayName?: string): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await this.prisma.user.create({
      data: { email, passwordHash, displayName, role: Role.USER },
    });
    // Auto-provision a personal organization owned by the new user.
    await this.orgs.createOrg(user.id, displayName ? `${displayName}'s workspace` : 'My workspace');
    return this.finalize(user);
  }

  async login(email: string, password: string, orgId?: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    return this.finalize(user, orgId);
  }

  async loginWithGoogle(profile: {
    googleId: string;
    email: string;
    displayName?: string;
    avatarUrl?: string;
  }): Promise<AuthResult> {
    const user = await this.prisma.user.upsert({
      where: { email: profile.email },
      update: {
        googleId: profile.googleId,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      },
      create: {
        email: profile.email,
        googleId: profile.googleId,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        role: Role.USER,
      },
    });
    // Ensure the user has at least one org
    const has = await this.prisma.membership.count({ where: { userId: user.id } });
    if (has === 0)
      await this.orgs.createOrg(
        user.id,
        profile.displayName ? `${profile.displayName}'s workspace` : 'My workspace',
      );
    return this.finalize(user);
  }

  async switchOrg(userId: string, orgId: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return this.finalize(user, orgId);
  }

  async refresh(refreshToken: string, orgId?: string): Promise<AuthResult> {
    const tokenHash = this.hash(refreshToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!record || record.revokedAt || record.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    await this.prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    });
    return this.finalize(record.user, orgId);
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.hash(refreshToken);
    await this.prisma.refreshToken
      .update({ where: { tokenHash }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
  }

  private async finalize(user: User, requestedOrgId?: string): Promise<AuthResult> {
    const memberships = await this.prisma.membership.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
    });
    let active = requestedOrgId
      ? memberships.find((m) => m.orgId === requestedOrgId)
      : memberships[0];
    if (requestedOrgId && !active)
      throw new UnauthorizedException('Not a member of that organization');
    if (!active) active = memberships[0];
    const orgId = active?.orgId ?? null;
    const orgRole = active?.role ?? null;
    const tokens = await this.issueTokens(user, orgId, orgRole);
    return { user, orgId, orgRole, ...tokens };
  }

  private async issueTokens(
    user: User,
    orgId: string | null,
    orgRole: OrgRole | null,
  ): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role, orgId, orgRole },
      { expiresIn: process.env.JWT_ACCESS_TTL ?? '15m' },
    );
    const refreshToken = randomBytes(48).toString('base64url');
    const ttlDays = parseInt(process.env.JWT_REFRESH_TTL?.replace('d', '') ?? '30', 10);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hash(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
      },
    });
    return { accessToken, refreshToken };
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
