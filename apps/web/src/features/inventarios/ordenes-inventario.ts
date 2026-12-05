import { codigoBarras } from '../canal-caliente/canal-presinto-print';
import { formatOB } from '../registrar/orden-beneficio-api';
import { formatOD } from '../registrar/orden-despacho-api';
import { formatOP } from '../registrar/orden-produccion-api';
import { formatOC } from '../registrar/orden-acondicionamiento-api';
import { formatDC } from '../registrar/despacho-canales-api';
import { formatOT } from '../registrar/orden-traslado-api';
import type { BodegaDetalle } from './api';

// Agrupación y textos compartidos entre las tablas de inventario y su exportación a Excel.

export type Canal = BodegaDetalle['canales'][number];
export type Producto = BodegaDetalle['productos'][number];

export const PIEZA: Record<Canal['pieza'], string> = { canal: 'CANAL', cizq: 'CIZQ', cder: 'CDER' };
export const ORDEN_PIEZA: Record<Canal['pieza'], number> = { canal: 0, cizq: 1, cder: 2 };

/** En una orden activa (OD a proceso o DC sin cerrar): sigue en planta pero ya está asignada. */
export const canalEnOrden = (c: Canal) =>
  !!((c.enOrden && !c.enOrden.cerrada) || (c.enDespacho && !c.enDespacho.cerrada));
export const canalDespachada = (c: Canal) => !!c.enDespacho?.cerrada;
export const canalProcesada = (c: Canal) => !!c.enOrden?.cerrada;
export const barcodeDe = (c: Canal) =>
  c.recibo
    ? (c.recibo.barcodeExterno ?? `RC${c.recibo.receiptNumber}-${String(c.recibo.codigo).padStart(2, '0')}`)
    : c.canalTipo
      ? codigoBarras({ lote: c.reference, turno: c.turno ?? c.sequence, canalTipo: c.canalTipo, pieza: c.pieza })
      : '';
export const productoLibre = (p: Producto) => !p.despachoDc && !p.transformadoOc && !p.trasladoOt;

/** Desde este número de días en cava la canal se marca en rojo (igual que el semáforo de la API). */
export const DIAS_CANAL_ROJO = 5;

/** Días completos que la canal lleva en cava; null si ya salió (despachada o procesada). */
export function diasCanal(c: Canal, ahora = Date.now()) {
  if (canalDespachada(c) || canalProcesada(c) || !c.ingresoAt) return null;
  return Math.max(0, Math.floor((ahora - Date.parse(c.ingresoAt)) / 86_400_000));
}

/** Colorea una celda de Excel con los días en cava: rojo desde 5, amarillo en 4, verde antes. */
export function pintarDias(cell: { fill: unknown; font: unknown }, dias: number | null) {
  if (dias == null) return;
  const [fondo, letra] =
    dias >= DIAS_CANAL_ROJO ? ['FFDC2626', 'FFFFFFFF'] : dias === DIAS_CANAL_ROJO - 1 ? ['FFFEF3C7', 'FF92400E'] : ['FFD1FAE5', 'FF065F46'];
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fondo } };
  cell.font = { bold: true, color: { argb: letra } };
}

export interface OrdenProductos {
  key: string;
  titulo: string;
  date: string;
  productos: Producto[];
}

export interface OrdenCanales {
  key: string;
  titulo: string;
  date: string;
  canales: Canal[];
}

export function agruparOrdenesProductos(productos: Producto[]): OrdenProductos[] {
  const m = new Map<string, OrdenProductos>();
  for (const p of productos) {
    const [key, titulo] = p.rpNumber
      ? [`rp|${p.rpNumber}`, `Recibo en posta RP${p.rpNumber}`]
      : p.ocNumber
        ? [`oc|${p.ocNumber}`, `Orden de acondicionamiento ${formatOC(p.ocNumber)}${p.origenOt ? ` ← ${formatOT(p.origenOt)}` : ''}`]
        : p.opNumber
          ? [`op|${p.opNumber}`, `Orden de producción ${formatOP(p.opNumber)}`]
          : ['sin', 'Productos sin orden'];
    const o = m.get(key) ?? { key, titulo, date: p.fechaEmpaque, productos: [] };
    o.productos.push(p);
    if (p.fechaEmpaque > o.date) o.date = p.fechaEmpaque;
    m.set(key, o);
  }
  for (const o of m.values())
    o.productos.sort(
      (x, y) => x.productoCodigo.localeCompare(y.productoCodigo, 'es', { numeric: true }) || (x.codigo ?? '').localeCompare(y.codigo ?? ''),
    );
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function agruparOrdenesCanales(canales: Canal[]): OrdenCanales[] {
  const m = new Map<string, OrdenCanales>();
  for (const c of canales) {
    const [key, titulo] = c.recibo
      ? [`rc|${c.recibo.receiptNumber}`, `Recibo de canales RC${c.recibo.receiptNumber}`]
      : [`ob|${c.reference}`, `Orden de beneficio ${formatOB(c.reference)}`];
    const o = m.get(key) ?? { key, titulo, date: c.date, canales: [] };
    o.canales.push(c);
    if (c.date > o.date) o.date = c.date;
    m.set(key, o);
  }
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date) || b.titulo.localeCompare(a.titulo));
}

/** Código corto de la orden (OP…, OC…, RP…, OB…, RC…) a partir de la clave de agrupación. */
export function codigoOrden(key: string) {
  const [tipo, n] = key.split('|');
  const num = Number(n);
  if (tipo === 'op') return formatOP(num);
  if (tipo === 'oc') return formatOC(num);
  if (tipo === 'ob') return formatOB(num);
  if (tipo === 'rp') return `RP${n}`;
  if (tipo === 'rc') return `RC${n}`;
  return 'SIN ORDEN';
}

/** Mismo orden de filas que la tabla de canales. */
export const ordenarCanales = (lista: Canal[]) =>
  [...lista].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.reference - b.reference ||
      a.sequence - b.sequence ||
      ORDEN_PIEZA[a.pieza] - ORDEN_PIEZA[b.pieza],
  );

const fechaCorta = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

export function estadoEtiquetaTexto(e: Producto) {
  if (e.despachoCerrado)
    return `DESPACHADO · ${formatDC(e.despachoDc!)}${e.despachoCerradoAt ? ` ${fechaCorta(e.despachoCerradoAt)}` : ''}`;
  if (e.transformadoOc) return `TRANSFORMADO · ${formatOC(e.transformadoOc)}`;
  if (e.despachoDc) return `EN DESPACHO · ${formatDC(e.despachoDc)}`;
  if (e.trasladoOt) return `EN PROCESO · ${formatOT(e.trasladoOt)}`;
  return 'DISPONIBLE';
}

export function estadoCanalTexto(c: Canal) {
  const ops = c.enOrden?.opNumbers.length ? c.enOrden.opNumbers.map(formatOP).join(', ') : '';
  if (c.enOrden?.cerrada) return `PROCESADA · ${formatOD(c.enOrden.odNumber)}${ops ? ` ${ops}` : ''}`;
  if (c.enOrden) return `${formatOD(c.enOrden.odNumber)}${ops ? ` ${ops} · EN PROCESO` : ''}`;
  if (c.enDespacho?.cerrada)
    return `DESPACHADA · ${formatDC(c.enDespacho.dcNumber)} ${c.enDespacho.tipo === 'caliente' ? 'CALIENTE' : 'FRÍO'}`;
  if (c.enDespacho) return `${formatDC(c.enDespacho.dcNumber)} DESPACHO ${c.enDespacho.tipo === 'caliente' ? 'CALIENTE' : 'FRÍO'}`;
  return 'DISPONIBLE';
}
