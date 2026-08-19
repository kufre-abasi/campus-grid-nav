import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { OrgRole } from '@prisma/client';
import { IsInt, IsLatitude, IsLongitude, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { OrgGuard } from '../common/org.guard';
import { RequireOrgRole } from '../common/org-role.decorator';
import { CurrentOrgId } from '../common/current-user.decorator';
import { AuditService } from '../common/audit.service';

class CampusDto {
  @IsString() name!: string;
  @IsLatitude() centerLat!: number;
  @IsLongitude() centerLng!: number;
  @IsOptional() @IsInt() @Min(1) gridRows?: number;
  @IsOptional() @IsInt() @Min(1) gridCols?: number;
  @IsOptional() @IsInt() @Min(1) gridSizeM?: number;
}

@Controller('campus')
@UseGuards(OrgGuard)
export class CampusController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequireOrgRole(OrgRole.VIEWER)
  list(@CurrentOrgId() orgId: string) {
    return this.prisma.campus.findMany({ where: { orgId }, orderBy: { name: 'asc' } });
  }

  @Post()
  @RequireOrgRole(OrgRole.ADMIN)
  async create(@CurrentOrgId() orgId: string, @Body() dto: CampusDto) {
    const c = await this.prisma.campus.create({ data: { ...dto, orgId } });
    await this.audit.log({
      orgId,
      action: 'campus.create',
      entity: 'Campus',
      entityId: c.id,
      diff: c,
    });
    return c;
  }

  @Get(':id')
  @RequireOrgRole(OrgRole.VIEWER)
  async get(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const c = await this.prisma.campus.findFirst({ where: { id, orgId } });
    if (!c) throw new NotFoundException();
    return c;
  }

  @Patch(':id')
  @RequireOrgRole(OrgRole.ADMIN)
  async update(
    @CurrentOrgId() orgId: string,
    @Param('id') id: string,
    @Body() dto: Partial<CampusDto>,
  ) {
    const existing = await this.prisma.campus.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    const c = await this.prisma.campus.update({ where: { id }, data: dto });
    await this.audit.log({
      orgId,
      action: 'campus.update',
      entity: 'Campus',
      entityId: id,
      diff: { before: existing, after: c },
    });
    return c;
  }

  @Delete(':id')
  @RequireOrgRole(OrgRole.OWNER)
  async remove(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const existing = await this.prisma.campus.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    await this.prisma.campus.delete({ where: { id } });
    await this.audit.log({ orgId, action: 'campus.delete', entity: 'Campus', entityId: id });
    return { ok: true };
  }

  @Get(':id/grid')
  @RequireOrgRole(OrgRole.VIEWER)
  async grid(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const grids = await this.prisma.grid.findMany({ where: { campusId: id, orgId } });
    return {
      type: 'FeatureCollection',
      features: grids.map((g) => ({
        type: 'Feature',
        properties: { id: g.id, geocode: g.geocode, row: g.row, col: g.col, label: g.label },
        geometry: { type: 'Point', coordinates: [g.centerLng, g.centerLat] },
      })),
    };
  }
}
