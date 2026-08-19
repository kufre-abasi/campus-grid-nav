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
import { IsLatitude, IsLongitude, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { OrgGuard } from '../common/org.guard';
import { RequireOrgRole } from '../common/org-role.decorator';
import { CurrentOrgId } from '../common/current-user.decorator';
import { AuditService } from '../common/audit.service';

class BuildingDto {
  @IsString() name!: string;
  @IsString() category!: string;
  @IsLatitude() lat!: number;
  @IsLongitude() lng!: number;
  @IsString() campusId!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() gridId?: string;
}

@Controller('buildings')
@UseGuards(OrgGuard)
export class BuildingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequireOrgRole(OrgRole.VIEWER)
  list(
    @CurrentOrgId() orgId: string,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('campusId') campusId?: string,
  ) {
    return this.prisma.building.findMany({
      where: {
        orgId,
        ...(campusId ? { campusId } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
        ...(category ? { category } : {}),
      },
      take: 100,
      orderBy: { name: 'asc' },
    });
  }

  @Get(':id')
  @RequireOrgRole(OrgRole.VIEWER)
  async get(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const b = await this.prisma.building.findFirst({ where: { id, orgId } });
    if (!b) throw new NotFoundException();
    return b;
  }

  @Post()
  @RequireOrgRole(OrgRole.EDITOR)
  async create(@CurrentOrgId() orgId: string, @Body() dto: BuildingDto) {
    const b = await this.prisma.building.create({ data: { ...dto, orgId } });
    await this.audit.log({
      orgId,
      action: 'building.create',
      entity: 'Building',
      entityId: b.id,
      diff: b,
    });
    return b;
  }

  @Patch(':id')
  @RequireOrgRole(OrgRole.EDITOR)
  async update(
    @CurrentOrgId() orgId: string,
    @Param('id') id: string,
    @Body() dto: Partial<BuildingDto>,
  ) {
    const existing = await this.prisma.building.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    const b = await this.prisma.building.update({ where: { id }, data: dto });
    await this.audit.log({
      orgId,
      action: 'building.update',
      entity: 'Building',
      entityId: id,
      diff: { before: existing, after: b },
    });
    return b;
  }

  @Delete(':id')
  @RequireOrgRole(OrgRole.ADMIN)
  async remove(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const existing = await this.prisma.building.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    await this.prisma.building.delete({ where: { id } });
    await this.audit.log({ orgId, action: 'building.delete', entity: 'Building', entityId: id });
    return { ok: true };
  }
}
