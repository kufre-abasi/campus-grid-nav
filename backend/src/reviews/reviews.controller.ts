import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { Public } from '../common/public.decorator';

class ReviewDto {
  @IsOptional() @IsString() buildingId?: string;
  @IsOptional() @IsString() routeId?: string;
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsString() comment?: string;
}

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @ApiBearerAuth()
  create(@CurrentUser() user: AuthUser, @Body() dto: ReviewDto) {
    return this.prisma.review.create({ data: { ...dto, userId: user.id } });
  }

  @Get('me')
  @ApiBearerAuth()
  mine(@CurrentUser() user: AuthUser) {
    return this.prisma.review.findMany({
      where: { userId: user.id },
      orderBy: { ts: 'desc' },
      take: 100,
    });
  }

  /** Public aggregate — useful for ranking buildings. */
  @Public()
  @Get('summary')
  async summary() {
    const rows = await this.prisma.review.groupBy({
      by: ['buildingId'],
      _avg: { rating: true },
      _count: { _all: true },
    });
    return rows;
  }
}
