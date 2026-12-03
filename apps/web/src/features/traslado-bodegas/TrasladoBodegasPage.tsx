import { Fragment, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  History,
  LoaderCircle,
  Package,
  RefreshCw,
  Search,
  Users,
  Warehouse,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn, formatDateTime, formatKg } from '@/lib/utils';
import { diasVence } from '@/features/inventarios/semaforo-ui';
import {
  useEtiquetasCliente,
  useHistorialBodega,
  useOpsEnBodega,
  useProductosCliente,
  type EtiquetaProducto,
  type BodegaRef,
  type TipoInventarioBodega,
} from './api';
import { MovimientoBodegaDialog, type SeleccionMovimiento } from './MovimientoBodegaDialog';
import { DetalleMovimientoBodegaDialog } from './DetalleMovimientoBodegaDialog';

type ClienteSel = { id: string; nombre: string };

function Check({ checked, indeterminate, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: () => void; label?: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      className="size-5 cursor-pointer accent-[var(--primary)]"
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate && !checked;
      }}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

function Buscador({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative min-w-0 flex-[1_1_12rem]">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="h-10 pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

function Refrescar({ onClick, cargando }: { onClick: () => void; cargando: boolean }) {
  return (
    <Button variant="outline" className="h-10 px-3" onClick={onClick} disabled={cargando} title="Refrescar">
      <RefreshCw className={cargando ? 'size-4 animate-spin' : 'size-4'} />
    </Button>
  );
}

function Cargando() {
  return (
    <div className="flex flex-1 items-center justify-center p-10 text-muted-foreground">
      <LoaderCircle className="size-6 animate-spin" />
    </div>
  );
}

function ErrorConsulta({ onReintentar }: { onReintentar: () => void }) {
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-sm text-destructive">
      <p>No se pudo cargar el inventario.</p>
      <Button variant="outline" onClick={onReintentar}>Reintentar</Button>
    </div>
  );
}

const thead = 'sticky top-0 z-10 bg-muted text-left text-[11px] uppercase tracking-wide text-muted-foreground';
const tfoot = 'shrink-0 border-t-2 border-primary/20 bg-primary/5';

export function TrasladoBodegasPage() {
  const [tipo, setTipo] = useState<TipoInventarioBodega | null>(null);

  if (tipo) return <InventarioTraslado key={tipo} tipo={tipo} onCambiar={() => setTipo(null)} />;

  return (
    <section className="scrollbar-app flex h-full min-h-0 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Traslado entre bodegas</h1>
        <p className="mt-2 text-sm text-muted-foreground">Selecciona el inventario que quieres trasladar.</p>
      </div>
      <div className="grid w-full max-w-2xl gap-4 sm:grid-cols-2">
        {([
          ['canales', 'Canales', 'Piezas de beneficio y canales recibidas.', Warehouse],
          ['posta', 'Posta', 'Productos rotulados por canastilla completa.', Package],
        ] as const).map(([valor, titulo, descripcion, Icono]) => (
          <button key={valor} type="button" onClick={() => setTipo(valor)}
            className="group min-w-0 rounded-2xl border-2 border-border bg-card p-6 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <Icono className="mb-4 size-9 text-primary" />
            <span className="block text-xl font-bold">{titulo}</span>
            <span className="mt-2 block text-sm text-muted-foreground">{descripcion}</span>
            <span className="mt-5 flex items-center gap-2 text-sm font-semibold text-primary">Entrar a {titulo.toLowerCase()} <ArrowRight className="size-4" /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function InventarioTraslado({ tipo, onCambiar }: { tipo: TipoInventarioBodega; onCambiar: () => void }) {
  const [vista, setVista] = useState<'nuevo' | 'historial'>('nuevo');
  const [modo, setModo] = useState<'cliente' | 'bodega'>('cliente');
  const [cliente, setCliente] = useState<ClienteSel | null>(null);
  const [bodega, setBodega] = useState<BodegaRef | null>(null);
  const [productoId, setProductoId] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionMovimiento | null>(null);
  const [movido, setMovido] = useState(false);

  function cambiarModo(m: 'cliente' | 'bodega') {
    setModo(m);
    setCliente(null);
    setBodega(null);
    setProductoId(null);
  }

  return (
    <div className="scrollbar-app flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto lg:overflow-visible">
      <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-xl border border-primary/15 bg-gradient-to-r from-primary/10 via-primary/5 to-card p-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <ArrowRightLeft className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Traslado entre bodegas</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{tipo === 'canales' ? 'Canales' : 'Posta'}</Badge>
            <button type="button" onClick={onCambiar} className="text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-primary">Cambiar inventario</button>
          </div>
        </div>
        <div className="grid w-full grid-cols-2 items-center gap-1 rounded-lg bg-muted p-1 sm:flex sm:w-auto">
          {(
            [
              ['nuevo', 'Nuevo movimiento'],
              ['historial', 'Historial'],
            ] as const
          ).map(([k, t]) => (
            <button
              key={k}
              type="button"
              onClick={() => setVista(k)}
              className={cn(
                'h-10 rounded-md px-3 text-sm font-semibold transition-colors sm:px-5',
                vista === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {vista === 'nuevo' && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="grid w-full grid-cols-2 gap-1 rounded-lg bg-muted p-1 sm:w-auto">
            {(['cliente', 'bodega'] as const).map((m) => (
              <Button key={m} variant={modo === m ? 'default' : 'ghost'} aria-pressed={modo === m} onClick={() => cambiarModo(m)}>
                {m === 'cliente' ? <Users /> : <Warehouse />}
                Por {m}
              </Button>
            ))}
          </div>
          {bodega && <Badge tone="neutral" className="min-w-0 gap-2 whitespace-normal py-1.5 font-semibold"><Warehouse className="size-3.5 shrink-0" />{bodega.code} · {bodega.nombre}</Badge>}
        </div>
      )}
      {movido && (
        <div role="status" className="flex shrink-0 items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          Movimiento realizado correctamente.
          <Button variant="ghost" onClick={() => setMovido(false)}>Aceptar</Button>
        </div>
      )}
      {vista === 'historial' ? (
        <Historial tipo={tipo} />
      ) : cliente && productoId ? (
        <DetalleProducto key={`${cliente.id}:${bodega?.id ?? ''}:${productoId}`} tipo={tipo} cliente={cliente} bodega={bodega} productId={productoId} onVolver={() => setProductoId(null)} />
      ) : cliente ? (
        <ListaProductos
          key={`${cliente.id}:${bodega?.id ?? ''}`} tipo={tipo} cliente={cliente} bodega={bodega}
          onVolver={() => { setCliente(null); setBodega(null); }} onElegir={setProductoId}
          onMover={(productIds) => { setMovido(false); setSeleccion({ tipo: 'productos', clienteId: cliente.id, cliente: cliente.nombre, bodegaId: bodega?.id, productIds }); }}
        />
      ) : (
        <ListaClientes modo={modo} tipo={tipo}
          onElegir={(c, b) => { setCliente(c); setBodega(b ?? null); }}
        />
      )}
      {seleccion && <MovimientoBodegaDialog tipo={tipo} seleccion={seleccion} onClose={() => setSeleccion(null)} onSuccess={() => { setSeleccion(null); setMovido(true); }} />}
    </div>
  );
}

function ListaClientes({ modo, onElegir, tipo }: {
  tipo: TipoInventarioBodega;
  modo: 'cliente' | 'bodega';
  onElegir: (c: ClienteSel, b?: BodegaRef) => void;
}) {
  const ops = useOpsEnBodega(tipo);
  const [busqueda, setBusqueda] = useState('');
  const q = busqueda.trim().toLowerCase();

  const clientes = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string; kg: number; cliente: ClienteSel; bodega?: BodegaRef }>();
    for (const o of ops.data ?? []) {
      const id = modo === 'bodega' ? o.bodegaId : o.clienteId;
      const c = map.get(id) ?? {
        id, nombre: modo === 'bodega' ? `${o.bodegaCode} · ${o.bodega}` : o.cliente, kg: 0,
        cliente: { id: o.clienteId, nombre: o.cliente },
        bodega: modo === 'bodega' ? { id: o.bodegaId, code: o.bodegaCode, nombre: o.bodega } : undefined,
      };
      c.kg += o.netoKg;
      map.set(id, c);
    }
    return [...map.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [ops.data, modo]);
  const filas = clientes.filter((c) => !q || `${c.nombre} ${c.cliente.nombre}`.toLowerCase().includes(q));

  return (
    <section className="flex min-h-[20rem] min-w-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm lg:min-h-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 p-3">
        <Badge tone="neutral" className="hidden gap-1.5 py-1.5 font-semibold sm:inline-flex"><Package className="size-3.5" />{filas.length} {modo === 'cliente' ? 'clientes' : 'bodegas'}</Badge>
        <Buscador value={busqueda} onChange={setBusqueda} placeholder={modo === 'cliente' ? 'Buscar cliente…' : 'Buscar bodega o cliente…'} />
        <Refrescar onClick={() => ops.refetch()} cargando={ops.isFetching} />
      </div>
      {ops.isLoading ? (
        <Cargando />
      ) : ops.isError ? (
        <ErrorConsulta onReintentar={() => void ops.refetch()} />
      ) : !filas.length ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {q ? 'Ningún cliente coincide con la búsqueda.' : 'Ningún cliente tiene producto disponible en bodega.'}
        </p>
      ) : (
        <>
          <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
            <table className="block w-full text-sm sm:table sm:table-fixed">
              <colgroup className="hidden sm:table-column-group"><col /><col className="w-40" /></colgroup>
              <thead className={cn(thead, 'hidden sm:table-header-group')}>
                <tr>
                  <th className="px-3 py-2.5">{modo === 'cliente' ? 'Cliente' : 'Bodega / cliente'}</th>
                  <th className="px-4 py-2.5 text-right">Cantidad kg</th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group">
                {filas.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onElegir(c.cliente, c.bodega)}
                    className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] border-t border-border transition-colors odd:bg-muted/20 hover:bg-primary/5 sm:table-row"
                  >
                    <td className="col-span-2 min-w-0 break-words px-4 pb-1 pt-4 sm:py-4">
                      <button className="text-left font-bold uppercase hover:text-primary hover:underline" onClick={() => onElegir(c.cliente, c.bodega)}>{c.nombre}</button>
                      {c.bodega && <div className="mt-1 text-xs text-muted-foreground">{c.cliente.nombre}</div>}
                    </td>
                    <td className="col-span-2 self-center px-4 py-3 tabular-nums sm:text-right">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:hidden">Disponible</span>
                      <span className="text-lg font-bold text-primary">{formatKg(c.kg)}</span>
                      <span className="ml-1 text-xs text-muted-foreground sm:hidden">kg</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <table className={cn('w-full table-fixed text-sm', tfoot)}>
            <colgroup><col /><col className="w-28 sm:w-40" /></colgroup>
            <tfoot>
              <tr className="font-bold">
                <td className="px-4 py-3 uppercase">Totales</td>
                <td className="px-4 py-3 text-right text-base tabular-nums text-primary">{formatKg(filas.reduce((s, c) => s + c.kg, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}
    </section>
  );
}

function ListaProductos({
  tipo,
  cliente,
  bodega,
  onVolver,
  onElegir,
  onMover,
}: {
  tipo: TipoInventarioBodega;
  cliente: ClienteSel;
  bodega: BodegaRef | null;
  onVolver: () => void;
  onElegir: (productId: string) => void;
  onMover: (productIds: string[]) => void;
}) {
  const datos = useProductosCliente(cliente.id, tipo);
  const [busqueda, setBusqueda] = useState('');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const q = busqueda.trim().toLowerCase();
  const productos = (datos.data?.productos ?? []).flatMap((p) => {
    if (!bodega) return [p];
    const stock = p.porBodega.find((b) => b.bodegaId === bodega.id);
    return stock ? [{ ...p, piezas: stock.piezas, kg: stock.kg }] : [];
  });
  const filas = productos.filter((p) => !q || `${p.codigo} ${p.nombre}`.toLowerCase().includes(q));
  const seleccionados = productos.filter((p) => marcados.has(p.productId));
  function alternar(id: string) {
    setMarcados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="flex min-h-[28rem] min-w-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm lg:min-h-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/30 p-3">
        <Button variant="outline" className="h-10 gap-2 px-4 text-sm font-semibold" onClick={onVolver}>
          <ArrowLeft className="size-4 shrink-0" /> {bodega ? 'Bodegas' : 'Clientes'}
        </Button>
        <span className="max-w-[20rem] truncate text-base font-bold uppercase">{cliente.nombre}</span>
        <Buscador value={busqueda} onChange={setBusqueda} placeholder="Buscar producto o código…" />
        <Refrescar onClick={() => datos.refetch()} cargando={datos.isFetching} />
        <Button className="h-11 w-full rounded-lg px-5 font-semibold sm:w-auto" disabled={!seleccionados.length} onClick={() => onMover(seleccionados.map((p) => p.productId))}>
          <ArrowRightLeft className="size-4" /> Mover de bodega
        </Button>
      </div>
      {datos.isLoading ? (
        <Cargando />
      ) : datos.isError ? (
        <ErrorConsulta onReintentar={() => void datos.refetch()} />
      ) : !filas.length ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {q ? 'Ningún producto coincide con la búsqueda.' : 'Este cliente ya no tiene producto disponible en bodega.'}
        </p>
      ) : (
        <>
          <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
            <table className="w-full table-fixed text-sm">
              <colgroup><col className="w-10" /><col /><col className="w-16 sm:w-24" /><col className="w-24 sm:w-40" /></colgroup>
              <thead className={thead}>
                <tr>
                  <th className="px-2 py-2.5"><span className="sr-only">Seleccionar producto</span></th>
                  <th className="px-3 py-2.5">Producto</th>
                  <th className="px-4 py-2.5 text-right">Piezas</th>
                  <th className="px-4 py-2.5 text-right">Cantidad kg</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((p) => (
                  <tr
                    key={p.productId}
                    onClick={() => onElegir(p.productId)}
                    className={cn('cursor-pointer border-t border-border transition-colors', marcados.has(p.productId) ? 'bg-primary/10 hover:bg-primary/15' : 'odd:bg-muted/20 hover:bg-primary/5')}
                  >
                    <td className="px-2 py-3"><Check checked={marcados.has(p.productId)} onChange={() => alternar(p.productId)} /></td>
                    <td className="break-words px-3 py-3">
                      <span className="mb-1 block font-mono text-xs font-semibold text-primary">{p.codigo}</span>
                      <button className="text-left font-semibold uppercase hover:underline" onClick={() => onElegir(p.productId)}>{p.nombre}</button>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{p.piezas}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKg(p.kg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <table className={cn('w-full table-fixed text-sm', tfoot)}>
            <colgroup><col className="w-10" /><col /><col className="w-16 sm:w-24" /><col className="w-24 sm:w-40" /></colgroup>
            <tfoot>
              <tr className="font-bold">
                <td />
                <td className="px-3 py-3 uppercase">Totales</td>
                <td className="px-4 py-3 text-right tabular-nums">{filas.reduce((s, p) => s + p.piezas, 0)}</td>
                <td className="px-4 py-3 text-right text-base tabular-nums text-primary">{formatKg(filas.reduce((s, p) => s + p.kg, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}
    </section>
  );
}

interface OrdenProducto {
  clave: string;
  opNumber: number;
  fechaSacrificio: string | null;
  fechaProduccion: string;
  fechaVencimiento: string | null;
  etiquetas: EtiquetaProducto[];
  kg: number;
  ordenTipo?: 'beneficio' | 'recibo';
}

function DetalleProducto({ cliente, bodega, productId, onVolver, tipo }: {
  cliente: ClienteSel; bodega: BodegaRef | null; productId: string; onVolver: () => void; tipo: TipoInventarioBodega;
}) {
  const esCanales = tipo === 'canales';
  const resumen = useProductosCliente(cliente.id, tipo);
  const producto = resumen.data?.productos.find((p) => p.productId === productId) ?? null;
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [ordenAbierta, setOrdenAbierta] = useState<string | null>(null);
  const [canastillasAbiertas, setCanastillasAbiertas] = useState<Set<string>>(new Set());
  const [seleccionMovimiento, setSeleccionMovimiento] = useState<SeleccionMovimiento | null>(null);

  const datos = useEtiquetasCliente(cliente.id, bodega?.id, true, tipo);
  const disponibles = datos.data ?? [];
  const etiquetas = useMemo(() => disponibles.filter((e) => e.productId === productId), [disponibles, productId]);

  const ordenes = useMemo(() => {
    const map = new Map<string, OrdenProducto>();
    for (const e of etiquetas) {
      // Una OP puede tener lotes con fechas diferentes: no se mezclan sus vencimientos.
      const clave = JSON.stringify([e.productionOrderId, e.fechaSacrificio, e.fechaProduccion, e.fechaVencimiento]);
      const u = map.get(clave) ?? {
        clave,
        opNumber: e.opNumber,
        ordenTipo: e.ordenTipo,
        fechaSacrificio: e.fechaSacrificio,
        fechaProduccion: e.fechaProduccion,
        fechaVencimiento: e.fechaVencimiento,
        etiquetas: [],
        kg: 0,
      };
      u.etiquetas.push(e);
      u.kg += e.netoKg;
      map.set(clave, u);
    }
    return [...map.values()];
  }, [etiquetas]);

  const canastillasProducto = useMemo(() => {
    const map = new Map<string, { clave: string; codigo: string; etiquetas: EtiquetaProducto[]; kg: number }>();
    for (const e of disponibles) {
      const clave = e.canastillaId ?? e.id;
      const g = map.get(clave) ?? {
        clave, codigo: e.canastillaId ? e.canastillaCodigo ?? 'Sin código' : `Sin canastilla · ${e.codigo ?? 'Sin código'}`,
        etiquetas: [], kg: 0,
      };
      g.etiquetas.push(e);
      g.kg += e.netoKg;
      map.set(clave, g);
    }
    return [...map.values()].filter((g) => g.etiquetas.some((e) => e.productId === productId));
  }, [disponibles, productId]);
  const seleccionadas = disponibles.filter((e) => (esCanales || e.canastillaId) && marcadas.has(e.id));
  const canastillasSeleccionadas = new Set(seleccionadas.map((e) => e.canastillaId)).size;
  const kgSel = seleccionadas.reduce((s, e) => s + e.netoKg, 0);
  const ordenActual = ordenes.find((o) => o.clave === ordenAbierta) ?? null;
  const canastillasVisibles = ordenActual
    ? canastillasProducto.filter((g) => g.etiquetas.some((e) => ordenActual.etiquetas.some((o) => o.id === e.id)))
    : canastillasProducto;
  const visibles = ordenActual ? esCanales ? ordenActual.etiquetas : canastillasVisibles.flatMap((g) => g.etiquetas) : etiquetas;
  const idsMovibles = (filas: EtiquetaProducto[]) => {
    if (esCanales) return filas.map((e) => e.id);
    const canastillas = new Set(filas.map((e) => e.canastillaId).filter(Boolean));
    return disponibles
      .filter((e) => !!e.canastillaId && canastillas.has(e.canastillaId))
      .map((e) => e.id);
  };
  const visiblesIds = idsMovibles(visibles);

  const alternar = (ids: string[]) =>
    setMarcadas((prev) => {
      const next = new Set(prev);
      const todas = ids.every((id) => next.has(id));
      ids.forEach((id) => (todas ? next.delete(id) : next.add(id)));
      return next;
    });
  const estado = (ids: string[]) => {
    const n = ids.filter((id) => marcadas.has(id)).length;
    return { checked: n > 0 && n === ids.length, indeterminate: n > 0 && n < ids.length };
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-none flex-col gap-3 lg:flex-1">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-primary/20 bg-card px-4 py-3 shadow-sm">
        <Button variant="outline" className="h-11 gap-2 px-4 text-sm font-semibold" onClick={onVolver}>
          <ArrowLeft className="size-4 shrink-0" /> Productos
        </Button>
        <div className="hidden h-10 w-px bg-border sm:block" />
        <div className="min-w-0 max-w-[16rem] shrink-0">
          <div className="truncate text-base font-bold uppercase leading-tight text-primary">{producto?.nombre ?? '…'}</div>
          <div className="truncate text-xs text-muted-foreground">
            <span className="font-mono">{producto?.codigo}</span> · <span className="uppercase">{cliente.nombre}</span>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:ml-auto sm:w-auto">
          <span role="status" aria-label="Acumulado de selección" className={cn('text-sm tabular-nums', seleccionadas.length ? 'font-semibold text-primary' : 'text-muted-foreground')}>
            {esCanales ? `${seleccionadas.length} ${seleccionadas.length === 1 ? 'pieza' : 'piezas'}` : `${canastillasSeleccionadas} ${canastillasSeleccionadas === 1 ? 'canastilla' : 'canastillas'}`} · {formatKg(kgSel)} kg
          </span>
          <Button
            className="h-11 flex-1 gap-2 rounded-lg px-5 text-sm font-semibold sm:flex-none"
            disabled={!seleccionadas.length || datos.isFetching || datos.isError || resumen.isError}
            onClick={() => setSeleccionMovimiento({
              tipo: 'etiquetas', clienteId: cliente.id, cliente: cliente.nombre,
              bodegaId: bodega?.id, etiquetaIds: seleccionadas.map((e) => e.id),
            })}
          >
            <ArrowRightLeft className="size-5 shrink-0" /> Mover de bodega
          </Button>
        </div>
      </div>

      <section className="flex min-h-[28rem] flex-1 flex-col rounded-xl border border-border bg-card shadow-sm lg:min-h-0">
        {resumen.isLoading || datos.isLoading ? (
          <Cargando />
        ) : resumen.isError || datos.isError ? (
          <ErrorConsulta onReintentar={() => { void resumen.refetch(); void datos.refetch(); }} />
        ) : !etiquetas.length ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-sm text-muted-foreground">
            <Package className="size-10 opacity-40" />
            Este producto ya no tiene piezas disponibles{bodega ? ` en ${bodega.nombre}` : ''}.
          </div>
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-muted/30 px-3 py-2.5">
              {ordenActual && (
                <Button variant="outline" className="h-10" onClick={() => setOrdenAbierta(null)}>
                  <ArrowLeft className="size-4" /> Órdenes
                </Button>
              )}
              <span className="flex-1 text-sm font-semibold">
                {ordenActual ? `${esCanales ? 'Piezas' : 'Canastillas'} · Orden ${ordenActual.opNumber}` : esCanales ? 'Órdenes de beneficio / recibo' : 'Órdenes de producción'}
              </span>
              <Refrescar onClick={() => datos.refetch()} cargando={datos.isFetching} />
            </div>
            <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
              {ordenActual && esCanales ? (
                <table className="w-full min-w-[480px] text-sm">
                  <thead className={thead}><tr>
                    <th className="w-12 p-3"><Check label="Seleccionar todo" {...estado(visiblesIds)} onChange={() => alternar(visiblesIds)} /></th>
                    <th className="p-3">Pieza / etiqueta</th><th className="p-3">Estado</th><th className="p-3 text-right">Cant.(kg)</th>
                  </tr></thead>
                  <tbody>
                    {ordenActual.etiquetas.map((e) => (
                      <tr key={e.id} onClick={() => alternar([e.id])} className={cn('cursor-pointer border-t border-border', marcadas.has(e.id) ? 'bg-primary/10' : 'odd:bg-muted/20 hover:bg-primary/5')}>
                        <td className="p-3"><Check label={`Seleccionar pieza ${e.codigo ?? e.pieza}`} checked={marcadas.has(e.id)} onChange={() => alternar([e.id])} /></td>
                        <td className="p-3"><span className="block font-mono font-semibold">{e.codigo ?? '—'}</span><span className="text-xs text-muted-foreground">{e.productNombre}</span></td>
                        <td className="p-3"><Badge tone={marcadas.has(e.id) ? 'neutral' : 'success'}>{marcadas.has(e.id) ? 'Seleccionada' : 'Disponible'}</Badge></td>
                        <td className="p-3 text-right tabular-nums">{formatKg(e.netoKg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : ordenActual ? (
                <table className="w-full min-w-[480px] text-sm">
                  <thead className={thead}><tr>
                    <th className="w-12 p-3">{visiblesIds.length > 0 && <Check label="Seleccionar todo" {...estado(visiblesIds)} onChange={() => alternar(visiblesIds)} />}</th>
                    <th className="p-3">Canastilla</th><th className="p-3 text-right">Piezas</th><th className="p-3 text-right">Cant.(kg)</th>
                  </tr></thead>
                  <tbody>
                    {canastillasVisibles.map((g) => {
                      const ids = idsMovibles(g.etiquetas);
                      const abierta = canastillasAbiertas.has(g.clave);
                      return (
                        <Fragment key={g.clave}>
                          <tr className={cn('cursor-pointer border-t border-border transition-colors', estado(ids).checked ? 'bg-primary/10 hover:bg-primary/15' : abierta ? 'bg-primary/5' : 'hover:bg-primary/5')} onClick={() => setCanastillasAbiertas((prev) => {
                            const next = new Set(prev);
                            if (next.has(g.clave)) next.delete(g.clave);
                            else next.add(g.clave);
                            return next;
                          })}>
                            <td className="p-3">{ids.length > 0 && <Check {...estado(ids)} onChange={() => alternar(ids)} />}</td>
                            <td className="p-3">
                              <button className="flex items-center gap-2 text-left font-semibold text-primary" aria-expanded={abierta}>
                                {abierta ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                                {g.codigo}
                              </button>
                              <Badge tone={!ids.length ? 'warning' : estado(ids).checked ? 'neutral' : 'success'} className="ml-6 mt-1.5 gap-1 text-[10px]">
                                <span className="size-1.5 rounded-full bg-current" />
                                {!ids.length ? 'No trasladable' : estado(ids).checked ? 'Seleccionada' : 'Disponible'}
                              </Badge>
                            </td>
                            <td className="p-3 text-right tabular-nums">{g.etiquetas.length}</td>
                            <td className="p-3 text-right tabular-nums">{formatKg(g.kg)}</td>
                          </tr>
                          {abierta && (
                            <>
                              <tr className="border-t border-primary/10 bg-primary/5 text-xs font-semibold text-primary">
                                <td />
                                <td className="py-2 pl-14 pr-3">Etiqueta / producto · Solo consulta</td>
                                <td className="p-2 text-right">Orden No.</td>
                                <td className="p-2 text-right">Cant.(kg)</td>
                              </tr>
                              {g.etiquetas.map((e) => (
                                <tr key={e.id} className="border-t border-border/50 bg-muted/20 text-xs">
                                  <td />
                                  <td className="py-2 pl-14 pr-3">
                                    <span className="block break-all font-mono">{e.codigo ?? '—'}</span>
                                    <span className="text-muted-foreground">{e.productCodigo} · {e.productNombre}</span>
                                  </td>
                                  <td className="p-2 text-right tabular-nums">{e.opNumber}</td>
                                  <td className="p-2 text-right tabular-nums">{formatKg(e.netoKg)}</td>
                                </tr>
                              ))}
                            </>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className={cn('w-full text-sm', esCanales ? 'min-w-[640px]' : 'min-w-[980px]')}>
                  <thead className={thead}>
                    <tr>
                      <th className="p-3">{visiblesIds.length > 0 && <Check label="Seleccionar todo" {...estado(visiblesIds)} onChange={() => alternar(visiblesIds)} />}</th>
                      <th className="p-3">No.</th><th className="p-3">Orden No.</th>
                      <th className="p-3 text-right">Piezas</th><th className="p-3 text-right">Cant.(kg)</th>
                      <th className="p-3">{esCanales ? 'Fec. beneficio / recibo' : 'Fec. sacrificio'}</th>
                      {!esCanales && <><th className="p-3">Fec. producción</th><th className="p-3">Fec. vencimiento</th><th className="p-3 text-right">Días</th></>}
                      <th className="p-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ordenes.map((o, i) => {
                      const dias = diasVence(o.fechaVencimiento);
                      const ids = idsMovibles(o.etiquetas);
                      return (
                        <tr key={o.clave} onClick={() => setOrdenAbierta(o.clave)} className={cn('cursor-pointer border-t border-border transition-colors', estado(ids).checked ? 'bg-primary/10' : 'odd:bg-muted/20 hover:bg-primary/5')}>
                          <td className="p-3">{ids.length > 0 && <Check {...estado(ids)} onChange={() => alternar(ids)} />}</td>
                          <td className="p-3 tabular-nums">{String(i + 1).padStart(2, '0')}</td>
                          <td className="p-3"><button className="rounded-lg border border-primary/15 bg-primary/5 px-3 py-1.5 font-bold text-primary hover:bg-primary/10" onClick={() => setOrdenAbierta(o.clave)}>{esCanales ? o.ordenTipo === 'recibo' ? 'RC' : 'OB' : ''}{o.opNumber}</button></td>
                          <td className="p-3 text-right tabular-nums">{o.etiquetas.length}</td>
                          <td className="p-3 text-right font-semibold tabular-nums">{formatKg(o.kg)}</td>
                          <td className="whitespace-nowrap p-3">{esCanales && o.ordenTipo === 'recibo' ? o.fechaProduccion : o.fechaSacrificio ?? '—'}</td>
                          {!esCanales && <><td className="whitespace-nowrap p-3">{o.fechaProduccion}</td>
                          <td className="whitespace-nowrap p-3">{o.fechaVencimiento ?? '—'}</td>
                          <td className="p-3 text-right tabular-nums">{dias ?? '—'}</td></>}
                          <td className="whitespace-nowrap p-3">
                            <Badge tone={esCanales ? 'success' : dias == null ? 'neutral' : dias <= 4 ? 'danger' : dias === 5 ? 'warning' : 'success'} className="gap-1.5 px-3 py-1 font-semibold">
                              <span className="size-1.5 rounded-full bg-current" />
                              {esCanales ? 'Disponible' : dias == null ? 'Sin fecha' : dias < 0 ? 'Vencido' : dias === 0 ? 'Vence hoy' : dias <= 5 ? 'Por vencer' : 'Vigente'}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className={cn('flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm font-bold', tfoot)}>
              <span className="uppercase">Totales</span>
              <div className="flex gap-6 tabular-nums">
                <span>{visibles.length} pieza(s)</span>
                <span className="text-base text-primary">{formatKg(visibles.reduce((s, e) => s + e.netoKg, 0))} kg</span>
              </div>
            </div>
          </>
        )}
      </section>

      {seleccionMovimiento && (
        <MovimientoBodegaDialog tipo={tipo} seleccion={seleccionMovimiento} onClose={() => setSeleccionMovimiento(null)}
          onSuccess={() => { setSeleccionMovimiento(null); setMarcadas(new Set()); }} />
      )}
    </div>
  );
}

function Historial({ tipo }: { tipo: TipoInventarioBodega }) {
  const historial = useHistorialBodega(true, tipo);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const filas = historial.data ?? [];
  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b border-border bg-muted/30 p-3">
        <History className="size-5 text-primary" />
        <span className="flex-1 font-semibold">Movimientos entre bodegas</span>
        <Refrescar onClick={() => historial.refetch()} cargando={historial.isFetching} />
      </div>
      {historial.isLoading ? (
        <Cargando />
      ) : historial.isError ? (
        <div role="alert" className="flex flex-col items-center gap-3 p-10 text-sm text-destructive">
          No se pudo cargar el historial de traslados.
          <Button variant="outline" onClick={() => void historial.refetch()}>Reintentar</Button>
        </div>
      ) : !filas.length ? (
        <p className="p-10 text-center text-sm text-muted-foreground">Aún no hay movimientos entre bodegas.</p>
      ) : (
        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className={thead}>
              <tr>
                <th className="px-4 py-2.5">Remisión</th>
                <th className="px-4 py-2.5">Fecha y hora</th>
                <th className="px-4 py-2.5">Cliente</th>
                <th className="px-4 py-2.5">Origen → Destino</th>
                <th className="px-4 py-2.5 text-right">Piezas</th>
                <th className="px-4 py-2.5 text-right">Cantidad kg</th>
                <th className="px-4 py-2.5">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((m) => (
                <tr key={m.id} onClick={() => setDetalleId(m.id)} className="cursor-pointer border-t border-border odd:bg-muted/20 hover:bg-primary/5">
                  <td className="px-4 py-3">
                    <button className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" onClick={() => setDetalleId(m.id)} aria-label={`Ver detalle del traslado TBB${m.tbbNumber}`}>
                      <Badge tone="neutral" className="gap-1.5 whitespace-nowrap py-1 font-bold">TBB{m.tbbNumber}<ChevronRight className="size-3.5" /></Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3">{formatDateTime(m.createdAt)}</td>
                  <td className="px-4 py-3 font-semibold uppercase">{m.cliente}</td>
                  <td className="px-4 py-3">
                    {m.origen} <ArrowRight className="mx-1 inline size-3.5 text-primary" /> <b>{m.destino}</b>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{m.etiquetas}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKg(m.netoKg)}</td>
                  <td className="px-4 py-3">{m.usuario}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {detalleId && <DetalleMovimientoBodegaDialog key={detalleId} tipo={tipo} id={detalleId} onClose={() => setDetalleId(null)} />}
    </section>
  );
}
