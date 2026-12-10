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
import { FeatureType, OrgRole } from '@prisma/client';
import { IsEnum, IsObject, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { OrgGuard } from '../common/org.guard';
import { RequireOrgRole } from '../common/org-role.decorator';
import { AuthUser, CurrentOrgId, CurrentUser } from '../common/current-user.decorator';
import { AuditService } from '../common/audit.service';

class FeatureDto {
  @IsString() campusId!: string;
  @IsEnum(FeatureType) type!: FeatureType;
  @IsString() name!: string;
  @IsString() category!: string;
  @IsObject() geojson!: Record<string, unknown>;
}

@Controller('features')
@UseGuards(OrgGuard)
export class FeaturesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequireOrgRole(OrgRole.VIEWER)
  list(@CurrentOrgId() orgId: string, @Query('campusId') campusId?: string) {
    return this.prisma.feature.findMany({ where: { orgId, ...(campusId ? { campusId } : {}) } });
  }

  @Get(':id')
  @RequireOrgRole(OrgRole.VIEWER)
  async get(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const f = await this.prisma.feature.findFirst({ where: { id, orgId } });
    if (!f) throw new NotFoundException();
    return f;
  }

  @Post()
  @RequireOrgRole(OrgRole.EDITOR)
  async create(
    @CurrentOrgId() orgId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: FeatureDto,
  ) {
    const f = await this.prisma.feature.create({
      data: { ...dto, geojson: dto.geojson as any, orgId, createdBy: user.id },
    });
    await this.audit.log({
      orgId,
      userId: user.id,
      action: 'feature.create',
      entity: 'Feature',
      entityId: f.id,
      diff: f,
    });
    return f;
  }

  @Patch(':id')
  @RequireOrgRole(OrgRole.EDITOR)
  async update(
    @CurrentOrgId() orgId: string,
    @Param('id') id: string,
    @Body() dto: Partial<FeatureDto>,
  ) {
    const existing = await this.prisma.feature.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    const f = await this.prisma.feature.update({ where: { id }, data: dto as any });
    await this.audit.log({
      orgId,
      action: 'feature.update',
      entity: 'Feature',
      entityId: id,
      diff: { before: existing, after: f },
    });
    return f;
  }

  @Delete(':id')
  @RequireOrgRole(OrgRole.EDITOR)
  async remove(@CurrentOrgId() orgId: string, @Param('id') id: string) {
    const existing = await this.prisma.feature.findFirst({ where: { id, orgId } });
    if (!existing) throw new NotFoundException();
    await this.prisma.feature.delete({ where: { id } });
    await this.audit.log({ orgId, action: 'feature.delete', entity: 'Feature', entityId: id });
    return { ok: true };
  }
}
