import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Beef,
  Boxes,
  Building2,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Inbox,
  LoaderCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatOB } from '../registrar/orden-beneficio-api';
import { formatOD } from '../registrar/orden-despacho-api';
import { formatOP } from '../registrar/orden-produccion-api';
import { formatOC } from '../registrar/orden-acondicionamiento-api';
import { formatDC } from '../registrar/despacho-canales-api';
import { formatOT } from '../registrar/orden-traslado-api';
import { fecha, kg } from './BodegasTab';
import { DIAS_VENCE, diasVence, SemaforoPill, semaforoGeneral, VenceChip } from './semaforo-ui';
import { FiltroSelect } from './FiltroSelect';
import { TrazabilidadCanalDialog } from './TrazabilidadCanalDialog';
import { TrazabilidadEtiquetaDialog } from './TrazabilidadEtiquetaDialog';
import { TrazabilidadReciboDialog } from './TrazabilidadReciboDialog';
import { fechaHora } from './trazabilidad-ui';
import { descargarInventarioClienteExcel } from './inventario-cliente-export';
import { descargarReporteInventario } from './inventario-reporte-export';
import {
  agruparOrdenesCanales,
  agruparOrdenesProductos,
  barcodeDe,
  canalDespachada,
  canalEnOrden,
  canalProcesada,
  DIAS_CANAL_ROJO,
  diasCanal,
  ordenarCanales,
  PIEZA,
  productoLibre,
  type Canal,
  type OrdenProductos,
  type Producto,
} from './ordenes-inventario';
import { DescargasDesposte } from '../informes/DescargasDesposte';
import {
  useBodegasDetalle,
  useBodegasInventario,
  useEtiquetasEliminadas,
  useResumenInventario,
  type BodegaDetalle,
  type BodegaResumen,
  type CavaSubproductoCategoria,
  type DestinoProducto,
  type Semaforo,
} from './api';

type Subproducto = BodegaDetalle['subproductos'][number];

// Módulo de subproductos en pruebas: se muestra como "Próximamente" sin datos.
const SUBPRODUCTOS_ACTIVO = false;

interface ClienteResumen {
  id: string;
  nombre: string;
  nit: string | null;
  bodegas: BodegaResumen[];
  canales: number;
  canalesKg: number;
  productos: number;
  productosKg: number;
  conInventario?: boolean;
}

const CATEGORIA: Record<CavaSubproductoCategoria, { label: string; orden: number }> = {
  viscera_roja: { label: 'Vísceras rojas', orden: 0 },
  viscera_blanca: { label: 'Vísceras blancas', orden: 1 },
  retoma: { label: 'Retomas', orden: 2 },
  cabeza_patas: { label: 'Retomas', orden: 2 },
};

const kg0 = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 0 });

const cavaSubproducto = (cava: string | null) =>
  !cava ? '—' : cava === '3' ? 'SUBPRODUCTO DESPACHO' : `SUBPRODUCTO ${cava}`;

const estadoCanal = (c: Canal) =>
  canalDespachada(c) ? 'despachada' : canalProcesada(c) ? 'procesada' : canalEnOrden(c) ? 'orden' : 'libre';
const productoFuera = (p: Producto) => !!p.transformadoOc || p.despachoCerrado;

function LotesAntiguos({ etiquetas }: { etiquetas: Producto[] }) {
  const lotes = new Map<number, number>();
  const ahora = Date.now();
  for (const p of etiquetas) {
    if (productoFuera(p) || !p.opNumber || !p.desposteCerradoAt) continue;
    const dias = (ahora - new Date(p.desposteCerradoAt).getTime()) / 86_400_000;
    if (dias > 5) lotes.set(p.opNumber, Math.floor(dias));
  }
  if (!lotes.size) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {[...lotes].map(([op, dias]) => (
        <Chip key={op} className="bg-amber-100 text-amber-800">
          {formatOP(op)} · más de {dias} días en planta
        </Chip>
      ))}
    </div>
  );
}

function Vacio({ text }: { text: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center text-muted-foreground">
      <Inbox className="size-8" />
      <p className="max-w-xs text-sm">{text}</p>
    </div>
  );
}

function Kpi({
  icon: Icon,
  titulo,
  valor,
  sub,
  alerta,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  titulo: string;
  valor: string;
  sub?: string;
  alerta?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-3 py-1.5', alerta ? 'border-red-200' : 'border-border')}>
      <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className={cn('size-3.5 shrink-0', alerta ? 'text-red-600' : 'text-primary')} />
        <span className="truncate">{titulo}</span>
        <span className={cn('ml-auto text-base font-bold normal-case tracking-normal tabular-nums text-foreground', alerta && 'text-red-600')}>{valor}</span>
      </div>
      {(sub || children) && (
        <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
          {sub && <span className="truncate">{sub}</span>}
          {children}
        </div>
      )}
    </div>
  );
}

function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', className)}>{children}</span>;
}

/** Inventario por cliente: lista a la izquierda y el inventario del cliente elegido a la derecha. */
export function ClientesView({ destino = null }: { destino?: DestinoProducto | null }) {
  const bodegas = useBodegasInventario();
  const resumen = useResumenInventario();
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [verTodo, setVerTodo] = useState(false);

  const clientes = useMemo(() => {
    const m = new Map<string, ClienteResumen>();
    for (const b of bodegas.data ?? []) {
      const total =
        b.canales +
        b.productos +
        (SUBPRODUCTOS_ACTIVO ? b.subproductos : 0) +
        (verTodo ? b.canalesDespachadas + b.canalesProcesadas + b.productosDespachados + b.enOrden : 0);
      const c = m.get(b.clienteId) ?? {
        id: b.clienteId,
        nombre: b.cliente,
        nit: b.clienteNit,
        bodegas: [],
        canales: 0,
        canalesKg: 0,
        productos: 0,
        productosKg: 0,
      };
      c.bodegas.push(b);
      c.canales += b.canales;
      c.canalesKg += b.canalesKg;
      c.productos += b.productos;
      c.productosKg += b.productosKg;
      // Todas las bodegas del cliente se pueden elegir; la de inventario se marca con su total.
      if (total) c.conInventario = true;
      m.set(b.clienteId, c);
    }
    return [...m.values()].filter((c) => c.conInventario).sort((a, b) => b.canalesKg + b.productosKg - (a.canalesKg + a.productosKg));
  }, [bodegas.data, verTodo]);

  const extra = useMemo(() => {
    const r = resumen.data;
    const m = new Map<string, { subKg: number; porVencer: number; canalesViejas: number; semaforo: Semaforo | null }>();
    for (const c of r?.clientes ?? [])
      m.set(c.cliente, { subKg: SUBPRODUCTOS_ACTIVO ? c.subproductosKg : 0, porVencer: 0, canalesViejas: 0, semaforo: c.semaforo });
    for (const p of r?.alertas.productosPorVencer ?? []) {
      const e = m.get(p.cliente);
      if (e) e.porVencer += p.unds;
    }
    for (const a of r?.alertas.canalesAntiguas ?? []) {
      const e = m.get(a.cliente);
      if (e) e.canalesViejas += 1;
    }
    return m;
  }, [resumen.data]);

  const q = busqueda.trim().toUpperCase();
  // Un código de barras se busca dentro del inventario de todas las bodegas.
  const codigoQ = busqueda.replace(/\s/g, '').toUpperCase();
  const porCodigo = codigoQ.length >= 4 && /\d/.test(codigoQ);
  const listaBodegas = bodegas.data ?? [];
  const detalles = useBodegasDetalle(porCodigo ? listaBodegas.map((b) => b.id) : []);
  const buscandoCodigo = detalles.some((r) => r.isLoading);
  const conCodigo = useMemo(() => {
    const s = new Set<string>();
    if (!porCodigo) return s;
    detalles.forEach((r, i) => {
      const d = r.data;
      if (!d) return;
      if (
        d.productos.some((p) => (verTodo || !p.despachoCerrado) && (p.codigo ?? '').toUpperCase().includes(codigoQ)) ||
        d.canales.some((c) => barcodeDe(c).toUpperCase().includes(codigoQ))
      )
        s.add(listaBodegas[i].clienteId);
    });
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porCodigo, codigoQ, verTodo, detalles.map((r) => r.dataUpdatedAt).join('|')]);
  const visibles = clientes.filter(
    (c) => !q || c.nombre.toUpperCase().includes(q) || (c.nit ?? '').includes(q) || conCodigo.has(c.id),
  );
  const bodegasDestino = destino
    ? listaBodegas.filter((b) => destino.bodegaId
      ? b.id === destino.bodegaId
      : b.cliente === destino.cliente && b.nombre === destino.bodega)
    : [];
  const bodegaDestino = bodegasDestino.length === 1 ? bodegasDestino[0] : null;
  const cliente = clienteId
    ? clientes.find((c) => c.id === clienteId) ?? null
    : destino
      ? clientes.find((c) => c.bodegas.some((b) => b.id === bodegaDestino?.id)) ?? null
      : visibles[0] ?? null;
  const buscarEnCliente = cliente && conCodigo.has(cliente.id) ? codigoQ : '';
  const maxKg = Math.max(1, ...clientes.map((c) => c.canalesKg + c.productosKg + (extra.get(c.nombre)?.subKg ?? 0)));

  if (bodegas.isLoading)
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <LoaderCircle className="size-6 animate-spin" />
      </div>
    );

  return (
    <div className="grid gap-2 lg:h-full lg:min-h-0 lg:grid-cols-[19rem_minmax(0,1fr)]">
      {/* Clientes */}
      <section className="flex min-h-0 flex-col rounded-xl border border-border bg-card shadow-sm">
        <div className="space-y-2 border-b border-border p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-10 pl-9"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar cliente, NIT o barcode"
            />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {buscandoCodigo && <LoaderCircle className="size-3 animate-spin" />}
              {visibles.length} cliente(s) con inventario
            </span>
            <label className="flex cursor-pointer items-center gap-1.5" title="Incluir canales procesadas/despachadas y productos transformados/despachados">
              <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={verTodo} onChange={(e) => setVerTodo(e.target.checked)} />
              Ver histórico
            </label>
          </div>
        </div>
        {!visibles.length ? (
          <Vacio text={clientes.length ? 'No hay clientes que coincidan.' : 'Ningún cliente tiene inventario en planta.'} />
        ) : (
          <ul className="scrollbar-app max-h-80 min-h-0 flex-1 space-y-1.5 overflow-auto p-2 lg:max-h-none">
            {visibles.map((c) => {
              const e = extra.get(c.nombre);
              const subKg = e?.subKg ?? 0;
              const total = c.canalesKg + c.productosKg + subKg;
              const sel = cliente?.id === c.id;
              const pct = (n: number) => `${(n / maxKg) * 100}%`;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setClienteId(c.id)}
                    className={cn(
                      'flex w-full flex-col gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors',
                      sel ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-transparent hover:bg-muted/60',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold uppercase">{c.nombre}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.nit ? `NIT ${c.nit}` : 'Sin NIT'} ·{' '}
                          {c.bodegas.length === 1 ? `Bodega ${c.bodegas[0].code}` : `${c.bodegas.length} bodegas`}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-sm font-bold tabular-nums">{kg0(total)} kg</span>
                        <SemaforoPill estado={e?.semaforo ?? null} />
                      </div>
                    </div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-muted" title={`Canal ${kg0(c.canalesKg)} · Producto ${kg0(c.productosKg)} · Subproducto ${kg0(subKg)} kg`}>
                      <div className="bg-primary" style={{ width: pct(c.canalesKg) }} />
                      <div className="bg-teal-400" style={{ width: pct(c.productosKg) }} />
                      <div className="bg-orange-400" style={{ width: pct(subKg) }} />
                    </div>
                    {(!!e?.porVencer || !!e?.canalesViejas) && (
                      <div className="flex flex-wrap gap-1">
                        {!!e?.porVencer && <Chip className="bg-amber-100 text-amber-800">{e.porVencer} por vencer</Chip>}
                        {!!e?.canalesViejas && <Chip className="bg-red-100 text-red-700">{e.canalesViejas} canales +días</Chip>}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-center gap-3 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-primary" />Canal</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-teal-400" />Producto</span>
          {SUBPRODUCTOS_ACTIVO && (
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-orange-400" />Subproducto</span>
          )}
        </div>
      </section>

      {/* Inventario del cliente */}
      {cliente ? (
        <DetalleCliente
          key={`${cliente.id}|${buscarEnCliente}`}
          cliente={cliente}
          verTodo={verTodo}
          buscar={buscarEnCliente}
          destino={!clienteId && destino && bodegaDestino ? { ...destino, bodegaId: bodegaDestino.id } : null}
        />
      ) : (
        <section className="rounded-xl border border-dashed border-border">
          <Vacio
            text={bodegas.isError
              ? 'No se pudo cargar el inventario de clientes. Actualiza la página.'
              : destino && !clienteId
                ? bodegasDestino.length > 1
                  ? 'No se pudo identificar una única bodega para esta alerta. Elegí un cliente o actualiza el tablero.'
                  : 'La bodega de esta alerta ya no está disponible en inventario. Elegí otro cliente o actualiza el tablero.'
                : 'Elegí un cliente para ver su inventario.'}
          />
        </section>
      )}
    </div>
  );
}

type TabDetalle = 'productos' | 'canales' | 'subproductos';

function DetalleCliente({ cliente, verTodo, buscar, destino }: { cliente: ClienteResumen; verTodo: boolean; buscar: string; destino: DestinoProducto | null }) {
  const [productoInicial, setProductoInicial] = useState(destino);
  const [bodegaId, setBodegaId] = useState<string>(destino?.bodegaId ?? 'todas');
  const ids = bodegaId === 'todas' ? cliente.bodegas.map((b) => b.id) : [bodegaId];
  const queries = useBodegasDetalle(ids);
  const cargando = queries.some((q) => q.isLoading);
  const errorBodega = queries.some((q) => q.isError);
  const [tab, setTab] = useState<TabDetalle | null>(destino ? 'productos' : null);
  const [exportando, setExportando] = useState(false);
  const [exportandoReporte, setExportandoReporte] = useState(false);
  const [errorExportacion, setErrorExportacion] = useState('');
  const [verEliminadas, setVerEliminadas] = useState(false);

  const datos = useMemo(() => {
    const canales: Canal[] = [];
    const productos: Producto[] = [];
    const subs = new Map<string, Subproducto>();
    for (const q of queries) {
      const d = q.data;
      if (!d) continue;
      // Lo que ya está en una orden (despacho, proceso o traslado) sale del inventario; con "Ver histórico" se ve todo.
      canales.push(...(verTodo ? d.canales : d.canales.filter((c) => !canalDespachada(c) && !canalProcesada(c) && !canalEnOrden(c))));
      productos.push(...(verTodo ? d.productos : d.productos.filter(productoLibre)));
      // Un subproducto puede quedar asociado a varias bodegas del mismo cliente: se cuenta una vez.
      for (const s of d.subproductos) subs.set(s.id, s);
    }
    return { canales, productos, subproductos: SUBPRODUCTOS_ACTIVO ? [...subs.values()] : [] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries.map((q) => q.dataUpdatedAt).join('|'), verTodo, bodegaId]);

  const { canales, productos, subproductos } = datos;
  const enPlanta = canales.filter((c) => !canalDespachada(c) && !canalProcesada(c));
  const canalesKg = enPlanta.reduce((s, c) => s + c.pesoKg, 0);
  const canalesOrden = enPlanta.filter(canalEnOrden).length;
  // Lo despachado (DC cerrada) ya salió de planta: no suma al inventario aunque se vea en el histórico.
  const enStock = productos.filter((p) => !p.despachoCerrado);
  const productosKg = enStock.reduce((s, p) => s + p.netoKg, 0);
  const libres = enStock.filter(productoLibre);
  const libresKg = libres.reduce((s, p) => s + p.netoKg, 0);
  const subKg = subproductos.reduce((s, x) => s + (x.pesoKg ?? 0), 0);
  const subUnd = subproductos.reduce((s, x) => s + (x.cantidad ?? 0), 0);
  const vigentes = productos.filter((p) => !productoFuera(p));
  const vencidas = vigentes.filter((p) => (diasVence(p.fechaVencimiento) ?? 99) < 0).length;
  const porVencer = vigentes.filter((p) => {
    const d = diasVence(p.fechaVencimiento);
    return d != null && d >= 0 && d <= DIAS_VENCE;
  }).length;

  const porProducto = useMemo(() => agruparPorProducto(productos), [productos]);

  const tabs: { key: TabDetalle; label: string; n: number }[] = [
    { key: 'productos', label: 'Productos', n: productos.length },
    { key: 'canales', label: 'Canales', n: canales.length },
    { key: 'subproductos', label: 'Subproductos', n: subproductos.length },
  ];
  const activa =
    tab ??
    (buscar ? (canales.some((c) => barcodeDe(c).toUpperCase().includes(buscar)) ? 'canales' : 'productos') : undefined) ??
    tabs.find((t) => t.n > 0)?.key ??
    'productos';
  const nombreBodega = bodegaId === 'todas' ? 'Todas las bodegas' : cliente.bodegas.find((b) => b.id === bodegaId)?.nombre ?? '';

  async function exportar() {
    setExportando(true);
    setErrorExportacion('');
    try {
      await descargarInventarioClienteExcel({
        cliente: cliente.nombre,
        nit: cliente.nit,
        bodega: nombreBodega,
        productos,
        canales,
        subproductos,
      });
    } catch (error) {
      console.error('Error al exportar el inventario:', error);
      setErrorExportacion('No se pudo descargar el inventario. Intenta nuevamente.');
    } finally {
      setExportando(false);
    }
  }

  async function exportarReporte(tipo: 'productos' | 'canales') {
    setExportandoReporte(true);
    setErrorExportacion('');
    try {
      await descargarReporteInventario({ tipo, cliente: cliente.nombre, bodega: nombreBodega, productos, canales });
    } catch (error) {
      console.error('Error al exportar el reporte de inventario:', error);
      setErrorExportacion('No se pudo descargar el reporte. Intenta nuevamente.');
    } finally {
      setExportandoReporte(false);
    }
  }

  return (
    <section className="flex min-h-0 flex-col gap-2">
      {/* Encabezado */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 shadow-sm">
        <Building2 className="size-5 text-primary" />
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h2 className="truncate text-base font-bold uppercase">{cliente.nombre}</h2>
          <p className="shrink-0 text-xs text-muted-foreground">{cliente.nit ? `NIT ${cliente.nit}` : 'Sin NIT registrado'}</p>
        </div>
        {cliente.bodegas.length ? (
          <label className="flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
            Bodega
            <select
              value={bodegaId}
              onChange={(e) => {
                setProductoInicial(null);
                setBodegaId(e.target.value);
              }}
              className="h-8 rounded-lg border border-input bg-background px-2 text-sm font-semibold normal-case text-foreground outline-none focus:border-primary"
            >
              {cliente.bodegas.length > 1 && <option value="todas">Todas ({cliente.bodegas.length})</option>}
              {cliente.bodegas.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} - {b.nombre}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="rounded-lg bg-muted px-3 py-1.5 text-sm font-semibold">
            Bodega {cliente.bodegas[0]?.code} - {cliente.bodegas[0]?.nombre}
          </span>
        )}
        <Button variant="outline" size="sm" className="h-8" onClick={() => void exportar()} disabled={cargando || errorBodega || exportando || exportandoReporte}>
          {exportando ? <LoaderCircle className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
          Excel general
        </Button>
        <Button variant="outline" size="sm" className="h-8 text-red-700" onClick={() => setVerEliminadas(true)} title="Etiquetas eliminadas del inventario">
          <Trash2 className="size-4" />
          Eliminadas
        </Button>
      </div>
      {verEliminadas && (
        <EtiquetasEliminadasDialog clienteId={cliente.id} cliente={cliente.nombre} onClose={() => setVerEliminadas(false)} />
      )}

      {/* Indicadores */}
      <div className="grid shrink-0 grid-cols-2 gap-2 xl:grid-cols-4">
        <Kpi icon={Beef} titulo="Canales" valor={`${kg(canalesKg)} kg`} sub={`${enPlanta.length} piezas`}>
          <Chip className="bg-emerald-100 text-emerald-800">{enPlanta.length - canalesOrden} disponibles</Chip>
          {canalesOrden > 0 && <Chip className="bg-amber-100 text-amber-800">{canalesOrden} en orden</Chip>}
        </Kpi>
        <Kpi icon={Boxes} titulo="Producto empacado" valor={`${kg(productosKg)} kg`} sub={`${enStock.length} etiquetas`}>
          <Chip className="bg-emerald-100 text-emerald-800">{kg(libresKg)} kg disp.</Chip>
          {enStock.length - libres.length > 0 && (
            <Chip className="bg-amber-100 text-amber-800">{enStock.length - libres.length} en proceso/despacho</Chip>
          )}
          {productos.length > enStock.length && (
            <Chip className="bg-sky-100 text-sky-800">{productos.length - enStock.length} despachados</Chip>
          )}
        </Kpi>
        {SUBPRODUCTOS_ACTIVO ? (
          <Kpi icon={ClipboardList} titulo="Subproductos" valor={`${kg(subKg)} kg`} sub={`${subUnd} und`} />
        ) : (
          <Kpi icon={ClipboardList} titulo="Subproductos" valor="Próximamente" sub="Módulo en construcción" />
        )}
        <Kpi
          icon={AlertTriangle}
          titulo="Vencimientos"
          valor={`${porVencer + vencidas}`}
          sub={porVencer + vencidas ? `etiquetas en ${DIAS_VENCE} días o vencidas` : 'nada por vencer'}
          alerta={porVencer + vencidas > 0}
        >
          {vencidas > 0 && <Chip className="bg-red-600 text-white">{vencidas} vencidas</Chip>}
        </Kpi>
      </div>

      {/* Detalle */}
      <div className="panel-alto flex h-[34rem] flex-col rounded-xl border border-border bg-card shadow-sm lg:h-auto lg:min-h-[25rem] lg:flex-1">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
          <div className="scrollbar-app flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-muted p-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setProductoInicial(null);
                  setTab(t.key);
                }}
                className={cn(
                  'flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors sm:h-9 sm:px-4',
                  activa === t.key ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
                {t.key === 'subproductos' && !SUBPRODUCTOS_ACTIVO ? (
                  <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold uppercase text-amber-800">Pronto</span>
                ) : (
                  <span className={cn('rounded-full px-1.5 text-xs tabular-nums', activa === t.key ? 'bg-primary text-primary-foreground' : 'bg-background')}>
                    {t.n}
                  </span>
                )}
              </button>
            ))}
          </div>
          {(activa === 'productos' || activa === 'canales') && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => void exportarReporte(activa)}
              disabled={cargando || errorBodega || exportando || exportandoReporte || (activa === 'productos' ? !productos.length : !canales.length)}
              title="Exporta todo el inventario de la bodega seleccionada, sin aplicar la búsqueda"
            >
              {exportandoReporte ? <LoaderCircle className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
              Excel {activa}
            </Button>
          )}
        </div>
        {(errorBodega || errorExportacion) && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            {errorBodega ? 'No se pudo cargar el inventario de todas las bodegas. Actualiza la página.' : errorExportacion}
          </p>
        )}
        {productoInicial && !cargando && !errorBodega && !porProducto.some((p) => p.codigo === productoInicial.codigo) && (
          <p role="alert" className="px-3 py-2 text-sm text-destructive">
            El producto de esta alerta ya no está disponible en esta bodega. Actualiza el tablero.
          </p>
        )}
        <div className="min-h-0 flex-1">
          {cargando ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              <LoaderCircle className="size-6 animate-spin" />
            </div>
          ) : activa === 'productos' ? (
            !productos.length ? (
              <Vacio text="Este cliente no tiene producto empacado en esta bodega." />
            ) : (
              <ProductosPorOrden key={bodegaId} productos={productos} verTodo={verTodo} buscar={buscar} codigoInicial={productoInicial?.codigo} />
            )
          ) : activa === 'canales' ? (
            !canales.length ? <Vacio text="No hay canales de este cliente en planta." /> : <CanalesPorOrden key={bodegaId} canales={canales} buscar={buscar} />
          ) : !SUBPRODUCTOS_ACTIVO ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-10 text-center">
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-800">
                Próximamente
              </span>
              <p className="text-sm text-muted-foreground">El inventario de subproductos está en construcción.</p>
            </div>
          ) : !subproductos.length ? (
            <Vacio text="No hay subproductos de este cliente en cava." />
          ) : (
            <SubproductosTabla items={subproductos} />
          )}
        </div>
      </div>
    </section>
  );
}

interface FilaProducto {
  codigo: string;
  nombre: string;
  unds: number;
  kg: number;
  disponibles: number;
  disponiblesKg: number;
  enProceso: number;
  enDespacho: number;
  transformados: number;
  despachados: number;
  congelado: boolean;
  vence: string | null;
  etiquetas: Producto[];
}

function agruparPorProducto(productos: Producto[]): FilaProducto[] {
  const m = new Map<string, FilaProducto>();
  for (const p of productos) {
    const f = m.get(p.productoCodigo) ?? {
      codigo: p.productoCodigo,
      nombre: p.productoNombre,
      unds: 0,
      kg: 0,
      disponibles: 0,
      disponiblesKg: 0,
      enProceso: 0,
      enDespacho: 0,
      transformados: 0,
      despachados: 0,
      congelado: false,
      vence: null,
      etiquetas: [],
    };
    f.etiquetas.push(p);
    m.set(p.productoCodigo, f);
    // Lo despachado se lista pero ya no suma unidades ni kilos en planta.
    if (p.despachoCerrado) {
      f.despachados += 1;
      continue;
    }
    f.unds += 1;
    f.kg += p.netoKg;
    if (p.transformadoOc) f.transformados += 1;
    else if (p.despachoDc) f.enDespacho += 1;
    else if (p.trasladoOt) f.enProceso += 1;
    else {
      f.disponibles += 1;
      f.disponiblesKg += p.netoKg;
    }
    if (!p.transformadoOc && p.fechaVencimiento && (!f.vence || p.fechaVencimiento < f.vence)) f.vence = p.fechaVencimiento;
    if (/congel/i.test(p.conservacion)) f.congelado = true;
  }
  return [...m.values()].sort((a, b) => b.kg - a.kg);
}

function estadoEtiqueta(e: Producto) {
  if (e.despachoCerrado)
    return (
      <span className="font-semibold text-sky-800">
        DESPACHADO · {formatDC(e.despachoDc!)}
        {e.despachoCerradoAt && <span className="ml-1 font-normal text-muted-foreground">{fecha(e.despachoCerradoAt)}</span>}
      </span>
    );
  if (e.transformadoOc) return <span className="font-semibold text-violet-700">TRANSFORMADO · {formatOC(e.transformadoOc)}</span>;
  if (e.despachoDc) return <span className="font-semibold text-sky-700">EN DESPACHO · {formatDC(e.despachoDc)}</span>;
  if (e.trasladoOt) return <span className="font-semibold text-amber-700">EN PROCESO · {formatOT(e.trasladoOt)}</span>;
  return <span className="font-semibold text-emerald-700">DISPONIBLE</span>;
}

function BuscadorOrdenes({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-80">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="h-9 pl-8 pr-8" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          title="Limpiar búsqueda"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/** Tarjeta de una orden en la lista: al hacer clic se entra a su detalle. */
function TarjetaOrden({ titulo, subtitulo, onAbrir, children }: { titulo: string; subtitulo: ReactNode; onAbrir: () => void; children: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        className="group flex w-full flex-wrap items-center gap-3 rounded-lg border border-border px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold uppercase">{titulo}</span>
          <span className="text-xs text-muted-foreground">{subtitulo}</span>
        </span>
        <span className="flex flex-wrap items-center justify-end gap-2 text-sm tabular-nums">{children}</span>
        <ChevronRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </button>
    </li>
  );
}

/** Encabezado del detalle de una orden con el botón para volver a la lista. */
function EncabezadoOrden({ titulo, subtitulo, onVolver, children }: { titulo: string; subtitulo?: ReactNode; onVolver: () => void; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-muted/30 px-3 py-2">
      <Button variant="outline" size="sm" className="h-9" onClick={onVolver}>
        <ArrowLeft className="size-4" />
        Volver a las órdenes
      </Button>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-bold uppercase">{titulo}</h3>
        {subtitulo && <p className="text-xs text-muted-foreground">{subtitulo}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 text-sm tabular-nums">{children}</div>
    </div>
  );
}

const coincideEtiqueta = (e: Producto, q: string, codigoQ: string) =>
  e.productoCodigo.toUpperCase() === q || e.productoNombre.toUpperCase().includes(q) || (e.codigo ?? '').toUpperCase().includes(codigoQ);

function ProductosPorOrden({ productos, verTodo, buscar, codigoInicial }: {
  productos: Producto[];
  verTodo: boolean;
  buscar: string;
  codigoInicial?: string;
}) {
  const [busqueda, setBusqueda] = useState(codigoInicial ?? buscar);
  const [abierta, setAbierta] = useState<string | null>(null);
  const ordenes = useMemo(() => agruparOrdenesProductos(productos), [productos]);

  const q = busqueda.trim().toUpperCase();
  const codigoQ = busqueda.replace(/\s/g, '').toUpperCase();
  // Si coincide la orden se lista completa; si no, se listan las órdenes que tienen etiquetas que coinciden.
  const visibles = ordenes.flatMap((o) => {
    if (!q || o.titulo.toUpperCase().includes(q)) return [{ o, coinciden: null as number | null }];
    const n = o.productos.filter((e) => coincideEtiqueta(e, q, codigoQ)).length;
    return n ? [{ o, coinciden: n }] : [];
  });
  const enPlanta = (lista: Producto[]) => lista.filter((e) => !e.despachoCerrado);
  const tot = visibles.reduce(
    (s, { o }) => {
      const l = enPlanta(o.productos);
      return { unds: s.unds + l.length, kg: s.kg + l.reduce((k, e) => k + e.netoKg, 0) };
    },
    { unds: 0, kg: 0 },
  );

  const actual = abierta ? ordenes.find((o) => o.key === abierta) : undefined;
  if (actual) {
    const porContenido = !!q && !actual.titulo.toUpperCase().includes(q);
    return (
      <DetalleOrdenProductos
        key={actual.key}
        orden={actual}
        verTodo={verTodo}
        busquedaInicial={porContenido ? busqueda : ''}
        onVolver={() => setAbierta(null)}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <BuscadorOrdenes value={busqueda} onChange={setBusqueda} placeholder="Buscar orden, código, producto o barcode" />
        <p className="ml-auto text-sm text-muted-foreground">
          {visibles.length} orden(es) · <b className="tabular-nums text-foreground">{tot.unds}</b> und ·{' '}
          <b className="tabular-nums text-foreground">{kg(tot.kg)}</b> kg
        </p>
      </div>
      {!visibles.length ? (
        <Vacio text="Ninguna orden coincide con la búsqueda." />
      ) : (
        <ul className="scrollbar-app min-h-0 flex-1 space-y-2 overflow-auto px-3 pb-3">
          {visibles.map(({ o, coinciden }) => {
            const stock = enPlanta(o.productos);
            const libres = stock.filter(productoLibre).length;
            const comprometidas = stock.length - libres - stock.filter((e) => e.transformadoOc).length;
            const despachadas = o.productos.length - stock.length;
            const referencias = new Set(o.productos.map((e) => e.productoCodigo)).size;
            return (
              <TarjetaOrden
                key={o.key}
                titulo={o.titulo}
                subtitulo={`Último empaque ${fecha(o.date)} · ${referencias} referencia(s)`}
                onAbrir={() => setAbierta(o.key)}
              >
                <LotesAntiguos etiquetas={o.productos} />
                {coinciden != null && <Chip className="bg-primary/10 text-primary">{coinciden} coinciden</Chip>}
                <span>{stock.length} und</span>
                <b>{kg(stock.reduce((s, p) => s + p.netoKg, 0))} kg</b>
                <Chip className="bg-emerald-100 text-emerald-800">{libres} disponibles</Chip>
                {comprometidas > 0 && <Chip className="bg-amber-100 text-amber-800">{comprometidas} en proceso/despacho</Chip>}
                {verTodo && despachadas > 0 && <Chip className="bg-sky-600 text-white">{despachadas} despachadas</Chip>}
                <SemaforoPill estado={semaforoGeneral(o.productos.filter((e) => !productoFuera(e)).map((e) => e.semaforo))} />
              </TarjetaOrden>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function DetalleOrdenProductos({ orden, verTodo, busquedaInicial, onVolver }: {
  orden: OrdenProductos;
  verTodo: boolean;
  busquedaInicial: string;
  onVolver: () => void;
}) {
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const [etiquetaId, setEtiquetaId] = useState<string | null>(null);
  const [postaId, setPostaId] = useState<string | null>(null);
  const q = busqueda.trim().toUpperCase();
  const codigoQ = busqueda.replace(/\s/g, '').toUpperCase();
  const etiquetas = q ? orden.productos.filter((e) => coincideEtiqueta(e, q, codigoQ)) : orden.productos;
  const stockOrden = orden.productos.filter((e) => !e.despachoCerrado);
  const stock = etiquetas.filter((e) => !e.despachoCerrado);
  const totalKg = stock.reduce((s, p) => s + p.netoKg, 0);
  const libres = stockOrden.filter(productoLibre).length;
  const comprometidas = stockOrden.length - libres - stockOrden.filter((e) => e.transformadoOc).length;
  const despachadas = orden.productos.length - stockOrden.length;
  const opNumber = orden.key.startsWith('op|') ? orden.productos[0]?.opNumber : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <EncabezadoOrden
        titulo={orden.titulo}
        subtitulo={`Último empaque ${fecha(orden.date)} · ${new Set(orden.productos.map((e) => e.productoCodigo)).size} referencia(s)`}
        onVolver={onVolver}
      >
        <span>{stockOrden.length} und</span>
        <b>{kg(stockOrden.reduce((s, p) => s + p.netoKg, 0))} kg</b>
        <Chip className="bg-emerald-100 text-emerald-800">{libres} disponibles</Chip>
        {comprometidas > 0 && <Chip className="bg-amber-100 text-amber-800">{comprometidas} en proceso/despacho</Chip>}
        {verTodo && despachadas > 0 && <Chip className="bg-sky-600 text-white">{despachadas} despachadas</Chip>}
      </EncabezadoOrden>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <BuscadorOrdenes value={busqueda} onChange={setBusqueda} placeholder="Buscar código, producto o barcode" />
        {opNumber != null && <DescargasDesposte opNumber={opNumber} />}
        <p className="ml-auto text-sm text-muted-foreground">
          {etiquetas.length} etiqueta(s) · <b className="tabular-nums text-foreground">{kg(totalKg)}</b> kg
        </p>
      </div>
      {!etiquetas.length ? (
        <Vacio text="Ninguna etiqueta de esta orden coincide con la búsqueda." />
      ) : (
        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr className="[&>th]:h-10 [&>th]:px-3">
                <th>Código de barras</th>
                <th>Código</th>
                <th>Producto</th>
                <th>Tienda</th>
                <th className="text-right">Kg</th>
                <th>Conservación</th>
                <th>Empaque</th>
                <th>Vence</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {etiquetas.map((e) => (
                <tr
                  key={e.id}
                  onClick={() => (e.rpNumber ? setPostaId(e.id) : setEtiquetaId(e.id))}
                  title="Ver trazabilidad"
                  className="cursor-pointer hover:bg-muted/50 [&>td]:px-3 [&>td]:py-2"
                >
                  <td className="font-mono font-semibold text-primary">{e.codigo ?? '—'}</td>
                  <td className="tabular-nums text-muted-foreground">{e.productoCodigo}</td>
                  <td className="font-semibold uppercase">{e.productoNombre}</td>
                  <td className="text-xs uppercase">{e.tiendaCodigo ? `${e.tiendaCodigo} - ${e.tienda}` : e.tienda}</td>
                  <td className="text-right font-semibold tabular-nums">{kg(e.netoKg)}</td>
                  <td className="text-xs uppercase">{e.conservacion || '—'}</td>
                  <td className="tabular-nums">{fecha(e.fechaEmpaque)}</td>
                  <td>
                    <VenceChip iso={e.fechaVencimiento} resaltado />
                  </td>
                  <td className="text-xs">{estadoEtiqueta(e)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-muted font-semibold tabular-nums">
              <tr className="h-10 [&>td]:px-3">
                <td colSpan={4}>TOTAL · {stock.length} und</td>
                <td className="text-right">{kg(totalKg)}</td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {etiquetaId && <TrazabilidadEtiquetaDialog id={etiquetaId} onClose={() => setEtiquetaId(null)} />}
      {postaId && <TrazabilidadReciboDialog tipo="posta" id={postaId} onClose={() => setPostaId(null)} />}
    </div>
  );
}

function EstadoCanal({ c }: { c: Canal }) {
  if (c.enOrden?.cerrada) {
    return (
      <span
        title="La orden de despacho se cerró en Canal Fría: la canal salió a desposte"
        className="inline-flex flex-col rounded-md bg-violet-600 px-2 py-0.5 text-xs font-bold tabular-nums text-white"
      >
        <span>PROCESADA · {formatOD(c.enOrden.odNumber)}</span>
        {c.enOrden.opNumbers.length > 0 && <span>{c.enOrden.opNumbers.map(formatOP).join(', ')}</span>}
      </span>
    );
  }
  if (c.enOrden) {
    return (
      <span
        title="Sigue en la cava, pero ya está asignada a esta orden"
        className="inline-flex flex-col rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-900"
      >
        <span>{formatOD(c.enOrden.odNumber)}</span>
        {c.enOrden.opNumbers.length > 0 && <span>{c.enOrden.opNumbers.map(formatOP).join(', ')} · EN PROCESO</span>}
      </span>
    );
  }
  if (c.enDespacho?.cerrada) {
    return (
      <span
        title={`Salió de planta${c.enDespacho.cerradaAt ? ` el ${new Date(c.enDespacho.cerradaAt).toLocaleString('es-CO')}` : ''}`}
        className="inline-flex flex-col rounded-md bg-sky-600 px-2 py-0.5 text-xs font-bold tabular-nums text-white"
      >
        <span>DESPACHADA · {formatDC(c.enDespacho.dcNumber)}</span>
        <span>{c.enDespacho.tipo === 'caliente' ? 'CALIENTE' : 'FRÍO'}</span>
      </span>
    );
  }
  if (c.enDespacho) {
    return (
      <span
        title="Sigue en la cava hasta que se cierre la orden de despacho"
        className="inline-flex flex-col rounded-md border border-sky-400 bg-sky-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-sky-900"
      >
        <span>{formatDC(c.enDespacho.dcNumber)}</span>
        <span>DESPACHO {c.enDespacho.tipo === 'caliente' ? 'CALIENTE' : 'FRÍO'}</span>
      </span>
    );
  }
  return <span className="text-xs font-semibold text-emerald-700">DISPONIBLE</span>;
}

function DiasCanalChip({ c }: { c: Canal }) {
  const d = diasCanal(c);
  if (d == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      title={`${d} día(s) en cava desde ${new Date(c.ingresoAt).toLocaleString('es-CO')}`}
      className={cn(
        'inline-block rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums',
        d >= DIAS_CANAL_ROJO ? 'bg-red-600 text-white' : d === DIAS_CANAL_ROJO - 1 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
      )}
    >
      {d} {d === 1 ? 'día' : 'días'}
    </span>
  );
}

function CanalesTabla({ canales, buscar }: { canales: Canal[]; buscar: string }) {
  const [busqueda, setBusqueda] = useState(buscar);
  const [tipo, setTipo] = useState('');
  const [pieza, setPieza] = useState('');
  const [cava, setCava] = useState('');
  const [estado, setEstado] = useState('');
  const [trazaId, setTrazaId] = useState<string | null>(null);
  const [reciboId, setReciboId] = useState<string | null>(null);

  const tipoDe = (c: Canal) => (c.recibo ? 'RECIBIDA' : c.canalAnimalTipo);
  const tipos = useMemo(
    () => [...new Set(canales.map(tipoDe).filter((t): t is string => !!t))].sort(),
    [canales],
  );
  const cavas = useMemo(
    () => [...new Set(canales.map((c) => c.cava).filter((c): c is string => !!c))].sort(),
    [canales],
  );
  const q = busqueda.replace(/\s/g, '').toUpperCase();
  const filtradas = ordenarCanales(
    canales.filter(
      (c) =>
        (!q || barcodeDe(c).toUpperCase().includes(q)) &&
        (!tipo || tipoDe(c) === tipo) &&
        (!pieza || c.pieza === pieza) &&
        (!cava || c.cava === cava) &&
        (!estado || estadoCanal(c) === estado),
    ),
  );
  const totalKg = filtradas.reduce((s, c) => s + c.pesoKg, 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-9 pl-8 pr-8 uppercase"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar barcode…"
          />
          {busqueda && (
            <button
              onClick={() => setBusqueda('')}
              title="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <FiltroSelect label="Tipo" value={tipo} onChange={setTipo} opciones={tipos.map((t) => ({ value: t, label: t.toUpperCase() }))} />
        <FiltroSelect
          label="Pieza"
          value={pieza}
          onChange={setPieza}
          opciones={(Object.keys(PIEZA) as Canal['pieza'][]).map((p) => ({ value: p, label: PIEZA[p] }))}
        />
        <FiltroSelect label="Cava" value={cava} onChange={setCava} opciones={cavas.map((c) => ({ value: c, label: c }))} />
        <FiltroSelect
          label="Estado"
          value={estado}
          onChange={setEstado}
          opciones={[
            { value: 'libre', label: 'Disponible en cava' },
            { value: 'orden', label: 'En orden / proceso' },
            { value: 'despachada', label: 'Despachada' },
            { value: 'procesada', label: 'Procesada' },
          ]}
        />
        <p className="ml-auto text-sm font-semibold tabular-nums text-muted-foreground">
          {filtradas.length} canal(es) · {kg(totalKg)} kg
        </p>
      </div>
      {!filtradas.length ? (
        <Vacio text="No hay canales con estos filtros." />
      ) : (
        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr className="[&>th]:h-10 [&>th]:px-3">
                <th>Orden</th>
                <th>Turno</th>
                <th>Barcode</th>
                <th>Fecha</th>
                <th title={`En rojo desde ${DIAS_CANAL_ROJO} días en cava`}>Días</th>
                <th>Tipo</th>
                <th>Pieza</th>
                <th>Cava</th>
                <th>Estado</th>
                <th>Destino</th>
                <th className="text-right">Caliente (kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtradas.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => (c.recibo ? setReciboId(c.id) : setTrazaId(c.id))}
                  title={c.recibo ? 'Ver trazabilidad del recibo' : 'Ver trazabilidad de la canal'}
                  className={cn('cursor-pointer hover:bg-muted/50 [&>td]:px-3 [&>td]:py-2', canalDespachada(c) && 'bg-sky-50/60')}
                >
                  <td className="tabular-nums">{c.recibo ? `RC${c.recibo.receiptNumber}` : formatOB(c.reference)}</td>
                  <td className="tabular-nums">{c.turno ?? '—'}</td>
                  <td className="font-mono tabular-nums">{barcodeDe(c) || '—'}</td>
                  <td className="tabular-nums">{fecha(c.date)}</td>
                  <td>
                    <DiasCanalChip c={c} />
                  </td>
                  <td className="text-xs uppercase">
                    {c.recibo ? (
                      <span className="rounded-md bg-violet-100 px-1.5 py-0.5 font-bold text-violet-800">RECIBIDA</span>
                    ) : (
                      (c.canalAnimalTipo ?? '—')
                    )}
                  </td>
                  <td className="text-xs font-semibold uppercase text-red-600">{PIEZA[c.pieza]}</td>
                  <td className="uppercase">{c.cava ?? '—'}</td>
                  <td>
                    <EstadoCanal c={c} />
                    {!canalDespachada(c) && !canalProcesada(c) && <span className="ml-1"><SemaforoPill estado={c.semaforo} canal /></span>}
                  </td>
                  <td className="whitespace-normal">{c.destino || '—'}</td>
                  <td className="text-right font-semibold tabular-nums">{kg(c.pesoKg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {trazaId && <TrazabilidadCanalDialog piezaId={trazaId} onClose={() => setTrazaId(null)} />}
      {reciboId && <TrazabilidadReciboDialog tipo="canal" id={reciboId} onClose={() => setReciboId(null)} />}
    </div>
  );
}

function CanalesPorOrden({ canales, buscar }: { canales: Canal[]; buscar: string }) {
  const [busqueda, setBusqueda] = useState(buscar);
  const [abierta, setAbierta] = useState<string | null>(null);
  const ordenes = useMemo(() => agruparOrdenesCanales(canales), [canales]);

  const q = busqueda.trim().toUpperCase();
  const codigoQ = busqueda.replace(/\s/g, '').toUpperCase();
  const visibles = ordenes.flatMap((o) => {
    if (!q || o.titulo.toUpperCase().includes(q)) return [{ o, coinciden: null as number | null }];
    const n = o.canales.filter((c) => barcodeDe(c).toUpperCase().includes(codigoQ)).length;
    return n ? [{ o, coinciden: n }] : [];
  });
  const enPlanta = (lista: Canal[]) => lista.filter((c) => !canalDespachada(c) && !canalProcesada(c));
  const tot = visibles.reduce(
    (s, { o }) => {
      const l = enPlanta(o.canales);
      return { piezas: s.piezas + l.length, kg: s.kg + l.reduce((k, c) => k + c.pesoKg, 0) };
    },
    { piezas: 0, kg: 0 },
  );

  const actual = abierta ? ordenes.find((o) => o.key === abierta) : undefined;
  if (actual) {
    const planta = enPlanta(actual.canales);
    const enOrden = planta.filter(canalEnOrden).length;
    const salieron = actual.canales.length - planta.length;
    const porContenido = !!q && !actual.titulo.toUpperCase().includes(q);
    return (
      <div className="flex h-full min-h-0 flex-col">
        <EncabezadoOrden titulo={actual.titulo} subtitulo={`Fecha ${fecha(actual.date)}`} onVolver={() => setAbierta(null)}>
          <span>{planta.length} piezas</span>
          <b>{kg(planta.reduce((s, c) => s + c.pesoKg, 0))} kg</b>
          <Chip className="bg-emerald-100 text-emerald-800">{planta.length - enOrden} disponibles</Chip>
          {enOrden > 0 && <Chip className="bg-amber-100 text-amber-800">{enOrden} en orden</Chip>}
          {salieron > 0 && <Chip className="bg-sky-600 text-white">{salieron} despachadas/procesadas</Chip>}
        </EncabezadoOrden>
        <div className="min-h-0 flex-1">
          <CanalesTabla key={actual.key} canales={actual.canales} buscar={porContenido ? busqueda : ''} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <BuscadorOrdenes value={busqueda} onChange={setBusqueda} placeholder="Buscar orden (OB / RC) o barcode" />
        <p className="ml-auto text-sm text-muted-foreground">
          {visibles.length} orden(es) · <b className="tabular-nums text-foreground">{tot.piezas}</b> piezas ·{' '}
          <b className="tabular-nums text-foreground">{kg(tot.kg)}</b> kg
        </p>
      </div>
      {!visibles.length ? (
        <Vacio text="Ninguna orden coincide con la búsqueda." />
      ) : (
        <ul className="scrollbar-app min-h-0 flex-1 space-y-2 overflow-auto px-3 pb-3">
          {visibles.map(({ o, coinciden }) => {
            const planta = enPlanta(o.canales);
            const enOrden = planta.filter(canalEnOrden).length;
            const salieron = o.canales.length - planta.length;
            const animales = new Set(o.canales.map((c) => (c.recibo ? c.id : `${c.reference}|${c.sequence}`))).size;
            return (
              <TarjetaOrden
                key={o.key}
                titulo={o.titulo}
                subtitulo={`Fecha ${fecha(o.date)} · ${o.canales[0]?.recibo ? `${o.canales.length} canal(es)` : `${animales} animal(es)`}`}
                onAbrir={() => setAbierta(o.key)}
              >
                {coinciden != null && <Chip className="bg-primary/10 text-primary">{coinciden} coinciden</Chip>}
                <span>{planta.length} piezas</span>
                <b>{kg(planta.reduce((s, c) => s + c.pesoKg, 0))} kg</b>
                <Chip className="bg-emerald-100 text-emerald-800">{planta.length - enOrden} disponibles</Chip>
                {enOrden > 0 && <Chip className="bg-amber-100 text-amber-800">{enOrden} en orden</Chip>}
                {salieron > 0 && <Chip className="bg-sky-600 text-white">{salieron} despachadas/procesadas</Chip>}
                {planta.length > 0 && <SemaforoPill estado={semaforoGeneral(planta.map((c) => c.semaforo))} canal />}
              </TarjetaOrden>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SubproductosTabla({ items }: { items: Subproducto[] }) {
  // Una fila por producto y cava: suma unidades o kilos, como en la vista por cava.
  const filas = useMemo(() => {
    const m = new Map<
      string,
      {
        codigo: string;
        label: string;
        categoria: CavaSubproductoCategoria;
        unidad: Subproducto['unidad'];
        cava: string | null;
        registros: number;
        unidades: number;
        kg: number;
        ultimo: string | null;
      }
    >();
    for (const it of items) {
      const clave = `${it.tipo}|${it.cava}`;
      const f = m.get(clave) ?? {
        codigo: it.codigo,
        label: it.label,
        categoria: it.categoria,
        unidad: it.unidad,
        cava: it.cava,
        registros: 0,
        unidades: 0,
        kg: 0,
        ultimo: null,
      };
      f.registros += 1;
      f.unidades += it.cantidad ?? 0;
      f.kg += it.pesoKg ?? 0;
      if (it.registradoAt && (!f.ultimo || it.registradoAt > f.ultimo)) f.ultimo = it.registradoAt;
      m.set(clave, f);
    }
    return [...m.values()].sort(
      (a, b) =>
        CATEGORIA[a.categoria].orden - CATEGORIA[b.categoria].orden ||
        a.label.localeCompare(b.label, 'es') ||
        (a.cava ?? '').localeCompare(b.cava ?? ''),
    );
  }, [items]);

  return (
    <div className="scrollbar-app h-full overflow-auto">
      <table className="w-full whitespace-nowrap text-sm">
        <thead className="sticky top-0 z-10 bg-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <tr className="[&>th]:h-10 [&>th]:px-3">
            <th>Código</th>
            <th>Producto</th>
            <th>Categoría</th>
            <th>Cava</th>
            <th className="text-right">Cantidad</th>
            <th className="text-right">Peso (kg)</th>
            <th>Último registro</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {filas.map((f) => (
            <tr key={`${f.codigo}|${f.label}|${f.cava}`} className="[&>td]:px-3 [&>td]:py-2">
              <td className="tabular-nums">{f.codigo || '—'}</td>
              <td className="font-medium uppercase">{f.label}</td>
              <td className="text-xs uppercase text-muted-foreground">{CATEGORIA[f.categoria].label}</td>
              <td className="uppercase">{cavaSubproducto(f.cava)}</td>
              <td className="text-right tabular-nums">{f.unidad === 'unidad' ? `${f.unidades} und` : `${f.registros} reg.`}</td>
              <td className="text-right font-semibold tabular-nums">{f.kg > 0 ? kg(f.kg) : '—'}</td>
              <td className="tabular-nums">
                {f.ultimo
                  ? new Date(f.ultimo).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Etiquetas eliminadas del inventario del cliente: siguen teniendo su trazabilidad. */
function EtiquetasEliminadasDialog({ clienteId, cliente, onClose }: { clienteId: string; cliente: string; onClose: () => void }) {
  const { data, isLoading, isError } = useEtiquetasEliminadas(clienteId);
  const [busqueda, setBusqueda] = useState('');
  const [trazaId, setTrazaId] = useState<string | null>(null);
  if (trazaId)
    return (
      <TrazabilidadEtiquetaDialog
        id={trazaId}
        onClose={onClose}
        volver={{ label: 'Volver a eliminadas', onClick: () => setTrazaId(null) }}
      />
    );
  const q = busqueda.trim().toUpperCase();
  const filas = (data ?? []).filter(
    (e) => !q || (e.codigo ?? '').toUpperCase().includes(q) || `${e.productoCodigo} ${e.productoNombre}`.toUpperCase().includes(q),
  );
  return (
    <Dialog open onClose={onClose} title="Etiquetas eliminadas" description={cliente} className="max-w-[min(94vw,64rem)]">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-10 pl-9" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar código o producto" />
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10 text-muted-foreground">
            <LoaderCircle className="size-6 animate-spin" />
          </div>
        ) : isError ? (
          <Vacio text="No se pudieron cargar las etiquetas eliminadas." />
        ) : !filas.length ? (
          <Vacio text={data?.length ? 'Ninguna etiqueta eliminada coincide.' : 'Este cliente no tiene etiquetas eliminadas.'} />
        ) : (
          <div className="scrollbar-app max-h-[60dvh] overflow-auto rounded-lg border border-border">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="sticky top-0 bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Producto</th>
                  <th className="px-3 py-2 text-right">Neto</th>
                  <th className="px-3 py-2">Bodega</th>
                  <th className="px-3 py-2">Eliminada</th>
                  <th className="px-3 py-2">Por</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => setTrazaId(e.id)}
                    className="cursor-pointer border-t border-border hover:bg-red-50"
                    title="Ver trazabilidad"
                  >
                    <td className="px-3 py-2 font-semibold">{e.codigo ?? '—'}</td>
                    <td className="px-3 py-2">{e.productoCodigo} - {e.productoNombre}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{kg(e.netoKg)} kg</td>
                    <td className="px-3 py-2">{e.bodega ?? '—'}</td>
                    <td className="px-3 py-2">{fechaHora(e.eliminadaAt)}</td>
                    <td className="px-3 py-2">{e.eliminadaPor ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  );
}