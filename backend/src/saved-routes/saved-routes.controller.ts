import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { RouteProfile } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';

class SavedRouteDto {
  @IsString() name!: string;
  @IsOptional() @IsString() destBuildingId?: string;
  @IsEnum(RouteProfile) profile!: RouteProfile;
}

@Controller('saved-routes')
@ApiBearerAuth()
export class SavedRoutesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.savedRoute.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { destBuilding: true },
    });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: SavedRouteDto) {
    return this.prisma.savedRoute.create({ data: { ...dto, userId: user.id } });
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.savedRoute.deleteMany({ where: { id, userId: user.id } });
  }
}
