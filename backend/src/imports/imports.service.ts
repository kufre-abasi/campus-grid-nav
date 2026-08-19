import { Injectable, BadRequestException } from '@nestjs/common';
import { FeatureType, ImportKind, ImportStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { parseWorkbook, GridRow, BuildingRow, FeatureRow } from './parser';

interface RunOpts {
  orgId: string;
  userId: string;
  campusId: string;
  filename?: string;
  buffer: Buffer;
}

function wktToGeoJSON(wkt: string): { type: string; coordinates: unknown } | null {
  // Minimal WKT parser for POINT / LINESTRING / POLYGON (single ring)
  const m = wkt.trim().match(/^(POINT|LINESTRING|POLYGON)\s*\((.*)\)\s*$/i);
  if (!m) return null;
  const type = m[1].toUpperCase();
  const body = m[2].trim();
  const toPair = (s: string) => {
    const [x, y] = s.trim().split(/\s+/).map(Number);
    return [x, y];
  };
  if (type === 'POINT') return { type: 'Point', coordinates: toPair(body) };
  if (type === 'LINESTRING')
    return { type: 'LineString', coordinates: body.split(',').map(toPair) };
  if (type === 'POLYGON') {
    const inner = body.replace(/^\(|\)$/g, '');
    return { type: 'Polygon', coordinates: [inner.split(',').map(toPair)] };
  }
  return null;
}

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(orgId: string) {
    return this.prisma.importJob.findMany({
      where: { orgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  get(orgId: string, id: string) {
    return this.prisma.importJob.findFirst({ where: { id, orgId } });
  }

  async run(kind: ImportKind, opts: RunOpts) {
    const job = await this.prisma.importJob.create({
      data: {
        orgId: opts.orgId,
        createdById: opts.userId,
        kind,
        campusId: opts.campusId,
        status: ImportStatus.RUNNING,
        filename: opts.filename,
      },
    });
    try {
      const campus = await this.prisma.campus.findFirst({
        where: { id: opts.campusId, orgId: opts.orgId },
      });
      if (!campus) throw new BadRequestException('Campus not found in organization');

      const rows = await parseWorkbook(opts.buffer, kind as any);
      const errors: { row: number; message: string }[] = [];
      let created = 0,
        updated = 0,
        skipped = 0;

      for (const r of rows) {
        if (!r.data) {
          errors.push({ row: r.row, message: r.error ?? 'invalid' });
          continue;
        }
        try {
          if (kind === 'GRIDS') {
            const g = r.data as GridRow;
            const geocode = g.label ?? `R${g.row}C${g.col}`;
            const res = await this.prisma.grid.upsert({
              where: { campusId_row_col: { campusId: campus.id, row: g.row, col: g.col } },
              create: {
                orgId: opts.orgId,
                campusId: campus.id,
                row: g.row,
                col: g.col,
                centerLat: g.centerLat,
                centerLng: g.centerLng,
                geocode,
                label: g.label,
                notes: g.notes,
              },
              update: {
                centerLat: g.centerLat,
                centerLng: g.centerLng,
                geocode,
                label: g.label,
                notes: g.notes,
              },
            });
            if (res.createdAt.getTime() === res.updatedAt.getTime()) created++;
            else updated++;
          } else if (kind === 'BUILDINGS') {
            const b = r.data as BuildingRow;
            let gridId: string | undefined;
            if (b.gridRow != null && b.gridCol != null) {
              const g = await this.prisma.grid.findUnique({
                where: {
                  campusId_row_col: { campusId: campus.id, row: b.gridRow, col: b.gridCol },
                },
              });
              gridId = g?.id;
            }
            const existing = await this.prisma.building.findFirst({
              where: { orgId: opts.orgId, campusId: campus.id, name: b.name },
            });
            if (existing) {
              await this.prisma.building.update({
                where: { id: existing.id },
                data: {
                  category: b.category,
                  lat: b.lat,
                  lng: b.lng,
                  description: b.description,
                  gridId,
                },
              });
              updated++;
            } else {
              await this.prisma.building.create({
                data: {
                  orgId: opts.orgId,
                  campusId: campus.id,
                  name: b.name,
                  category: b.category,
                  lat: b.lat,
                  lng: b.lng,
                  description: b.description,
                  gridId,
                },
              });
              created++;
            }
          } else if (kind === 'FEATURES') {
            const f = r.data as FeatureRow;
            const geojson = wktToGeoJSON(f.geometryWKT);
            if (!geojson) {
              errors.push({ row: r.row, message: 'Unparseable WKT' });
              continue;
            }
            const existing = await this.prisma.feature.findFirst({
              where: { orgId: opts.orgId, campusId: campus.id, name: f.name },
            });
            if (existing) {
              await this.prisma.feature.update({
                where: { id: existing.id },
                data: {
                  type: f.type as FeatureType,
                  category: f.category,
                  geojson: geojson as any,
                },
              });
              updated++;
            } else {
              await this.prisma.feature.create({
                data: {
                  orgId: opts.orgId,
                  campusId: campus.id,
                  type: f.type as FeatureType,
                  name: f.name,
                  category: f.category,
                  geojson: geojson as any,
                  createdBy: opts.userId,
                },
              });
              created++;
            }
          }
        } catch (e: any) {
          errors.push({ row: r.row, message: e?.message ?? 'insert failed' });
        }
      }

      const final = await this.prisma.importJob.update({
        where: { id: job.id },
        data: {
          status:
            errors.length && created + updated === 0 ? ImportStatus.FAILED : ImportStatus.COMPLETED,
          totalRows: rows.length,
          createdCount: created,
          updatedCount: updated,
          skippedCount: skipped,
          errorCount: errors.length,
          errors: errors as any,
          finishedAt: new Date(),
        },
      });
      await this.audit.log({
        orgId: opts.orgId,
        userId: opts.userId,
        action: 'import.run',
        entity: kind,
        entityId: job.id,
        diff: { created, updated, errors: errors.length },
      });
      return final;
    } catch (e: any) {
      return this.prisma.importJob.update({
        where: { id: job.id },
        data: {
          status: ImportStatus.FAILED,
          errors: [{ row: 0, message: e?.message ?? 'failed' }] as any,
          finishedAt: new Date(),
        },
      });
    }
  }
}
