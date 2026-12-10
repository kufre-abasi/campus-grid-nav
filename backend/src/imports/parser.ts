import { z } from 'zod';
import * as ExcelJS from 'exceljs';

export interface ParsedRow<T> {
  row: number;
  data?: T;
  error?: string;
}

const gridRow = z.object({
  row: z.coerce.number().int().min(0),
  col: z.coerce.number().int().min(0),
  centerLat: z.coerce.number().min(-90).max(90),
  centerLng: z.coerce.number().min(-180).max(180),
  label: z.string().optional(),
  notes: z.string().optional(),
});
export type GridRow = z.infer<typeof gridRow>;

const buildingRow = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  description: z.string().optional(),
  gridRow: z.coerce.number().int().optional(),
  gridCol: z.coerce.number().int().optional(),
});
export type BuildingRow = z.infer<typeof buildingRow>;

const featureRow = z.object({
  type: z.enum(['POINT', 'LINE', 'POLYGON']),
  name: z.string().min(1),
  category: z.string().min(1),
  geometryWKT: z.string().min(5),
});
export type FeatureRow = z.infer<typeof featureRow>;

const SCHEMAS = { GRIDS: gridRow, BUILDINGS: buildingRow, FEATURES: featureRow } as const;

/** Parse the first worksheet, taking the first row as headers. */
export async function parseWorkbook<K extends keyof typeof SCHEMAS>(
  buffer: Buffer,
  kind: K,
): Promise<ParsedRow<z.infer<(typeof SCHEMAS)[K]>>[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value ?? '').trim();
  });
  const schema = SCHEMAS[kind];
  const out: ParsedRow<z.infer<typeof schema>>[] = [];
  ws.eachRow((r, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, unknown> = {};
    r.eachCell((cell, colNumber) => {
      const key = headers[colNumber - 1];
      if (!key) return;
      const v = cell.value;
      obj[key] = typeof v === 'object' && v && 'result' in (v as any) ? (v as any).result : v;
    });
    if (Object.values(obj).every((v) => v === null || v === undefined || v === '')) return;
    const parsed = schema.safeParse(obj);
    if (parsed.success) out.push({ row: rowNumber, data: parsed.data as any });
    else
      out.push({
        row: rowNumber,
        error: parsed.error.issues
          .map((i) => `${i.path.join('.') || 'row'}: ${i.message}`)
          .join('; '),
      });
  });
  return out;
}

/** Build a downloadable template workbook for a given kind. */
export async function buildTemplate(kind: keyof typeof SCHEMAS): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(kind);
  const columns: Record<string, string[]> = {
    GRIDS: ['row', 'col', 'centerLat', 'centerLng', 'label', 'notes'],
    BUILDINGS: ['name', 'category', 'lat', 'lng', 'description', 'gridRow', 'gridCol'],
    FEATURES: ['type', 'name', 'category', 'geometryWKT'],
  };
  const examples: Record<string, unknown[]> = {
    GRIDS: [0, 0, 5.037, 7.912, 'A1', ''],
    BUILDINGS: ['Library', 'academic', 5.037, 7.912, 'Main library', 0, 0],
    FEATURES: ['LINE', 'Central footpath', 'footpath', 'LINESTRING(7.912 5.037, 7.913 5.038)'],
  };
  ws.addRow(columns[kind]);
  ws.addRow(examples[kind]);
  ws.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
