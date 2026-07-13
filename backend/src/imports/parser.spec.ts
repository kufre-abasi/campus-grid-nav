import { buildTemplate, parseWorkbook } from './parser';

describe('imports/parser', () => {
  it('builds and parses a GRIDS template roundtrip', async () => {
    const buf = await buildTemplate('GRIDS');
    const rows = await parseWorkbook(buf, 'GRIDS');
    expect(rows.length).toBe(1);
    expect(rows[0].data).toMatchObject({ row: 0, col: 0 });
    expect(rows[0].error).toBeUndefined();
  });

  it('reports validation errors for BUILDINGS with bad lat', async () => {
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('b');
    ws.addRow(['name', 'category', 'lat', 'lng']);
    ws.addRow(['Lib', 'academic', 999, 7.9]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const rows = await parseWorkbook(buf, 'BUILDINGS');
    expect(rows[0].error).toBeDefined();
  });

  it('parses FEATURES with WKT column', async () => {
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('f');
    ws.addRow(['type', 'name', 'category', 'geometryWKT']);
    ws.addRow(['POINT', 'Gate', 'entrance', 'POINT(7.9 5.0)']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const rows = await parseWorkbook(buf, 'FEATURES');
    expect(rows[0].data?.type).toBe('POINT');
  });
});
