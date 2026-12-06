import { api } from '@/lib/api';
import logoUrl from '@/assets/logo-santacruz.png';

type Pieza = {
  codigoProducto: string;
  nombrePieza: string;
  codigoBarras: string | null;
  pieza: number;
  tienda: string;
  canastillaId: string | null;
  canastilla: number | null;
  canastillaCodigo?: string | null;
  canastillaNetoKg?: number | null;
  canastillaTaraKg?: number | null;
  canastillaBrutoKg?: number | null;
  canastillaUnds?: number | null;
  canastillaCerrada?: boolean;
  etiquetadoPor: string;
  pesoKg: number;
  lote: string;
  vence: string | null;
};

interface OrdenDesposte {
  cliente: string;
  nit: string | null;
  piezas: Pieza[];
}

export function consolidarDesposte(piezas: Pieza[]) {
  const productos = new Map<string, { nombre: string; canastillas: Set<string>; piezas: number; peso: number }>();
  let total = 0;
  for (const pieza of piezas) {
    const fila = productos.get(pieza.codigoProducto) ?? { nombre: pieza.nombrePieza, canastillas: new Set<string>(), piezas: 0, peso: 0 };
    if (pieza.canastillaId) fila.canastillas.add(pieza.canastillaId);
    const gramos = Math.round(pieza.pesoKg * 1000);
    fila.piezas++;
    fila.peso += gramos;
    total += gramos;
    productos.set(pieza.codigoProducto, fila);
  }
  return [...productos].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([codigo, fila]) => ({
    codigo, nombre: fila.nombre, canastillas: fila.canastillas.size, piezas: fila.piezas,
    pesoKg: fila.peso / 1000, participacion: total ? fila.peso / total : 0,
  }));
}

export type ReporteDesposte = 'consolidado' | 'detalle' | 'cliente-tienda';

/**
 * Por cliente y tienda: una fila por canastilla (la etiqueta de cierre: a granel o la madre de los
 * paquetes al vacío). Los paquetes no se listan; van totalizados en su canastilla.
 */
function canastillasPorTienda(piezas: Pieza[]) {
  const filas = new Map<string, {
    tienda: string; codigoProducto: string; nombre: string; codigoBarras: string; unds: number;
    gramos: number; netoCierreKg: number | null; taraKg: number | null; brutoKg: number | null;
    lote: string; vence: string | null; estado: string;
  }>();
  for (const p of piezas) {
    const clave = p.canastillaId ?? `etiqueta:${p.codigoBarras}`;
    const f = filas.get(clave) ?? {
      tienda: p.tienda,
      codigoProducto: p.codigoProducto,
      nombre: p.nombrePieza,
      codigoBarras: (p.canastillaId ? p.canastillaCodigo : p.codigoBarras) ?? '',
      unds: 0,
      gramos: 0,
      netoCierreKg: p.canastillaCerrada ? (p.canastillaNetoKg ?? null) : null,
      taraKg: p.canastillaTaraKg ?? null,
      brutoKg: p.canastillaBrutoKg ?? null,
      lote: p.lote,
      vence: p.vence,
      estado: !p.canastillaId ? 'Sin canastilla' : p.canastillaCerrada ? 'Cerrada' : 'Abierta',
    };
    f.unds++;
    f.gramos += Math.round(p.pesoKg * 1000);
    if (p.vence && (!f.vence || p.vence < f.vence)) f.vence = p.vence;
    filas.set(clave, f);
  }
  return [...filas.values()]
    .map((f) => {
      const pesoKg = f.netoCierreKg ?? f.gramos / 1000;
      const brutoKg = f.brutoKg ?? (f.taraKg != null ? Math.round((pesoKg + f.taraKg) * 100) / 100 : null);
      return { ...f, pesoKg, brutoKg };
    })
    .sort((a, b) =>
      a.tienda.localeCompare(b.tienda, 'es', { numeric: true }) ||
      a.codigoProducto.localeCompare(b.codigoProducto, 'es', { numeric: true }) ||
      a.codigoBarras.localeCompare(b.codigoBarras, 'es', { numeric: true }));
}
export const NOMBRE_REPORTE: Record<ReporteDesposte, string> = {
  consolidado: 'Consolidado por producto',
  detalle: 'Detallado por pieza',
  'cliente-tienda': 'Detallado por cliente y tienda',
};

export async function descargarReporteDesposte(opNumber: number, tipo: ReporteDesposte) {
  const [{ data }, { default: ExcelJS }, logo] = await Promise.all([
    api.get<OrdenDesposte>(`/informes/desposte/${opNumber}/piezas`), import('exceljs'), fetch(logoUrl),
  ]);
  if (!data.piezas.length) throw new Error('Esta orden no tiene piezas activas para exportar.');
  if (!logo.ok) throw new Error('No se pudo cargar el logo para el reporte.');
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet(
    tipo === 'consolidado' ? 'Por producto' : tipo === 'cliente-tienda' ? 'Por canastilla' : 'Por pieza',
  );
  const detalle = ['Código de producto', 'Código de barras', 'Nombre de la pieza', 'N.º de pieza', 'Canastilla', 'Etiquetado por', 'Peso neto (kg)', 'Lote', 'Vencimiento'];
  const columnas = tipo === 'consolidado'
    ? ['Código de producto', 'Producto', 'Canastillas', 'Piezas', 'Peso neto (kg)', 'Participación por peso']
    : tipo === 'cliente-tienda'
      ? ['Cliente', 'Tienda de destino', 'Código de producto', 'Código de barras canastilla', 'Producto', 'N.º de piezas (paquetes)', 'Tara canastilla (kg)', 'Peso bruto (kg)', 'Peso neto (kg)', 'Lote', 'Vencimiento', 'Estado']
      : detalle;
  const logoId = libro.addImage({ buffer: await logo.arrayBuffer(), extension: 'png' });
  hoja.addImage(logoId, { tl: { col: 0, row: 0 }, ext: { width: 140, height: 55 } });
  hoja.mergeCells(1, 3, 1, columnas.length);
  hoja.getCell('C1').value = `${NOMBRE_REPORTE[tipo]} · OP${opNumber}`;
  hoja.getCell('C1').font = { bold: true, size: 14, color: { argb: 'FF0E6B5C' } };
  hoja.mergeCells(2, 3, 2, columnas.length);
  hoja.getCell('C2').value = `Cliente: ${data.cliente}${data.nit ? ` · NIT ${data.nit}` : ''}`;
  hoja.mergeCells(3, 3, 3, columnas.length);
  hoja.getCell('C3').value = `Generado: ${new Date().toLocaleString('es-CO')}`;
  hoja.getRow(4).height = 10;
  const cabecera = hoja.addRow(columnas);
  cabecera.height = 24;
  cabecera.alignment = { vertical: 'middle' };
  cabecera.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  cabecera.eachCell((celda, i) => {
    hoja.getColumn(i).width = Math.max(19, celda.text.length + 3);
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B5C' } };
  });
  if (tipo === 'consolidado') {
    hoja.getColumn(2).width = 38;
    for (const f of consolidarDesposte(data.piezas)) {
      hoja.addRow([f.codigo, f.nombre, f.canastillas, f.piezas, f.pesoKg, f.participacion]).getCell(6).numFmt = '0.00%';
    }
    const totalPeso = data.piezas.reduce((suma, p) => suma + Math.round(p.pesoKg * 1000), 0) / 1000;
    const canastillas = new Set(data.piezas.flatMap((p) => p.canastillaId ? [p.canastillaId] : []));
    const total = hoja.addRow(['TOTAL', '', canastillas.size, data.piezas.length, totalPeso, totalPeso ? 1 : 0]);
    total.font = { bold: true, color: { argb: 'FF0E6B5C' } };
    total.getCell(6).numFmt = '0.00%';
  } else if (tipo === 'cliente-tienda') {
    hoja.getColumn(5).width = 38;
    const filas = canastillasPorTienda(data.piezas);
    for (const f of filas) {
      hoja.addRow([
        data.cliente, f.tienda, f.codigoProducto, f.codigoBarras, f.nombre, f.unds,
        f.taraKg, f.brutoKg, f.pesoKg, f.lote, f.vence, f.estado,
      ]);
    }
    const suma = (v: (f: (typeof filas)[number]) => number | null) =>
      Math.round(filas.reduce((s, f) => s + (v(f) ?? 0) * 1000, 0)) / 1000;
    const total = hoja.addRow([
      'TOTAL', `${filas.length} canastilla${filas.length === 1 ? '' : 's'}`, '', '', '',
      filas.reduce((s, f) => s + f.unds, 0),
      suma((f) => f.taraKg),
      suma((f) => f.brutoKg),
      suma((f) => f.pesoKg),
    ]);
    total.font = { bold: true, color: { argb: 'FF0E6B5C' } };
    hoja.autoFilter = { from: { row: cabecera.number, column: 1 }, to: { row: cabecera.number, column: columnas.length } };
  } else {
    hoja.getColumn(3).width = 38;
    const ordenadas = [...data.piezas].sort((a, b) =>
      a.codigoProducto.localeCompare(b.codigoProducto, 'es', { numeric: true }) || a.pieza - b.pieza);
    for (const p of ordenadas) {
      hoja.addRow([
        p.codigoProducto, p.codigoBarras, p.nombrePieza, p.pieza, p.canastilla, p.etiquetadoPor, p.pesoKg, p.lote, p.vence,
      ]);
    }
    hoja.autoFilter = { from: { row: cabecera.number, column: 1 }, to: { row: cabecera.number, column: columnas.length } };
  }
  hoja.views = [{ state: 'frozen', ySplit: cabecera.number }];
  const buffer = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `desposte-OP${opNumber}-${tipo}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
