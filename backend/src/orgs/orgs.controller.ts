import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OrgRole } from '@prisma/client';
import { IsEmail, IsEnum, IsString, MinLength } from 'class-validator';
import { OrgsService } from './orgs.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentOrgId, CurrentUser } from '../common/current-user.decorator';
import { RequireOrgRole } from '../common/org-role.decorator';
import { OrgGuard } from '../common/org.guard';

class CreateOrgDto {
  @IsString() @MinLength(2) name!: string;
}
class InviteDto {
  @IsEmail() email!: string;
  @IsEnum(OrgRole) role!: OrgRole;
}
class SetRoleDto {
  @IsEnum(OrgRole) role!: OrgRole;
}
class AcceptDto {
  @IsString() token!: string;
}

@Controller('orgs')
@UseGuards(OrgGuard)
export class OrgsController {
  constructor(
    private readonly orgs: OrgsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.orgs.listForUser(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrgDto) {
    return this.orgs.createOrg(user.id, dto.name);
  }

  @Post('accept')
  accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptDto) {
    return this.orgs.acceptInvite(user.id, dto.token);
  }

  @Get('current/stats')
  @RequireOrgRole(OrgRole.VIEWER)
  stats(@CurrentOrgId() orgId: string) {
    return this.orgs.stats(orgId);
  }

  @Get('current/members')
  @RequireOrgRole(OrgRole.VIEWER)
  members(@CurrentOrgId() orgId: string) {
    return this.orgs.members(orgId);
  }

  @Post('current/invites')
  @RequireOrgRole(OrgRole.ADMIN)
  invite(@CurrentOrgId() orgId: string, @CurrentUser() user: AuthUser, @Body() dto: InviteDto) {
    return this.orgs.invite(orgId, user.id, dto.email, dto.role);
  }

  @Patch('current/members/:userId')
  @RequireOrgRole(OrgRole.ADMIN)
  setRole(@CurrentOrgId() orgId: string, @Param('userId') userId: string, @Body() dto: SetRoleDto) {
    return this.orgs.setRole(orgId, userId, dto.role);
  }

  @Delete('current/members/:userId')
  @RequireOrgRole(OrgRole.ADMIN)
  remove(@CurrentOrgId() orgId: string, @Param('userId') userId: string) {
    return this.orgs.removeMember(orgId, userId);
  }

  @Get('current/audit')
  @RequireOrgRole(OrgRole.ADMIN)
  async audit(
    @CurrentOrgId() orgId: string,
    @Query('entity') entity?: string,
    @Query('entityId') entityId?: string,
    @Query('take') take?: string,
  ) {
    const rows = await this.prisma.auditLog.findMany({
      where: { orgId, ...(entity ? { entity } : {}), ...(entityId ? { entityId } : {}) },
      orderBy: { ts: 'desc' },
      take: Math.min(Number(take) || 100, 500),
    });
    // Attach actor display info
    const userIds = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean))) as string[];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, email: true, displayName: true },
        })
      : [];
    const map = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({ ...r, actor: r.userId ? (map.get(r.userId) ?? null) : null }));
  }
}
