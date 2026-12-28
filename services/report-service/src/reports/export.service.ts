import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface TableColumn {
  header: string;
  key: string;
  width?: number;
}

@Injectable()
export class ExportService {
  async generatePdfBuffer(
    title: string,
    columns: TableColumn[],
    rows: Array<Record<string, any>>,
    subtitle?: string,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(18).font('Helvetica-Bold').text(`SportHub — ${title}`);
      doc.moveDown(0.3);
      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#555555')
        .text(subtitle ?? `Generated at ${new Date().toISOString()} · Total rows: ${rows.length}`);
      doc.moveDown(0.8).fillColor('#000000');

      const headerLine = columns.map((c) => c.header).join('  |  ');
      doc.fontSize(9).font('Helvetica-Bold').text(headerLine);
      doc
        .moveTo(40, doc.y + 2)
        .lineTo(800, doc.y + 2)
        .strokeColor('#CCCCCC')
        .stroke();
      doc.moveDown(0.4).font('Helvetica');

      if (rows.length === 0) {
        doc.fontSize(10).text('No records match the selected filters.');
      } else {
        for (const row of rows) {
          const line = columns
            .map((c) => {
              const v = row[c.key];
              if (v === null || v === undefined) return '-';
              if (Array.isArray(v)) return v.join(', ');
              return String(v);
            })
            .join('  |  ');
          doc.fontSize(8.5).text(line);
        }
      }

      doc.end();
    });
  }

  async generateXlsxBuffer(
    sheetName: string,
    columns: TableColumn[],
    rows: Array<Record<string, any>>,
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SportHub Report Service';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
    sheet.columns = columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width ?? 22,
    }));

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };

    for (const row of rows) {
      const normalized: Record<string, any> = {};
      for (const c of columns) {
        const v = row[c.key];
        normalized[c.key] = Array.isArray(v) ? v.join(', ') : (v ?? '');
      }
      sheet.addRow(normalized);
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
