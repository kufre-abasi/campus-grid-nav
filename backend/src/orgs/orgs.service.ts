import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { OrgRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'org'
  );
}

@Injectable()
export class OrgsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Create org + OWNER membership. Called from register and manual create. */
  async createOrg(userId: string, name: string) {
    let slug = slugify(name);
    // Ensure unique slug
    for (let i = 0; i < 5; i++) {
      const exists = await this.prisma.organization.findUnique({ where: { slug } });
      if (!exists) break;
      slug = `${slugify(name)}-${randomBytes(2).toString('hex')}`;
    }
    const org = await this.prisma.organization.create({
      data: {
        name,
        slug,
        memberships: { create: { userId, role: OrgRole.OWNER } },
      },
    });
    return org;
  }

  listForUser(userId: string) {
    return this.prisma.membership.findMany({
      where: { userId },
      include: { org: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async ensureMember(orgId: string, userId: string, minRole: OrgRole = OrgRole.VIEWER) {
    const m = await this.prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId } },
    });
    if (!m) throw new ForbiddenException('Not a member of this organization');
    const rank = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 } as const;
    if (rank[m.role] < rank[minRole]) throw new ForbiddenException('Insufficient org role');
    return m;
  }

  members(orgId: string) {
    return this.prisma.membership.findMany({
      where: { orgId },
      include: { user: { select: { id: true, email: true, displayName: true, avatarUrl: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async invite(orgId: string, invitedById: string, email: string, role: OrgRole) {
    const token = randomBytes(24).toString('base64url');
    // If a user with the email already exists, add them directly.
    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      await this.prisma.membership.upsert({
        where: { orgId_userId: { orgId, userId: existingUser.id } },
        update: { role },
        create: { orgId, userId: existingUser.id, role },
      });
      return { added: true, email };
    }
    const invite = await this.prisma.orgInvite.create({
      data: {
        orgId,
        email,
        role,
        token,
        invitedById,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    return { added: false, invite: { id: invite.id, email, role, token } };
  }

  async acceptInvite(userId: string, token: string) {
    const invite = await this.prisma.orgInvite.findUnique({ where: { token } });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired invite');
    }
    await this.prisma.$transaction([
      this.prisma.membership.upsert({
        where: { orgId_userId: { orgId: invite.orgId, userId } },
        update: { role: invite.role },
        create: { orgId: invite.orgId, userId, role: invite.role },
      }),
      this.prisma.orgInvite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } }),
    ]);
    return { orgId: invite.orgId };
  }

  async setRole(orgId: string, targetUserId: string, role: OrgRole) {
    const m = await this.prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId: targetUserId } },
    });
    if (!m) throw new NotFoundException('Member not found');
    // Prevent demoting the last OWNER
    if (m.role === OrgRole.OWNER && role !== OrgRole.OWNER) {
      const owners = await this.prisma.membership.count({ where: { orgId, role: OrgRole.OWNER } });
      if (owners <= 1) throw new BadRequestException('Cannot remove the last owner');
    }
    return this.prisma.membership.update({
      where: { orgId_userId: { orgId, userId: targetUserId } },
      data: { role },
    });
  }

  async removeMember(orgId: string, targetUserId: string) {
    const m = await this.prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId: targetUserId } },
    });
    if (!m) throw new NotFoundException('Member not found');
    if (m.role === OrgRole.OWNER) {
      const owners = await this.prisma.membership.count({ where: { orgId, role: OrgRole.OWNER } });
      if (owners <= 1) throw new BadRequestException('Cannot remove the last owner');
    }
    return this.prisma.membership.delete({
      where: { orgId_userId: { orgId, userId: targetUserId } },
    });
  }

  stats(orgId: string) {
    return this.prisma
      .$transaction([
        this.prisma.campus.count({ where: { orgId } }),
        this.prisma.building.count({ where: { orgId } }),
        this.prisma.feature.count({ where: { orgId } }),
        this.prisma.grid.count({ where: { orgId } }),
        this.prisma.membership.count({ where: { orgId } }),
        this.prisma.importJob.count({ where: { orgId } }),
      ])
      .then(([campuses, buildings, features, grids, members, imports]) => ({
        campuses,
        buildings,
        features,
        grids,
        members,
        imports,
      }));
  }
}
