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
import { ApiBearerAuth } from '@nestjs/swagger';
import { FeatureType, Role } from '@prisma/client';
import { IsEnum, IsObject, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/public.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';

class FeatureDto {
  @IsString() campusId!: string;
  @IsEnum(FeatureType) type!: FeatureType;
  @IsString() name!: string;
  @IsString() category!: string;
  @IsObject() geojson!: Record<string, unknown>;
}

@Controller('features')
@UseGuards(RolesGuard)
export class FeaturesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  list(@Query('campusId') campusId: string) {
    return this.prisma.feature.findMany({ where: { campusId } });
  }

  @Post()
  @ApiBearerAuth()
  @Roles(Role.EDITOR)
  create(@CurrentUser() user: AuthUser, @Body() dto: FeatureDto) {
    return this.prisma.feature.create({ data: { ...dto, createdBy: user.id } });
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(Role.EDITOR)
  update(@Param('id') id: string, @Body() dto: Partial<FeatureDto>) {
    return this.prisma.feature.update({ where: { id }, data: dto });
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles(Role.EDITOR)
  remove(@Param('id') id: string) {
    return this.prisma.feature.delete({ where: { id } });
  }
}
