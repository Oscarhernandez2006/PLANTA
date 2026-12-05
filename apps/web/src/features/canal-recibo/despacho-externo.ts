import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FilaDespachoExterno } from './api';

/** Despacho de canales de otro software (plantilla "infodespachocanalxfechaxcliente"). */
export interface DespachoExcel {
  titulo: string;
  pie: string;
  numeroDespacho: string;
  cliente: string;
  columnas: string[];
  /** Todas las celdas de cada fila de datos, ya formateadas para mostrar. */
  tabla: string[][];
  filas: FilaDespachoExterno[];
  totalKg: number;
  /** Si el peso usado fue el frío (cuando viene) o el caliente. */
  pesoUsado: 'frío' | 'caliente';
}

type Primitivo = string | number | Date | null;

const MAX_FILAS = 2000;

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

/** Valor "plano" de una celda de exceljs (fórmulas, texto enriquecido, hipervínculos). */
function plano(v: unknown): Primitivo {
  if (v == null) return null;
  if (typeof v === 'string' || typeof v === 'number' || v instanceof Date) return v;
  if (typeof v === 'boolean') return v ? 'SÍ' : 'NO';
  if (typeof v === 'object') {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown; error?: string };
    if ('result' in o) return plano(o.result);
    if (o.richText) return o.richText.map((t) => t.text).join('');
    if ('text' in o) return plano(o.text);
    if (o.error) return null;
  }
  return String(v);
}

const texto = (v: Primitivo) =>
  v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();

function numero(v: Primitivo): number | null {
  if (v == null || v instanceof Date) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = v.replace(/\s/g, '');
  if (!s) return null;
  // "1.234,5" (es-CO) o "1234.5".
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}

/** Fecha en YYYY-MM-DD desde una celda fecha, "YYYY-MM-DD…" o "DD/MM/YYYY". */
function fecha(v: Primitivo): string | undefined {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString().slice(0, 10);
  const s = texto(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return undefined;
}

function mostrar(v: Primitivo): string {
  if (typeof v === 'number') {
    // Órdenes, lotes y códigos son enteros: sin separador de miles.
    return Number.isInteger(v) ? String(v) : v.toLocaleString('es-CO', { maximumFractionDigits: 2 });
  }
  return texto(v);
}

/** Lee el Excel del despacho; lanza Error con un mensaje claro si no es la plantilla esperada. */
export async function leerDespachoExcel(buffer: ArrayBuffer): Promise<DespachoExcel> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new Error('No se pudo leer el archivo. Debe ser un Excel .xlsx.');
  }
  const ws = wb.worksheets.find((w) => w.rowCount > 0);
  if (!ws) throw new Error('El Excel está vacío.');

  const ancho = ws.columnCount;
  const fila = (r: number) =>
    Array.from({ length: ancho }, (_, c) => plano(ws.getRow(r).getCell(c + 1).value));

  // Encabezado: la fila que tiene la columna BARCODE (puede tener una segunda fila de subtítulos).
  let enc = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 15) && !enc; r++) {
    if (fila(r).some((v) => normalizar(texto(v)) === 'BARCODE')) enc = r;
  }
  if (!enc) throw new Error('El Excel no tiene la columna BARCODE: no es la plantilla del despacho de canales.');

  const h1 = fila(enc).map((v) => texto(v));
  const iBarcode = h1.findIndex((t) => normalizar(t) === 'BARCODE');
  const siguiente = fila(enc + 1).map((v) => texto(v));
  const conSubtitulo = normalizar(siguiente[iBarcode] ?? '') === 'BARCODE';
  const columnas = h1.map((t, i) => {
    const sub = conSubtitulo ? siguiente[i] : '';
    return sub && normalizar(sub) !== normalizar(t) ? `${t} ${sub}` : t;
  });
  const etiquetas = columnas.map(normalizar);
  const col = (pred: (e: string) => boolean) => etiquetas.findIndex(pred);

  const iOrden = col((e) => e.includes('ORDEN'));
  const iLote = col((e) => e === 'LOTE');
  const iBeneficio = col((e) => e.includes('BENEFICIO'));
  const iCodigo = col((e) => e === 'CODIGO');
  const iProducto = col((e) => e.includes('PRODUCTO'));
  const iCliente = col((e) => e === 'CLIENTE');
  const iCaliente = col((e) => e.startsWith('PESO') && e.includes('CALIENTE'));
  const iFrio = col((e) => e.startsWith('PESO') && e.includes('FRIO'));
  const iPeso = iCaliente >= 0 ? iCaliente : col((e) => e.startsWith('PESO'));
  if (iPeso < 0 && iFrio < 0) throw new Error('El Excel no tiene la columna de PESO.');

  // Se usan solo las columnas que tienen título.
  const visibles = columnas.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);

  const tabla: string[][] = [];
  const filas: FilaDespachoExterno[] = [];
  const errores: string[] = [];
  let usoFrio = false;
  let pie = '';
  for (let r = enc + (conSubtitulo ? 2 : 1); r <= ws.rowCount; r++) {
    const v = fila(r);
    const barcode = texto(v[iBarcode]).replace(/\s+/g, '').toUpperCase();
    if (!barcode) {
      const t = texto(v[0]);
      if (t && /elabor/i.test(t)) pie = t;
      continue;
    }
    const frio = iFrio >= 0 ? numero(v[iFrio]) : null;
    const caliente = iPeso >= 0 ? numero(v[iPeso]) : null;
    const peso = frio && frio > 0 ? frio : caliente;
    if (frio && frio > 0) usoFrio = true;
    if (!peso || peso <= 0) {
      errores.push(`Fila ${r} (${barcode}) no tiene peso.`);
      continue;
    }
    const opcional = (i: number) => (i >= 0 ? texto(v[i]) || undefined : undefined);
    filas.push({
      barcode,
      orden: opcional(iOrden),
      lote: opcional(iLote),
      identificacion: opcional(iCodigo),
      producto: opcional(iProducto)?.toUpperCase(),
      fechaBeneficio: iBeneficio >= 0 ? fecha(v[iBeneficio]) : undefined,
      pesoKg: Math.round(peso * 100) / 100,
    });
    tabla.push(visibles.map((i) => mostrar(v[i])));
  }

  const vistos = new Set<string>();
  for (const f of filas) {
    if (vistos.has(f.barcode)) errores.push(`El barcode ${f.barcode} está repetido.`);
    vistos.add(f.barcode);
  }
  if (!filas.length && !errores.length) errores.push('El Excel no trae canales.');
  if (filas.length > MAX_FILAS) errores.push(`El Excel trae más de ${MAX_FILAS} canales.`);
  if (errores.length) {
    const resto = errores.length > 5 ? ` (y ${errores.length - 5} más)` : '';
    throw new Error(`${errores.slice(0, 5).join(' ')}${resto}`);
  }

  const ordenes = [...new Set(filas.map((f) => f.orden).filter(Boolean))] as string[];
  const clientes =
    iCliente >= 0
      ? [...new Set(tabla.map((t) => t[visibles.indexOf(iCliente)]).filter(Boolean))]
      : [];
  const titulo = enc > 1 ? texto(fila(1)[0]) : '';

  return {
    titulo: titulo || 'DESPACHO DE CANALES',
    pie,
    numeroDespacho: ordenes.join(', ').slice(0, 60),
    cliente: clientes.join(', '),
    columnas: visibles.map((i) => columnas[i]),
    tabla,
    filas,
    totalKg: Math.round(filas.reduce((s, f) => s + f.pesoKg, 0) * 100) / 100,
    pesoUsado: usoFrio ? 'frío' : 'caliente',
  };
}

/** Vista previa en PDF del despacho, con las mismas columnas del Excel. */
export function despachoPdf(
  d: DespachoExcel,
  carga: { nombreArchivo: string; recibo: string; cava: number; bodega: string; operario: string },
): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 8;
  const ink: [number, number, number] = [31, 41, 55];
  const gris: [number, number, number] = [243, 244, 246];

  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(d.titulo, pageW / 2, margin + 4, { align: 'center' });
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  const ahora = new Date().toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
  doc.text(
    `Despacho No. ${d.numeroDespacho || '—'} · ${d.cliente || '—'} · Cargado a ${carga.recibo} · Cava ${carga.cava} · Bodega ${carga.bodega}`,
    pageW / 2,
    margin + 9,
    { align: 'center' },
  );

  const kg = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  autoTable(doc, {
    startY: margin + 12,
    margin: { left: margin, right: margin, bottom: 12 },
    theme: 'grid',
    styles: { fontSize: 6, cellPadding: 0.8, lineColor: ink, lineWidth: 0.15, textColor: [17, 17, 17], halign: 'center', valign: 'middle' },
    headStyles: { fillColor: gris, textColor: [17, 17, 17], fontStyle: 'bold' },
    head: [d.columnas],
    body: d.tabla,
    foot: [
      [
        {
          content: `TOTAL: ${d.filas.length} ${d.filas.length === 1 ? 'canal' : 'canales'} · ${kg(d.totalKg)} kg (peso ${d.pesoUsado})`,
          colSpan: d.columnas.length,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: gris, textColor: [17, 17, 17], fontSize: 7 },
        },
      ],
    ],
    showFoot: 'lastPage',
    didDrawPage: () => {
      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.text(d.pie || carga.nombreArchivo, margin, pageH - 5);
      doc.text(`SIGPRO · ${carga.operario.toUpperCase()} · ${ahora}`, pageW - margin, pageH - 5, { align: 'right' });
    },
  });
  return doc;
}

/** Base64 de un ArrayBuffer, por partes para no reventar la pila con archivos grandes. */
export function aBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
