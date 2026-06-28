import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/public.decorator';

@Controller('campus')
export class CampusController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get(':id')
  async get(@Param('id') id: string) {
    const c = await this.prisma.campus.findUnique({ where: { id } });
    if (!c) throw new NotFoundException();
    return c;
  }

  @Public()
  @Get(':id/grid')
  async grid(@Param('id') id: string) {
    const grids = await this.prisma.grid.findMany({ where: { campusId: id } });
    return {
      type: 'FeatureCollection',
      features: grids.map((g) => ({
        type: 'Feature',
        properties: { id: g.id, geocode: g.geocode, row: g.row, col: g.col },
        geometry: { type: 'Point', coordinates: [g.centerLng, g.centerLat] },
      })),
    };
  }
}
