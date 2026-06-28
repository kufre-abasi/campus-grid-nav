import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/public.decorator';

@Controller('campus/:campusId')
export class GeocodingController {
  constructor(private readonly prisma: PrismaService) {}

  /** Reverse geocode: lat/lng → SQ cell. */
  @Public()
  @Get('geocode')
  async reverse(
    @Param('campusId') campusId: string,
    @Query('lat') lat: string,
    @Query('lng') lng: string,
  ) {
    const c = await this.prisma.campus.findUnique({ where: { id: campusId } });
    if (!c) throw new NotFoundException('Campus not found');
    const latN = parseFloat(lat);
    const lngN = parseFloat(lng);

    const M_PER_DEG_LAT = 111_320;
    const mPerDegLng = 111_320 * Math.cos((c.centerLat * Math.PI) / 180);
    const dLat = c.gridSizeM / M_PER_DEG_LAT;
    const dLng = c.gridSizeM / mPerDegLng;
    const startLat = c.centerLat - (c.gridRows / 2) * dLat;
    const startLng = c.centerLng - (c.gridCols / 2) * dLng;

    const row = Math.floor((latN - startLat) / dLat);
    const col = Math.floor((lngN - startLng) / dLng);
    if (row < 0 || row >= c.gridRows || col < 0 || col >= c.gridCols) {
      return { inside: false };
    }
    const geocode = `SQ${row * c.gridCols + col + 1}`;
    const grid = await this.prisma.grid.findUnique({
      where: { campusId_geocode: { campusId, geocode } },
    });
    return { inside: true, grid };
  }

  /** Forward: SQ## → polygon center. */
  @Public()
  @Get('grid/:geocode')
  async forward(
    @Param('campusId') campusId: string,
    @Param('geocode') geocode: string,
  ) {
    const grid = await this.prisma.grid.findUnique({
      where: { campusId_geocode: { campusId, geocode: geocode.toUpperCase() } },
    });
    if (!grid) throw new NotFoundException();
    return grid;
  }
}
