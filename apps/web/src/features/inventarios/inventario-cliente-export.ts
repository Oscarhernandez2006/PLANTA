import { formatOB } from '../registrar/orden-beneficio-api';
import type { BodegaDetalle } from './api';
import {
  agruparOrdenesCanales,
  agruparOrdenesProductos,
  barcodeDe,
  canalDespachada,
  canalEnOrden,
  canalProcesada,
  diasCanal,
  estadoCanalTexto,
  estadoEtiquetaTexto,
  ordenarCanales,
  PIEZA,
  pintarDias,
  productoLibre,
  type Canal,
  type Producto,
} from './ordenes-inventario';
import { fecha } from './semaforo-ui';

type Subproducto = BodegaDetalle['subproductos'][number];
type Celda = string | number | null;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Inventario del cliente en Excel con las mismas órdenes, columnas y estados que se ven en el módulo. */
export async function descargarInventarioClienteExcel(d: {
  cliente: string;
  nit: string | null;
  bodega: string;
  productos: Producto[];
  canales: Canal[];
  subproductos: Subproducto[];
}) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const titulo = `INVENTARIO ${d.cliente}${d.nit ? ` · NIT ${d.nit}` : ''} · ${d.bodega}`;
  const generado = `Generado ${new Date().toLocaleString('es-CO')}`;

  const hoja = (nombre: string, columnas: { header: string; width: number; kg?: boolean }[], filas: Celda[][], total?: Celda[]) => {
    const ws = wb.addWorksheet(nombre);
    ws.addRow([titulo]).font = { bold: true, size: 12 };
    ws.addRow([generado]).font = { size: 9, italic: true };
    ws.addRow([]);
    const head = ws.addRow(columnas.map((c) => c.header));
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E6B5C' } };
    });
    columnas.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.width;
      if (c.kg) ws.getColumn(i + 1).numFmt = '#,##0.00';
    });
    for (const f of filas) ws.addRow(f);
    if (total) ws.addRow(total).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 4 }];
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: columnas.length } };
    return ws;
  };

  // Productos: lista de órdenes (como las tarjetas) y el 1 a 1 de cada orden.
  const ordenesP = agruparOrdenesProductos(d.productos);
  const stockP = (l: Producto[]) => l.filter((e) => !e.despachoCerrado);
  hoja(
    'Órdenes productos',
    [
      { header: 'Orden', width: 46 },
      { header: 'Último empaque', width: 15 },
      { header: 'Referencias', width: 12 },
      { header: 'Unidades', width: 10 },
      { header: 'Kg', width: 12, kg: true },
      { header: 'Disponibles', width: 12 },
      { header: 'En proceso / despacho', width: 20 },
      { header: 'Despachadas', width: 12 },
    ],
    ordenesP.map((o) => {
      const stock = stockP(o.productos);
      const libres = stock.filter(productoLibre).length;
      return [
        o.titulo.toUpperCase(),
        fecha(o.date),
        new Set(o.productos.map((e) => e.productoCodigo)).size,
        stock.length,
        r2(stock.reduce((s, e) => s + e.netoKg, 0)),
        libres,
        stock.length - libres - stock.filter((e) => e.transformadoOc).length,
        o.productos.length - stock.length,
      ];
    }),
    ['TOTAL', '', '', stockP(d.productos).length, r2(stockP(d.productos).reduce((s, e) => s + e.netoKg, 0))],
  );
  hoja(
    'Productos 1 a 1',
    [
      { header: 'Orden', width: 46 },
      { header: 'Código de barras', width: 24 },
      { header: 'Código', width: 10 },
      { header: 'Producto', width: 36 },
      { header: 'Tienda', width: 28 },
      { header: 'Kg', width: 10, kg: true },
      { header: 'Conservación', width: 16 },
      { header: 'Empaque', width: 12 },
      { header: 'Vence', width: 12 },
      { header: 'Estado', width: 34 },
    ],
    ordenesP.flatMap((o) =>
      o.productos.map((e) => [
        o.titulo.toUpperCase(),
        e.codigo ?? '',
        e.productoCodigo,
        e.productoNombre.toUpperCase(),
        (e.tiendaCodigo ? `${e.tiendaCodigo} - ${e.tienda}` : e.tienda ?? '').toUpperCase(),
        e.netoKg,
        (e.conservacion || '').toUpperCase(),
        fecha(e.fechaEmpaque),
        fecha(e.fechaVencimiento),
        estadoEtiquetaTexto(e),
      ]),
    ),
    ['TOTAL', `${stockP(d.productos).length} und`, '', '', '', r2(stockP(d.productos).reduce((s, e) => s + e.netoKg, 0))],
  );

  // Canales: lista de órdenes (OB / RC) y el 1 a 1 de cada orden.
  const ordenesC = agruparOrdenesCanales(d.canales);
  const planta = (l: Canal[]) => l.filter((c) => !canalDespachada(c) && !canalProcesada(c));
  const diasOrden = (l: Canal[]) => l.reduce<number | null>((m, c) => {
    const dc = diasCanal(c);
    return dc != null && (m == null || dc > m) ? dc : m;
  }, null);
  const wsOrdenesC = hoja(
    'Órdenes canales',
    [
      { header: 'Orden', width: 34 },
      { header: 'Fecha', width: 12 },
      { header: 'Animales / canales', width: 18 },
      { header: 'Piezas', width: 10 },
      { header: 'Kg', width: 12, kg: true },
      { header: 'Promedio (kg)', width: 14, kg: true },
      { header: 'Días en cava (máx)', width: 18 },
      { header: 'Disponibles', width: 12 },
      { header: 'En orden', width: 10 },
      { header: 'Despachadas / procesadas', width: 24 },
    ],
    ordenesC.map((o) => {
      const p = planta(o.canales);
      const enOrden = p.filter(canalEnOrden).length;
      const animales = new Set(o.canales.map((c) => (c.recibo ? c.id : `${c.reference}|${c.sequence}`))).size;
      return [
        o.titulo.toUpperCase(),
        fecha(o.date),
        animales,
        p.length,
        r2(p.reduce((s, c) => s + c.pesoKg, 0)),
        p.length ? r2(p.reduce((s, c) => s + c.pesoKg, 0) / p.length) : 0,
        diasOrden(p),
        p.length - enOrden,
        enOrden,
        o.canales.length - p.length,
      ];
    }),
    [
      'TOTAL', '', '', planta(d.canales).length, r2(planta(d.canales).reduce((s, c) => s + c.pesoKg, 0)),
      planta(d.canales).length ? r2(planta(d.canales).reduce((s, c) => s + c.pesoKg, 0) / planta(d.canales).length) : 0,
    ],
  );
  ordenesC.forEach((o, i) => pintarDias(wsOrdenesC.getRow(5 + i).getCell(7), diasOrden(planta(o.canales))));
  const canales1a1 = ordenesC.flatMap((o) => ordenarCanales(o.canales));
  const wsCanales = hoja(
    'Canales 1 a 1',
    [
      { header: 'Orden', width: 12 },
      { header: 'Turno', width: 8 },
      { header: 'Barcode', width: 22 },
      { header: 'Fecha', width: 12 },
      { header: 'Días en cava', width: 12 },
      { header: 'Tipo', width: 14 },
      { header: 'Pieza', width: 8 },
      { header: 'Cava', width: 14 },
      { header: 'Estado', width: 34 },
      { header: 'Destino', width: 24 },
      { header: 'Caliente (kg)', width: 13, kg: true },
    ],
    canales1a1.map((c) => [
        c.recibo ? `RC${c.recibo.receiptNumber}` : formatOB(c.reference),
        c.turno ?? '',
        barcodeDe(c),
        fecha(c.date),
        diasCanal(c),
        c.recibo ? 'RECIBIDA' : (c.canalAnimalTipo ?? '').toUpperCase(),
        PIEZA[c.pieza],
        (c.cava ?? '').toUpperCase(),
        estadoCanalTexto(c),
        c.destino || '',
        c.pesoKg,
      ]),
    ['TOTAL', '', `${d.canales.length} canal(es)`, '', '', '', '', '', '', '', r2(d.canales.reduce((s, c) => s + c.pesoKg, 0))],
  );
  canales1a1.forEach((c, i) => pintarDias(wsCanales.getRow(5 + i).getCell(5), diasCanal(c)));

  if (d.subproductos.length)
    hoja(
      'Subproductos',
      [
        { header: 'Código', width: 10 },
        { header: 'Producto', width: 30 },
        { header: 'Cava', width: 10 },
        { header: 'Cantidad', width: 10 },
        { header: 'Kg', width: 10, kg: true },
        { header: 'Orden', width: 10 },
      ],
      d.subproductos.map((s) => [s.codigo, s.label, s.cava ?? '', s.cantidad, s.pesoKg, `OB${s.reference}`]),
    );

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `inventario-${d.cliente.replace(/[^\w]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
