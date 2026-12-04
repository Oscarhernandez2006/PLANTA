import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '@/assets/logo-santacruz.png';
import { formatOC } from '../registrar/orden-acondicionamiento-api';
import { formatOT } from '../registrar/orden-traslado-api';
import type { BodegaOrigenOt, DetalleTrasladoOt, EstadoOD } from './api';

const INK: [number, number, number] = [31, 41, 55];
const GRAY: [number, number, number] = [243, 244, 246];
const TEXT: [number, number, number] = [17, 17, 17];

export const ESTADO_OT: Record<EstadoOD, string> = { activo: 'ACTIVA', facturado: 'FINALIZADA', inactivo: 'INACTIVA' };

export const tituloOt = (d: DetalleTrasladoOt) => `REPORTE ORDEN DE TRASLADO No. ${formatOT(d.otNumber)}`;
export const tituloTablaOt = (d: DetalleTrasladoOt) => `ORDEN DE TRASLADO DE M.P A SALA No. ${formatOT(d.otNumber)}`;

/** Bodega(s) de origen; si la bodega es de otro cliente distinto al de la OT se indica entre paréntesis. */
export function bodegasOt(bodegas: BodegaOrigenOt[], cliente: string) {
  if (!bodegas.length) return '—';
  return bodegas
    .map((b) => (b.cliente.toUpperCase() === cliente.toUpperCase() ? b.bodega : `${b.bodega} (${b.cliente})`).toUpperCase())
    .join(', ');
}

export const ocsOt = (ocs: number[]) => (ocs.length ? ocs.map(formatOC).join(', ') : '—');

export function observacionesOt(d: DetalleTrasladoOt) {
  return d.operarios.length ? `Trasladado por: ${d.operarios.join(', ')}` : '';
}

export const kgOt = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const nombreArchivo = (d: DetalleTrasladoOt) => `infotraslado${formatOT(d.otNumber)}_${d.fecha}`;

function ahora() {
  return new Date().toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function finalY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

async function generarPdf(d: DetalleTrasladoOt, operario: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 8;
  const contentW = pageW - margin * 2;
  const t = d.totales;

  const headerY = margin;
  const headerH = 22;
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  doc.rect(margin, headerY, contentW, headerH);
  const img = await loadImage(logoUrl);
  if (img) doc.addImage(img, 'PNG', margin + 4, headerY + 3, 28, 16, undefined, 'FAST');
  doc.setTextColor(...TEXT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('AGROPECUARIA SANTA CRUZ LTDA', pageW / 2, headerY + 6, { align: 'center' });
  doc.setFontSize(9);
  doc.text('NIT. 830.505.537-2', pageW / 2, headerY + 11, { align: 'center' });
  doc.text('KM 3 VÍA ORIENTAL TEL. 3766701', pageW / 2, headerY + 15, { align: 'center' });
  doc.text('MALAMBO - ATLÁNTICO', pageW / 2, headerY + 19, { align: 'center' });

  const base = {
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid' as const,
    styles: {
      lineColor: INK,
      lineWidth: 0.25,
      textColor: TEXT,
      fontSize: 8.5,
      cellPadding: 1.2,
      halign: 'center' as const,
      valign: 'middle' as const,
    },
  };
  const lbl = { fontStyle: 'bold' as const, fillColor: GRAY };
  const head = { fillColor: GRAY, textColor: TEXT, fontStyle: 'bold' as const, lineColor: INK, lineWidth: 0.25 };

  autoTable(doc, {
    ...base,
    startY: headerY + headerH,
    styles: { ...base.styles, fontSize: 12, fontStyle: 'bold' },
    body: [[tituloOt(d)]],
  });

  const third = contentW / 3;
  autoTable(doc, {
    ...base,
    startY: finalY(doc),
    columnStyles: { 0: { cellWidth: third }, 1: { cellWidth: third }, 2: { cellWidth: third } },
    body: [
      [
        { content: 'N.I.T / C.C.', styles: lbl },
        { content: 'CLIENTE', styles: lbl },
        { content: 'ESTADO', styles: lbl },
      ],
      [d.clienteNit ?? '—', d.cliente.toUpperCase(), ESTADO_OT[d.status]],
      [
        { content: 'FECHA TRASLADO', styles: lbl },
        { content: 'BODEGA ORIGEN', styles: lbl },
        { content: 'ORDEN ACOND. (OC)', styles: lbl },
      ],
      [d.fecha, bodegasOt(d.bodegas, d.cliente), ocsOt(d.ocNumbers)],
    ],
  });

  autoTable(doc, {
    ...base,
    startY: finalY(doc) + 4,
    headStyles: head,
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 24 },
      2: { halign: 'left' },
      3: { cellWidth: 24 },
      4: { cellWidth: 30, halign: 'right' },
    },
    head: [
      [{ content: tituloTablaOt(d), colSpan: 5 }],
      ['No.', 'CÓDIGO', 'PRODUCTO', 'PIEZAS', 'CANT.(kg)'],
    ],
    body: [
      ...d.productos.map((p, i) => [i + 1, p.codigo, p.producto, p.piezas, kgOt(p.kg)]),
      [
        { content: 'TOTALES', colSpan: 3, styles: lbl },
        { content: String(t.piezas), styles: lbl },
        { content: kgOt(t.kg), styles: { ...lbl, halign: 'right' as const } },
      ],
    ],
  });

  autoTable(doc, {
    ...base,
    startY: finalY(doc) + 4,
    body: [
      [{ content: 'OBSERVACIONES', styles: lbl }],
      [{ content: observacionesOt(d), styles: { minCellHeight: 16, halign: 'left', valign: 'top' } }],
    ],
  });

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Elaboró: © Grupo Santacruz, 2026', margin, pageH - 7);
    doc.text(`Operario: ${operario.toUpperCase()} | ${ahora()}`, pageW - margin, pageH - 7, { align: 'right' });
    if (paginas > 1) doc.text(`Página ${i} de ${paginas}`, pageW / 2, pageH - 7, { align: 'center' });
  }
  return doc;
}

export async function descargarOtPdf(d: DetalleTrasladoOt, operario: string) {
  const doc = await generarPdf(d, operario);
  doc.save(`${nombreArchivo(d)}.pdf`);
}

/** Excel con el mismo formato del PDF. */
export async function descargarOtExcel(d: DetalleTrasladoOt, operario: string) {
  const { default: ExcelJS } = await import('exceljs');
  const t = d.totales;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Traslado', {
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const COLS = 'ABCDEF';
  [7, 14, 34, 14, 12, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const borde = { style: 'thin' as const };
  const gris = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF3F4F6' } };

  function celda(
    rango: string,
    valor: string | number | null,
    opts: { label?: boolean; size?: number; left?: boolean; right?: boolean } = {},
  ) {
    const [ini, fin] = rango.split(':');
    if (fin) ws.mergeCells(rango);
    const c = ws.getCell(ini);
    c.value = valor ?? '—';
    c.alignment = { horizontal: opts.left ? 'left' : opts.right ? 'right' : 'center', vertical: 'middle', wrapText: true };
    c.font = { bold: !!opts.label || !!opts.size, size: opts.size ?? 10 };
    if (opts.label) c.fill = gris;
    const r1 = Number(ini.slice(1));
    const r2 = Number((fin ?? ini).slice(1));
    for (let r = r1; r <= r2; r++) {
      for (let col = COLS.indexOf(ini[0]); col <= COLS.indexOf((fin ?? ini)[0]); col++) {
        ws.getCell(`${COLS[col]}${r}`).border = { top: borde, left: borde, bottom: borde, right: borde };
      }
    }
    return c;
  }

  celda('A1:B4', '');
  const logo = await fetch(logoUrl).then((r) => r.arrayBuffer()).catch(() => null);
  if (logo) {
    const id = wb.addImage({ buffer: logo, extension: 'png' });
    ws.addImage(id, { tl: { col: 0.2, row: 0.3 }, ext: { width: 105, height: 62 } });
  }
  celda('C1:F1', 'AGROPECUARIA SANTA CRUZ LTDA', { size: 11 });
  celda('C2:F2', 'NIT. 830.505.537-2', { size: 10 });
  celda('C3:F3', 'KM 3 VÍA ORIENTAL TEL. 3766701', { size: 10 });
  celda('C4:F4', 'MALAMBO - ATLÁNTICO', { size: 10 });
  celda('A5:F5', tituloOt(d), { size: 13 });

  celda('A6:B6', 'N.I.T / C.C.', { label: true });
  celda('C6:D6', 'CLIENTE', { label: true });
  celda('E6:F6', 'ESTADO', { label: true });
  celda('A7:B7', d.clienteNit ?? '—');
  celda('C7:D7', d.cliente.toUpperCase());
  celda('E7:F7', ESTADO_OT[d.status]);
  celda('A8:B8', 'FECHA TRASLADO', { label: true });
  celda('C8:D8', 'BODEGA ORIGEN', { label: true });
  celda('E8:F8', 'ORDEN ACOND. (OC)', { label: true });
  celda('A9:B9', d.fecha);
  celda('C9:D9', bodegasOt(d.bodegas, d.cliente));
  celda('E9:F9', ocsOt(d.ocNumbers));

  let row = 11;
  celda(`A${row}:F${row}`, tituloTablaOt(d), { label: true });
  row++;
  celda(`A${row}`, 'No.', { label: true });
  celda(`B${row}`, 'CÓDIGO', { label: true });
  celda(`C${row}:D${row}`, 'PRODUCTO', { label: true });
  celda(`E${row}`, 'PIEZAS', { label: true });
  celda(`F${row}`, 'CANT.(kg)', { label: true });
  row++;
  d.productos.forEach((p, i) => {
    celda(`A${row}`, i + 1);
    celda(`B${row}`, p.codigo);
    celda(`C${row}:D${row}`, p.producto, { left: true });
    celda(`E${row}`, p.piezas);
    celda(`F${row}`, p.kg, { right: true }).numFmt = '#,##0.00';
    row++;
  });
  celda(`A${row}:D${row}`, 'TOTALES', { label: true });
  celda(`E${row}`, t.piezas, { label: true });
  celda(`F${row}`, t.kg, { label: true, right: true }).numFmt = '#,##0.00';

  row += 2;
  celda(`A${row}:F${row}`, 'OBSERVACIONES', { label: true });
  celda(`A${row + 1}:F${row + 3}`, observacionesOt(d), { left: true });
  ws.getCell(`A${row + 1}`).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

  row += 5;
  ws.getCell(`A${row}`).value = 'Elaboró: © Grupo Santacruz, 2026';
  ws.getCell(`A${row}`).font = { bold: true, size: 9 };
  ws.getCell(`A${row + 1}`).value = `Operario: ${operario.toUpperCase()} | ${ahora()}`;
  ws.getCell(`A${row + 1}`).font = { bold: true, size: 9 };

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombreArchivo(d)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
