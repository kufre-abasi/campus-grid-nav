import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';

@Controller('admin/analytics')
@UseGuards(RolesGuard)
@ApiBearerAuth()
@Roles(Role.ADMIN)
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async overview() {
    const [routeCount, userCount, reviewCount, topDestinations, profileMix, sourceMix] =
      await Promise.all([
        this.prisma.route.count(),
        this.prisma.user.count(),
        this.prisma.review.count(),
        this.prisma.route.groupBy({
          by: ['destBuildingId'],
          _count: { _all: true },
          orderBy: { _count: { destBuildingId: 'desc' } },
          take: 10,
        }),
        this.prisma.route.groupBy({ by: ['profile'], _count: { _all: true } }),
        this.prisma.route.groupBy({ by: ['source'], _count: { _all: true } }),
      ]);

    const avgRating = await this.prisma.review.aggregate({ _avg: { rating: true } });
    return {
      totals: { routes: routeCount, users: userCount, reviews: reviewCount },
      averageRating: avgRating._avg.rating ?? null,
      profileMix,
      sourceMix,
      topDestinations,
    };
  }
}
