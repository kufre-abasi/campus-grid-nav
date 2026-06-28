import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { IsLatitude, IsLongitude, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';

class CreateHistoryDto {
  @IsOptional() @IsString() buildingId?: string;
  @IsOptional() @IsString() geocode?: string;
  @IsLatitude() lat!: number;
  @IsLongitude() lng!: number;
}

@Controller('history')
@ApiBearerAuth()
export class HistoryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('take') take = '50') {
    return this.prisma.historyEntry.findMany({
      where: { userId: user.id },
      orderBy: { ts: 'desc' },
      take: Math.min(parseInt(take, 10) || 50, 200),
      include: { building: true },
    });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateHistoryDto) {
    return this.prisma.historyEntry.create({ data: { ...dto, userId: user.id } });
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.historyEntry.deleteMany({ where: { id, userId: user.id } });
  }

  @Delete()
  clear(@CurrentUser() user: AuthUser) {
    return this.prisma.historyEntry.deleteMany({ where: { userId: user.id } });
  }
}
