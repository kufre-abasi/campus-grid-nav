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
import { Role } from '@prisma/client';
import { IsLatitude, IsLongitude, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/public.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';

class BuildingDto {
  @IsString() name!: string;
  @IsString() category!: string;
  @IsLatitude() lat!: number;
  @IsLongitude() lng!: number;
  @IsString() campusId!: string;
  @IsOptional() @IsString() gridId?: string;
}

@Controller('buildings')
@UseGuards(RolesGuard)
export class BuildingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  list(@Query('q') q?: string, @Query('category') category?: string) {
    return this.prisma.building.findMany({
      where: {
        AND: [
          q ? { name: { contains: q, mode: 'insensitive' } } : {},
          category ? { category } : {},
        ],
      },
      take: 50,
      orderBy: { name: 'asc' },
    });
  }

  @Public()
  @Get(':id')
  async get(@Param('id') id: string) {
    const b = await this.prisma.building.findUnique({ where: { id } });
    if (!b) throw new NotFoundException();
    return b;
  }

  @Post()
  @Roles(Role.EDITOR)
  create(@Body() dto: BuildingDto) {
    return this.prisma.building.create({ data: dto });
  }

  @Patch(':id')
  @Roles(Role.EDITOR)
  update(@Param('id') id: string, @Body() dto: Partial<BuildingDto>) {
    return this.prisma.building.update({ where: { id }, data: dto });
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.prisma.building.delete({ where: { id } });
  }
}
