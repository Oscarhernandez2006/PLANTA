import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ChevronRight,
  History,
  LoaderCircle,
  Package,
  RefreshCw,
  Search,
} from 'lucide-react';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn, formatDateTime, formatKg } from '@/lib/utils';
import {
  useEtiquetasProducto,
  useHistorialBodega,
  useMoverEtiquetas,
  useOpsEnBodega,
  useProductosCliente,
  type EtiquetaProducto,
  type ResultadoMovimiento,
} from './api';

type ClienteSel = { id: string; nombre: string };

const opLabel = (n: number) => `OP${String(n).padStart(7, '0')}`;

function mensajeError(e: unknown) {
  if (isAxiosError(e)) {
    const m = e.response?.data?.message;
    if (Array.isArray(m)) return m.join(' ');
    if (typeof m === 'string') return m;
  }
  return 'No se pudo hacer el movimiento.';
}

function Check({ checked, indeterminate, onChange }: { checked: boolean; indeterminate?: boolean; onChange: () => void }) {
  return (
    <input
      type="checkbox"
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
    <div className="relative min-w-[16rem] flex-1">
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

const thead = 'sticky top-0 z-10 bg-muted/90 text-left text-xs uppercase text-muted-foreground backdrop-blur';
const tfoot = 'sticky bottom-0 z-10 bg-muted shadow-[0_-1px_0_var(--border)]';

export function TrasladoBodegasPage() {
  const [vista, setVista] = useState<'nuevo' | 'historial'>('nuevo');
  const [cliente, setCliente] = useState<ClienteSel | null>(null);
  const [productoId, setProductoId] = useState<string | null>(null);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <ArrowRightLeft className="size-9 text-primary" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Traslado entre bodegas</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Mueve canastillas y etiquetas de un cliente a otra de sus bodegas.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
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

      {vista === 'historial' ? (
        <Historial />
      ) : cliente && productoId ? (
        <DetalleProducto cliente={cliente} productId={productoId} onVolver={() => setProductoId(null)} />
      ) : cliente ? (
        <ListaProductos cliente={cliente} onVolver={() => setCliente(null)} onElegir={setProductoId} />
      ) : (
        <ListaClientes onElegir={setCliente} />
      )}
    </div>
  );
}

function ListaClientes({ onElegir }: { onElegir: (c: ClienteSel) => void }) {
  const ops = useOpsEnBodega();
  const [busqueda, setBusqueda] = useState('');
  const q = busqueda.trim().toLowerCase();

  const clientes = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string; kg: number }>();
    for (const o of ops.data ?? []) {
      const c = map.get(o.clienteId) ?? { id: o.clienteId, nombre: o.cliente, kg: 0 };
      c.kg += o.netoKg;
      map.set(o.clienteId, c);
    }
    return [...map.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [ops.data]);
  const filas = clientes.filter((c) => !q || c.nombre.toLowerCase().includes(q));

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <Buscador value={busqueda} onChange={setBusqueda} placeholder="Buscar cliente…" />
        <Refrescar onClick={() => ops.refetch()} cargando={ops.isFetching} />
      </div>
      {ops.isLoading ? (
        <Cargando />
      ) : !filas.length ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {q ? 'Ningún cliente coincide con la búsqueda.' : 'Ningún cliente tiene producto disponible en bodega.'}
        </p>
      ) : (
        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className={thead}>
              <tr>
                <th className="px-4 py-2.5">Cliente</th>
                <th className="px-4 py-2.5 text-right">Cantidad kg</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => onElegir({ id: c.id, nombre: c.nombre })}
                  className="cursor-pointer border-t border-border transition-colors hover:bg-primary/5"
                >
                  <td className="px-4 py-3 font-semibold uppercase">{c.nombre}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKg(c.kg)}</td>
                  <td className="px-2 py-3 text-muted-foreground">
                    <ArrowRight className="size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={tfoot}>
              <tr className="font-bold">
                <td className="px-4 py-3 uppercase">Totales</td>
                <td className="px-4 py-3 text-right text-base tabular-nums text-primary">{formatKg(filas.reduce((s, c) => s + c.kg, 0))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

function ListaProductos({
  cliente,
  onVolver,
  onElegir,
}: {
  cliente: ClienteSel;
  onVolver: () => void;
  onElegir: (productId: string) => void;
}) {
  const datos = useProductosCliente(cliente.id);
  const [busqueda, setBusqueda] = useState('');
  const q = busqueda.trim().toLowerCase();
  const filas = (datos.data?.productos ?? []).filter((p) => !q || `${p.codigo} ${p.nombre}`.toLowerCase().includes(q));

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
        <Button variant="outline" className="h-10 gap-2 px-4 text-sm font-semibold" onClick={onVolver}>
          <ArrowLeft className="size-4 shrink-0" /> Clientes
        </Button>
        <span className="max-w-[20rem] truncate text-base font-bold uppercase">{cliente.nombre}</span>
        <Buscador value={busqueda} onChange={setBusqueda} placeholder="Buscar producto o código…" />
        <Refrescar onClick={() => datos.refetch()} cargando={datos.isFetching} />
      </div>
      {datos.isLoading ? (
        <Cargando />
      ) : !filas.length ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {q ? 'Ningún producto coincide con la búsqueda.' : 'Este cliente ya no tiene producto disponible en bodega.'}
        </p>
      ) : (
        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className={thead}>
              <tr>
                <th className="px-4 py-2.5">Producto</th>
                <th className="px-4 py-2.5 text-right">Piezas</th>
                <th className="px-4 py-2.5 text-right">Cantidad kg</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => (
                <tr
                  key={p.productId}
                  onClick={() => onElegir(p.productId)}
                  className="cursor-pointer border-t border-border transition-colors hover:bg-primary/5"
                >
                  <td className="px-4 py-3">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{p.codigo}</span>
                    <span className="font-semibold uppercase">{p.nombre}</span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.piezas}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKg(p.kg)}</td>
                  <td className="px-2 py-3 text-muted-foreground">
                    <ArrowRight className="size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={tfoot}>
              <tr className="font-bold">
                <td className="px-4 py-3 uppercase">Totales</td>
                <td className="px-4 py-3 text-right tabular-nums">{filas.reduce((s, p) => s + p.piezas, 0)}</td>
                <td className="px-4 py-3 text-right text-base tabular-nums text-primary">{formatKg(filas.reduce((s, p) => s + p.kg, 0))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

interface UnidadMovible {
  clave: string;
  canastilla: boolean;
  codigo: string | null;
  tienda: string;
  opNumber: number;
  etiquetas: EtiquetaProducto[];
  kg: number;
}

const etiquetaCampo = 'text-[10px] font-semibold uppercase tracking-wide text-muted-foreground';
const selectCls =
  'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60';

function DetalleProducto({ cliente, productId, onVolver }: { cliente: ClienteSel; productId: string; onVolver: () => void }) {
  const resumen = useProductosCliente(cliente.id);
  const producto = resumen.data?.productos.find((p) => p.productId === productId) ?? null;
  const bodegas = resumen.data?.bodegas ?? [];
  const origenes = useMemo(
    () =>
      (producto?.porBodega ?? [])
        .map((pb) => ({ ...pb, bodega: bodegas.find((b) => b.id === pb.bodegaId) }))
        .filter((pb) => pb.bodega)
        .sort((a, b) => b.kg - a.kg),
    [producto, bodegas],
  );

  const [origenId, setOrigenId] = useState<string | null>(null);
  const [destinoId, setDestinoId] = useState('');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [exito, setExito] = useState<ResultadoMovimiento | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Por defecto, la bodega con más producto; si la elegida se vacía, se pasa a otra.
  useEffect(() => {
    if (!origenes.length) return;
    if (!origenId || !origenes.some((o) => o.bodegaId === origenId)) setOrigenId(origenes[0].bodegaId);
  }, [origenes, origenId]);

  const datos = useEtiquetasProducto(cliente.id, productId, origenId);
  const mover = useMoverEtiquetas();
  const etiquetas = datos.data ?? [];
  const origen = bodegas.find((b) => b.id === origenId) ?? null;
  const destinos = bodegas.filter((b) => b.id !== origenId);
  const destino = destinos.find((d) => d.id === destinoId) ?? null;

  const cambiarOrigen = (id: string) => {
    setOrigenId(id);
    setMarcadas(new Set());
    setAbiertas(new Set());
    if (destinoId === id) setDestinoId('');
    setError(null);
  };

  // Unidades que se pueden mover: cada canastilla completa; las etiquetas sin canastilla van solas.
  const unidades = useMemo(() => {
    const map = new Map<string, UnidadMovible>();
    for (const e of etiquetas) {
      const clave = e.canastillaId ?? e.id;
      const u = map.get(clave) ?? {
        clave,
        canastilla: !!e.canastillaId,
        codigo: e.canastillaId ? e.canastillaCodigo : e.codigo,
        tienda: e.tienda,
        opNumber: e.opNumber,
        etiquetas: [],
        kg: 0,
      };
      u.etiquetas.push(e);
      u.kg += e.netoKg;
      map.set(clave, u);
    }
    return [...map.values()];
  }, [etiquetas]);

  const seleccionadas = etiquetas.filter((e) => marcadas.has(e.id));
  const kgSel = seleccionadas.reduce((s, e) => s + e.netoKg, 0);
  const todasIds = etiquetas.map((e) => e.id);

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
  const abrir = (clave: string) =>
    setAbiertas((prev) => {
      const next = new Set(prev);
      if (next.has(clave)) next.delete(clave);
      else next.add(clave);
      return next;
    });

  const hacerMovimiento = () => {
    if (!origen || !destino || !seleccionadas.length) return;
    setError(null);
    mover.mutate(
      { origenBodegaId: origen.id, destinoBodegaId: destino.id, etiquetaIds: seleccionadas.map((e) => e.id) },
      {
        onSuccess: (r) => {
          setConfirmar(false);
          setMarcadas(new Set());
          setExito(r);
        },
        onError: (e) => {
          setConfirmar(false);
          setError(mensajeError(e));
          datos.refetch();
        },
      },
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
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
        <div className="ml-4 flex min-w-[24rem] flex-1 items-end gap-3">
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={etiquetaCampo}>Bodega origen</span>
            <select className={selectCls} value={origenId ?? ''} onChange={(e) => cambiarOrigen(e.target.value)} disabled={origenes.length < 2}>
              {origenes.map((o) => (
                <option key={o.bodegaId} value={o.bodegaId}>
                  {o.bodega!.code} · {o.bodega!.nombre} ({formatKg(o.kg)} kg)
                </option>
              ))}
            </select>
          </label>
          <div className="flex h-11 shrink-0 items-center">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ArrowRight className="size-4" />
            </span>
          </div>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={etiquetaCampo}>Bodega destino</span>
            <select className={selectCls} value={destinoId} onChange={(e) => setDestinoId(e.target.value)} disabled={!destinos.length}>
              <option value="">{destinos.length ? 'Selecciona la bodega…' : 'El cliente no tiene otras bodegas'}</option>
              {destinos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} · {d.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="w-[10.5rem] whitespace-nowrap text-right leading-tight">
            <div className={etiquetaCampo}>Seleccionadas</div>
            <div className="mt-1 text-lg font-bold tabular-nums">
              {seleccionadas.length}
              <span className="ml-1.5 text-sm font-medium text-muted-foreground">· {formatKg(kgSel)} kg</span>
            </div>
          </div>
          <Button
            className="h-11 gap-2 px-5 text-sm font-semibold"
            disabled={!destino || !seleccionadas.length || mover.isPending}
            onClick={() => setConfirmar(true)}
          >
            <ArrowRightLeft className="size-5 shrink-0" /> Hacer movimiento
          </Button>
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm font-medium text-destructive">{error}</div>
      )}

      <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
        {resumen.isLoading || (datos.isLoading && !!origenId) ? (
          <Cargando />
        ) : !etiquetas.length ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-sm text-muted-foreground">
            <Package className="size-10 opacity-40" />
            Este producto ya no tiene piezas disponibles{origen ? ` en ${origen.nombre}` : ''}.
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-border px-3 py-2.5">
              <Check {...estado(todasIds)} onChange={() => alternar(todasIds)} />
              <span className="flex-1 text-sm font-semibold">Todo el producto</span>
              <span className="text-xs text-muted-foreground">
                {unidades.length} canastilla(s) · {etiquetas.length} und · {formatKg(etiquetas.reduce((s, e) => s + e.netoKg, 0))} kg
              </span>
            </div>
            <ul className="scrollbar-app min-h-0 flex-1 space-y-1.5 overflow-auto p-2">
              {unidades.map((u) => {
                const ids = u.etiquetas.map((e) => e.id);
                const sel = ids.every((id) => marcadas.has(id));
                const abierta = abiertas.has(u.clave);
                return (
                  <li
                    key={u.clave}
                    className={cn('overflow-hidden rounded-lg border transition-colors', sel ? 'border-primary bg-primary/5' : 'border-border')}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => (u.canastilla ? abrir(u.clave) : alternar(ids))}
                      onKeyDown={(ev) => ev.key === 'Enter' && (u.canastilla ? abrir(u.clave) : alternar(ids))}
                      className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/40"
                    >
                      <Check {...estado(ids)} onChange={() => alternar(ids)} />
                      {u.canastilla ? (
                        <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground transition-transform', abierta && 'rotate-90')} />
                      ) : (
                        <span className="size-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-sm font-bold">
                          {u.codigo ?? '—'}
                          {!u.canastilla && <span className="ml-2 font-sans text-xs font-medium text-muted-foreground">Sin canastilla</span>}
                        </div>
                        <div className="truncate text-xs uppercase text-muted-foreground">
                          {opLabel(u.opNumber)} · {u.tienda}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-semibold tabular-nums">{formatKg(u.kg)} kg</div>
                        <div className="text-xs text-muted-foreground">{u.etiquetas.length} und</div>
                      </div>
                    </div>
                    {u.canastilla && abierta && (
                      <table className="w-full border-t border-border bg-muted/20 text-sm">
                        <thead className="text-left text-[11px] uppercase text-muted-foreground">
                          <tr>
                            <th className="py-1.5 pl-14 pr-3">Etiqueta</th>
                            <th className="px-3 py-1.5">Pieza</th>
                            <th className="px-3 py-1.5 text-right">Neto kg</th>
                          </tr>
                        </thead>
                        <tbody>
                          {u.etiquetas.map((e) => (
                            <tr key={e.id} className="border-t border-border/60">
                              <td className="py-1.5 pl-14 pr-3 font-mono">{e.codigo ?? '—'}</td>
                              <td className="px-3 py-1.5 tabular-nums">{e.pieza}</td>
                              <td className="px-3 py-1.5 text-right tabular-nums">{formatKg(e.netoKg)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <Dialog
        open={confirmar}
        onClose={() => !mover.isPending && setConfirmar(false)}
        title="Confirmar movimiento de bodega"
        acciones={
          <>
            <Button variant="outline" className="h-11" onClick={() => setConfirmar(false)} disabled={mover.isPending}>
              Cancelar
            </Button>
            <Button className="h-11" onClick={hacerMovimiento} disabled={mover.isPending}>
              {mover.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowRightLeft className="size-4" />} Hacer movimiento
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p>
            Se moverán <b>{seleccionadas.length}</b> pieza(s) · <b>{formatKg(kgSel)} kg</b> de <b className="uppercase">{producto?.nombre}</b>.
          </p>
          <div className="flex items-center gap-2 rounded-lg bg-muted/60 p-3 font-semibold">
            <span>{origen?.nombre}</span>
            <ArrowRight className="size-4 text-primary" />
            <span className="text-primary">{destino?.nombre}</span>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={!!exito}
        onClose={() => setExito(null)}
        title="Movimiento de bodega realizado con éxito"
        acciones={
          <Button className="h-11" onClick={() => setExito(null)}>
            Aceptar
          </Button>
        }
      >
        {exito && (
          <div className="flex items-start gap-3 text-sm">
            <CheckCircle2 className="size-10 shrink-0 text-emerald-600" />
            <div className="space-y-1">
              <p className="text-base font-bold">TBB{exito.tbbNumber}</p>
              <p>
                {exito.etiquetas} pieza(s) · {formatKg(exito.netoKg)} kg
              </p>
              <p>
                {exito.origen} → <b>{exito.destino}</b>
              </p>
              <p className="text-muted-foreground">{formatDateTime(exito.createdAt)}</p>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function Historial() {
  const historial = useHistorialBodega(true);
  const filas = historial.data ?? [];
  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b border-border p-3">
        <History className="size-5 text-primary" />
        <span className="flex-1 font-semibold">Movimientos entre bodegas</span>
        <Refrescar onClick={() => historial.refetch()} cargando={historial.isFetching} />
      </div>
      {historial.isLoading ? (
        <Cargando />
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
                <tr key={m.id} className="border-t border-border">
                  <td className="px-4 py-3 font-bold text-primary">TBB{m.tbbNumber}</td>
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
    </section>
  );
}
