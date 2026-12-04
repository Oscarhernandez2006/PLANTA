import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '@/assets/logo-santacruz.png';
import { formatOD } from '../registrar/orden-despacho-api';
import type { DetalleTrasladoProceso } from './api';

const INK: [number, number, number] = [31, 41, 55];
const GRAY: [number, number, number] = [243, 244, 246];
const TEXT: [number, number, number] = [17, 17, 17];

/** Datos fijos del traslado de M.P. a proceso (siempre va a las salas de la planta). */
export const DESTINO_TRASLADO = 'DESPACHO DE M.P A PROCESO';
export const DIRECCION_TRASLADO = 'SALAS DE PROCESO PLANTA';
export const CIUDAD_TRASLADO = 'MALAMBO';

const lote = (l: string) => (/^\d+$/.test(l) ? `OB${l}` : l);

/** Fila del informe, igual para PDF y Excel. */
export function filasTraslado(d: DetalleTrasladoProceso) {
  return d.piezas.map((p, i) => ({
    no: i + 1,
    lote: lote(p.lote),
    fecha: p.fechaSacrificio,
    codigo: p.codigo ?? '—',
    turno: p.turno,
    genero: p.genero ?? (p.recibida ? 'RECIBIDA' : '—'),
    barcode: p.barcode,
    tipo: p.tipo,
    caliente: p.calienteKg,
    frio: p.frioKg,
    mermaKg: p.mermaKg,
    mermaPct: p.mermaPct,
    observaciones: p.observaciones ?? '',
  }));
}

/** Totales: la merma y el promedio solo cuentan las piezas ya pesadas en frío. */
export function totalesTraslado(d: DetalleTrasladoProceso) {
  const pesadas = d.piezas.filter((p) => p.frioKg != null);
  const caliente = d.piezas.reduce((a, p) => a + p.calienteKg, 0);
  const calientePesadas = pesadas.reduce((a, p) => a + p.calienteKg, 0);
  const frio = pesadas.reduce((a, p) => a + (p.frioKg ?? 0), 0);
  const mermaKg = calientePesadas - frio;
  return {
    piezas: d.piezas.length,
    pesadas: pesadas.length,
    caliente,
    frio,
    promedio: pesadas.length ? frio / pesadas.length : 0,
    mermaKg: pesadas.length ? mermaKg : null,
    mermaPct: calientePesadas > 0 ? (mermaKg / calientePesadas) * 100 : null,
  };
}

export function observacionesTraslado(d: DetalleTrasladoProceso) {
  return [...new Set(d.piezas.map((p) => p.observaciones?.trim()).filter(Boolean))].join(' · ');
}

const kg = (n: number | null, dec = 2) =>
  n == null ? '—' : n.toLocaleString('es-CO', { minimumFractionDigits: dec, maximumFractionDigits: dec });

export const clienteTraslado = (d: DetalleTrasladoProceso) => (d.clienteNit ? `${d.clienteNit} - ${d.cliente}` : d.cliente);

export const tituloTraslado = (d: DetalleTrasladoProceso) => `REPORTE TRASLADO DE CANALES A DESPOSTE No. ${formatOD(d.odNumber)}`;

const nombreArchivo = (d: DetalleTrasladoProceso) => `infotrasladocanales${formatOD(d.odNumber)}_${d.fecha}`;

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

async function generarPdf(d: DetalleTrasladoProceso, operario: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  await dibujarTrasladoPdf(doc, d, operario);
  return doc;
}

/** Dibuja el reporte desde la página actual del documento (las siguientes se crean solas) con su pie. */
export async function dibujarTrasladoPdf(doc: jsPDF, d: DetalleTrasladoProceso, operario: string) {
  const primera = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 8;
  const contentW = pageW - margin * 2;
  const t = totalesTraslado(d);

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

  autoTable(doc, {
    ...base,
    startY: headerY + headerH,
    styles: { ...base.styles, fontSize: 12, fontStyle: 'bold' },
    body: [[tituloTraslado(d)]],
  });

  const third = contentW / 3;
  autoTable(doc, {
    ...base,
    startY: finalY(doc),
    columnStyles: { 0: { cellWidth: third }, 1: { cellWidth: third }, 2: { cellWidth: third } },
    body: [
      [
        { content: 'FECHA DE TRASLADO', styles: lbl },
        { content: 'CLIENTE', colSpan: 2, styles: lbl },
      ],
      [d.fecha, { content: clienteTraslado(d), colSpan: 2 }],
      [
        { content: 'DESTINO', styles: lbl },
        { content: 'DIRECCIÓN', styles: lbl },
        { content: 'CIUDAD', styles: lbl },
      ],
      [DESTINO_TRASLADO, DIRECCION_TRASLADO, CIUDAD_TRASLADO],
    ],
  });

  autoTable(doc, {
    ...base,
    startY: finalY(doc) + 4,
    styles: { ...base.styles, fontSize: 6.8, cellPadding: 0.9 },
    headStyles: { fillColor: GRAY, textColor: TEXT, fontStyle: 'bold', lineColor: INK, lineWidth: 0.25 },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 13 },
      2: { cellWidth: 16 },
      3: { cellWidth: 14 },
      4: { cellWidth: 10 },
      5: { cellWidth: 21 },
      6: { cellWidth: 18 },
      7: { cellWidth: 26 },
      8: { cellWidth: 14, halign: 'right' },
      9: { cellWidth: 14, halign: 'right' },
      10: { cellWidth: 11, halign: 'right' },
      11: { cellWidth: 10, halign: 'right' },
      12: { halign: 'left' },
    },
    head: [
      [
        { content: 'No.', rowSpan: 2 },
        { content: 'SACRIFICIO', colSpan: 4 },
        { content: 'GÉNERO', rowSpan: 2 },
        { content: 'PIEZA', colSpan: 2 },
        { content: 'PESAJE', colSpan: 2 },
        { content: 'MERMA', colSpan: 2 },
        { content: 'OBSERVACIÓN', rowSpan: 2 },
      ],
      ['LOTE', 'FECHA', 'CÓDIGO', 'TURNO', 'BARCODE', 'TIPO', 'CALIENTE(kg)', 'FRÍO(kg)', 'kg', '%'],
    ],
    body: filasTraslado(d).map((f) => [
      f.no,
      f.lote,
      f.fecha,
      f.codigo,
      f.turno,
      f.genero,
      f.barcode,
      f.tipo,
      kg(f.caliente),
      kg(f.frio),
      kg(f.mermaKg),
      kg(f.mermaPct),
      f.observaciones,
    ]),
  });

  autoTable(doc, {
    ...base,
    startY: finalY(doc) + 4,
    body: [
      [{ content: 'TOTALES', colSpan: 5, styles: lbl }],
      [
        { content: 'PIEZAS', styles: lbl },
        { content: 'CALIENTE(kg)', styles: lbl },
        { content: 'FRÍO(kg)', styles: lbl },
        { content: 'PROMEDIO(kg)', styles: lbl },
        { content: 'MERMA(kg | %)', styles: lbl },
      ],
      [
        String(t.piezas),
        kg(t.caliente, 1),
        kg(t.frio, 1),
        kg(t.promedio, 1),
        t.mermaKg == null ? '—' : `${kg(t.mermaKg)} | ${kg(t.mermaPct)}`,
      ],
    ],
  });

  autoTable(doc, {
    ...base,
    startY: finalY(doc) + 4,
    body: [
      [{ content: 'OBSERVACIONES', styles: lbl }],
      [{ content: observacionesTraslado(d), styles: { minCellHeight: 16, halign: 'left', valign: 'top' } }],
    ],
  });

  const paginas = doc.getNumberOfPages() - primera + 1;
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(primera + i - 1);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT);
    doc.text('Elaboró: © Grupo Santacruz, 2026', margin, pageH - 7);
    doc.text(`Operario: ${operario.toUpperCase()} | ${ahora()}`, pageW - margin, pageH - 7, { align: 'right' });
    if (paginas > 1) doc.text(`Página ${i} de ${paginas}`, pageW / 2, pageH - 7, { align: 'center' });
  }
}

export async function descargarTrasladoPdf(d: DetalleTrasladoProceso, operario: string) {
  const doc = await generarPdf(d, operario);
  doc.save(`${nombreArchivo(d)}.pdf`);
}

/** Excel con el mismo formato del PDF. */
export async function descargarTrasladoExcel(d: DetalleTrasladoProceso, operario: string) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await agregarHojaTraslado(wb, d, operario);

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

/** Agrega al libro la hoja "Traslado canales" con el reporte completo. */
export async function agregarHojaTraslado(wb: import('exceljs').Workbook, d: DetalleTrasladoProceso, operario: string) {
  const t = totalesTraslado(d);
  const ws = wb.addWorksheet('Traslado canales', {
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const COLS = 'ABCDEFGHIJKLM';
  [5, 10, 12, 11, 8, 17, 14, 30, 13, 11, 9, 8, 30].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const borde = { style: 'thin' as const };
  const gris = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF3F4F6' } };

  /** Combina un rango, escribe el valor y le da borde/centrado; `label` = negrilla con fondo gris. */
  function celda(rango: string, valor: string | number | null, opts: { label?: boolean; size?: number; left?: boolean } = {}) {
    const [ini, fin] = rango.split(':');
    if (fin) ws.mergeCells(rango);
    const c = ws.getCell(ini);
    c.value = valor ?? '—';
    c.alignment = { horizontal: opts.left ? 'left' : 'center', vertical: 'middle', wrapText: true };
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

  celda('A1:C4', '');
  const logo = await fetch(logoUrl).then((r) => r.arrayBuffer()).catch(() => null);
  if (logo) {
    const id = wb.addImage({ buffer: logo, extension: 'png' });
    ws.addImage(id, { tl: { col: 0.3, row: 0.3 }, ext: { width: 105, height: 62 } });
  }
  celda('D1:M1', 'AGROPECUARIA SANTA CRUZ LTDA', { size: 11 });
  celda('D2:M2', 'NIT. 830.505.537-2', { size: 10 });
  celda('D3:M3', 'KM 3 VÍA ORIENTAL TEL. 3766701', { size: 10 });
  celda('D4:M4', 'MALAMBO - ATLÁNTICO', { size: 10 });
  celda('A5:M5', tituloTraslado(d), { size: 13 });

  celda('A6:E6', 'FECHA DE TRASLADO', { label: true });
  celda('F6:M6', 'CLIENTE', { label: true });
  celda('A7:E7', d.fecha);
  celda('F7:M7', clienteTraslado(d));
  celda('A8:E8', 'DESTINO', { label: true });
  celda('F8:H8', 'DIRECCIÓN', { label: true });
  celda('I8:M8', 'CIUDAD', { label: true });
  celda('A9:E9', DESTINO_TRASLADO);
  celda('F9:H9', DIRECCION_TRASLADO);
  celda('I9:M9', CIUDAD_TRASLADO);

  celda('A11:A12', 'No.', { label: true });
  celda('B11:E11', 'SACRIFICIO', { label: true });
  celda('F11:F12', 'GÉNERO', { label: true });
  celda('G11:H11', 'PIEZA', { label: true });
  celda('I11:J11', 'PESAJE', { label: true });
  celda('K11:L11', 'MERMA', { label: true });
  celda('M11:M12', 'OBSERVACIÓN', { label: true });
  (
    [
      ['B', 'LOTE'],
      ['C', 'FECHA'],
      ['D', 'CÓDIGO'],
      ['E', 'TURNO'],
      ['G', 'BARCODE'],
      ['H', 'TIPO'],
      ['I', 'CALIENTE(kg)'],
      ['J', 'FRÍO(kg)'],
      ['K', 'kg'],
      ['L', '%'],
    ] as const
  ).forEach(([col, texto]) => celda(`${col}12`, texto, { label: true }));

  let row = 13;
  for (const f of filasTraslado(d)) {
    [f.no, f.lote, f.fecha, f.codigo, f.turno, f.genero, f.barcode, f.tipo, f.caliente, f.frio, f.mermaKg, f.mermaPct, f.observaciones].forEach(
      (v, i) => celda(`${COLS[i]}${row}`, v, { left: i === 12 }),
    );
    for (const col of 'IJKL') ws.getCell(`${col}${row}`).numFmt = '#,##0.00';
    row++;
  }

  row++;
  celda(`A${row}:M${row}`, 'TOTALES', { label: true });
  celda(`A${row + 1}:C${row + 1}`, 'PIEZAS', { label: true });
  celda(`D${row + 1}:F${row + 1}`, 'CALIENTE(kg)', { label: true });
  celda(`G${row + 1}:H${row + 1}`, 'FRÍO(kg)', { label: true });
  celda(`I${row + 1}:J${row + 1}`, 'PROMEDIO(kg)', { label: true });
  celda(`K${row + 1}:M${row + 1}`, 'MERMA(kg | %)', { label: true });
  celda(`A${row + 2}:C${row + 2}`, t.piezas);
  celda(`D${row + 2}:F${row + 2}`, Number(t.caliente.toFixed(1))).numFmt = '#,##0.0';
  celda(`G${row + 2}:H${row + 2}`, Number(t.frio.toFixed(1))).numFmt = '#,##0.0';
  celda(`I${row + 2}:J${row + 2}`, Number(t.promedio.toFixed(1))).numFmt = '#,##0.0';
  celda(`K${row + 2}:M${row + 2}`, t.mermaKg == null ? '—' : `${kg(t.mermaKg)} | ${kg(t.mermaPct)}`);

  row += 4;
  celda(`A${row}:M${row}`, 'OBSERVACIONES', { label: true });
  celda(`A${row + 1}:M${row + 3}`, observacionesTraslado(d), { left: true });
  ws.getCell(`A${row + 1}`).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

  row += 5;
  ws.getCell(`A${row}`).value = 'Elaboró: © Grupo Santacruz, 2026';
  ws.getCell(`A${row}`).font = { bold: true, size: 9 };
  ws.getCell(`A${row + 1}`).value = `Operario: ${operario.toUpperCase()} | ${ahora()}`;
  ws.getCell(`A${row + 1}`).font = { bold: true, size: 9 };
}
