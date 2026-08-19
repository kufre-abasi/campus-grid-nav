import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OrgRole } from '@prisma/client';
import { IsInt, IsLatitude, IsLongitude, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { OrgGuard } from '../common/org.guard';
import { RequireOrgRole } from '../common/org-role.decorator';
import { CurrentOrgId } from '../common/current-user.decorator';
import { AuditService } from '../common/audit.service';

class GridDto {
  @IsString() campusId!: string;
  @IsInt() row!: number;
  @IsInt() col!: number;
  @IsLatitude() centerLat!: number;
  @IsLongitude() centerLng!: number;
  @IsOptional() @IsString() label?: string;
  @IsOptional() @IsString() notes?: string;
}

@Controller('grids')
@UseGuards(OrgGuard)
export class GridsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequireOrgRole(OrgRole.VIEWER)
  list(@CurrentOrgId() orgId: string, @Query('campusId') campusId?: string) {
    return this.prisma.grid.findMany({
      where: { orgId, ...(campusId ? { campusId } : {}) },
      orderBy: [{ row: 'asc' }, { col: 'asc' }],
    });
  }

  @Post()
  @RequireOrgRole(OrgRole.EDITOR)
  async create(@CurrentOrgId() orgId: string, @Body() dto: GridDto) {
    const geocode = dto.label ?? `R${dto.row}C${dto.col}`;
    const grid = await this.prisma.grid.create({
      data: { ...dto, orgId, geocode },
    });
    await this.audit.log({
      orgId,
      action: 'grid.create',
      entity: 'Grid',
      entityId: grid.id,
      diff: grid,
    });
    return grid;
  }

  @Patch(':id')
  @RequireOrgRole(OrgRole.EDITOR)
  async update(
    @CurrentOrgId() orgId: string,
    @Param('id') id: string,
    @Body() dto: Partial<GridDto>,
  ) {
    const existing = await this.prisma.grid.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    const updated = await this.prisma.grid.update({
      where: { id },
      data: { ...dto, version: { increment: 1 } },
    });
    await this.audit.log({
      orgId,
      action: 'grid.update',
      entity: 'Grid',
      entityId: id,
      diff: { before: existing, after: updated, version: updated.version },
    });
    return updated;
  }

  @Get(':id/history')
  @RequireOrgRole(OrgRole.VIEWER)
  async history(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    return this.prisma.auditLog.findMany({
      where: { orgId, entity: 'Grid', entityId: id },
      orderBy: { ts: 'desc' },
      take: 100,
    });
  }

  @Delete(':id')
  @RequireOrgRole(OrgRole.ADMIN)
  async remove(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const existing = await this.prisma.grid.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    await this.prisma.grid.delete({ where: { id } });
    await this.audit.log({
      orgId,
      action: 'grid.delete',
      entity: 'Grid',
      entityId: id,
      diff: existing,
    });
    return { ok: true };
  }
}
