import ExcelJS from 'exceljs';
import { ExportService } from '../src/reports/export.service';

describe('ExportService (PDF & Excel)', () => {
  const exporter = new ExportService();
  const columns = [
    { header: 'Member #', key: 'memberNumber', width: 18 },
    { header: 'Activities', key: 'activities', width: 24 },
    { header: 'Amount', key: 'amount', width: 14 },
  ];
  const rows = [
    { memberNumber: 'SH-2026-AAAAAA', activities: ['FOOTBALL', 'SWIMMING'], amount: 2000 },
    { memberNumber: 'SH-2026-BBBBBB', activities: ['GYM'], amount: 1000 },
  ];

  it('generates a valid PDF buffer starting with %PDF-', async () => {
    const buf = await exporter.generatePdfBuffer('Memberships Report', columns, rows);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(500);
  });

  it('generates a valid XLSX workbook readable back by exceljs', async () => {
    const buf = await exporter.generateXlsxBuffer('memberships', columns, rows);
    expect(Buffer.isBuffer(buf)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    const sheet = wb.getWorksheet('memberships');
    expect(sheet).toBeDefined();
    expect(sheet!.getRow(1).getCell(1).value).toBe('Member #');
    expect(sheet!.getRow(2).getCell(1).value).toBe('SH-2026-AAAAAA');
    expect(sheet!.getRow(2).getCell(2).value).toBe('FOOTBALL, SWIMMING');
    expect(sheet!.getRow(3).getCell(3).value).toBe(1000);
  });
});
