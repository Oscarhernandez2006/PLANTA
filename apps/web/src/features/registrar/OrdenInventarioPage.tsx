import { useMemo, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleOff,
  ClipboardCheck,
  Inbox,
  LoaderCircle,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SupervisorPinDialog } from '@/components/ui/SupervisorPinDialog';
import { usePermiso } from '@/lib/permisos';
import { cn, formatFechaDia } from '@/lib/utils';
import type { OrdenDespachoStatus } from './orden-despacho-api';
import { formatOP } from './orden-produccion-api';
import type { EstadoOrdenGestion } from './orden-traslado-api';
import {
  formatOI,
  useAnularOrdenInventario,
  useCerrarOrdenInventario,
  useCreateOrdenInventario,
  useOpsConInventario,
  useOrdenInventarioDetalle,
  useOrdenInventarioNextNumber,
  useOrdenesInventario,
  usePuntearCanastilla,
  useQuitarPunteo,
  useReabrirOrdenInventario,
  type EstadoCanastillaOI,
  type OrdenInventarioGestion,
} from './orden-inventario-api';

const kg = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dia = (iso: string | null) => (iso ? formatFechaDia(iso.slice(0, 10)) : '—');
const fechaHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const mensajeApi = (err: unknown, porDefecto: string) => {
  const m = isAxiosError(err) ? err.response?.data?.message : null;
  return Array.isArray(m) ? m.join(' ') : typeof m === 'string' ? m : porDefecto;
};

const ESTADO: Record<EstadoOrdenGestion, { texto: string; clase: string; barra: string }> = {
  activo: { texto: 'Activa', clase: 'bg-emerald-100 text-emerald-800', barra: 'bg-emerald-500' },
  inactivo: { texto: 'Inactiva', clase: 'bg-muted text-muted-foreground', barra: 'bg-muted-foreground/40' },
  facturado: { texto: 'Cerrada', clase: 'bg-sky-100 text-sky-800', barra: 'bg-sky-500' },
  anulada: { texto: 'Anulada', clase: 'bg-red-100 text-red-700', barra: 'bg-red-500' },
};

const ESTADO_CANASTILLA: Record<EstadoCanastillaOI, { texto: string; clase: string }> = {
  punteada: { texto: 'Punteada', clase: 'bg-emerald-100 text-emerald-800' },
  pendiente: { texto: 'Pendiente', clase: 'bg-amber-100 text-amber-800' },
  salio: { texto: 'Salió', clase: 'bg-muted text-muted-foreground' },
};

const estadoDe = (o: { status: OrdenDespachoStatus; deletedAt: string | null }): EstadoOrdenGestion =>
  o.deletedAt ? 'anulada' : o.status;

function EstadoChip({ estado }: { estado: EstadoOrdenGestion }) {
  return <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold uppercase', ESTADO[estado].clase)}>{ESTADO[estado].texto}</span>;
}

function Avance({ punteadas, total }: { punteadas: number; total: number }) {
  const pct = total ? Math.round((punteadas / total) * 100) : 0;
  return (
    <div className="min-w-32">
      <div className="flex justify-between text-xs tabular-nums">
        <b>
          {punteadas} / {total}
        </b>
        <span className="text-muted-foreground">{pct}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', pct === 100 ? 'bg-emerald-500' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function OrdenInventarioPage() {
  const [estado, setEstado] = useState<EstadoOrdenGestion | undefined>('activo');
  const [busqueda, setBusqueda] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [page, setPage] = useState(1);
  const [nueva, setNueva] = useState(false);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const ordenes = useOrdenesInventario({ estado, search: busqueda, desde: desde || undefined, hasta: hasta || undefined, page });
  const r = ordenes.data?.resumen;
  const filas = ordenes.data?.data ?? [];
  const pag = ordenes.data?.pagination;

  function filtrar(e: EstadoOrdenGestion | undefined) {
    setEstado(e);
    setPage(1);
  }

  function avisar(texto: string) {
    setAviso(texto);
    window.setTimeout(() => setAviso(null), 4000);
  }

  const kpis: { key: EstadoOrdenGestion | undefined; titulo: string; valor: number | undefined; icon: typeof CircleCheck; tono: string }[] = [
    { key: 'activo', titulo: 'Activas', valor: r?.activas, icon: CircleCheck, tono: 'text-emerald-700' },
    { key: 'inactivo', titulo: 'Inactivas', valor: r?.inactivas, icon: CircleOff, tono: 'text-muted-foreground' },
    { key: 'facturado', titulo: 'Cerradas', valor: r?.cerradas, icon: Lock, tono: 'text-sky-700' },
    { key: 'anulada', titulo: 'Anuladas', valor: r?.anuladas, icon: Ban, tono: 'text-red-600' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {aviso && (
        <div className="pointer-events-none fixed left-1/2 top-24 z-50 w-[30rem] max-w-[calc(100vw-3rem)] -translate-x-1/2">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-emerald-700 shadow-lg animate-in fade-in-0 slide-in-from-top-2">
            <CheckCircle2 className="size-4 shrink-0" />
            <span className="flex-1">{aviso}</span>
          </div>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ClipboardCheck className="size-9 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Órdenes de Inventario</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Verifica (puntea) que las canastillas de una orden de producción estén en inventario.
              {r ? ` ${r.cerradasHoy} cerrada(s) hoy.` : ''}
            </p>
          </div>
        </div>
        <Button size="lg" className="h-11 w-full sm:w-auto" onClick={() => setNueva(true)}>
          <Plus className="size-5" />
          Nueva orden
        </Button>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.titulo}
            type="button"
            onClick={() => filtrar(estado === k.key ? undefined : k.key)}
            className={cn(
              'rounded-xl border bg-card px-4 py-3 text-left shadow-sm transition-colors hover:border-primary/40',
              estado === k.key ? 'border-primary ring-2 ring-primary/20' : 'border-border',
            )}
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <k.icon className={cn('size-4', k.tono)} />
              {k.titulo}
            </div>
            <div className={cn('mt-1 text-2xl font-bold tabular-nums sm:text-3xl', k.tono)}>{k.valor ?? '—'}</div>
          </button>
        ))}
      </div>

      <section className="flex min-h-[25rem] flex-1 flex-col rounded-xl border border-border bg-card shadow-sm">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar OI, OP o cliente"
              className="h-11 pl-10 text-base"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
            {[undefined, 'activo', 'inactivo', 'facturado', 'anulada'].map((e) => (
              <button
                key={e ?? 'todas'}
                type="button"
                onClick={() => filtrar(e as EstadoOrdenGestion | undefined)}
                className={cn(
                  'h-9 rounded-md px-3 text-sm font-medium transition-colors',
                  estado === e ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {e ? ESTADO[e as EstadoOrdenGestion].texto + 's' : 'Todas'}
              </button>
            ))}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
            Creada
            <Input type="date" className="h-10 w-36 sm:w-40" value={desde} onChange={(e) => (setDesde(e.target.value), setPage(1))} />
            <span>a</span>
            <Input type="date" className="h-10 w-36 sm:w-40" value={hasta} onChange={(e) => (setHasta(e.target.value), setPage(1))} />
          </label>
          {(desde || hasta) && (
            <Button variant="ghost" className="h-10 px-2" onClick={() => (setDesde(''), setHasta(''))} title="Quitar fechas">
              <X className="size-4" />
            </Button>
          )}
          <Button variant="outline" className="size-11 p-0" onClick={() => void ordenes.refetch()} disabled={ordenes.isFetching} title="Actualizar">
            <RefreshCw className={cn('size-5', ordenes.isFetching && 'animate-spin')} />
          </Button>
        </div>

        <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
          {ordenes.isLoading ? (
            <div className="flex justify-center p-10 text-muted-foreground">
              <LoaderCircle className="size-6 animate-spin" />
            </div>
          ) : !filas.length ? (
            <div className="m-4 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
              <Inbox className="size-8" />
              Ninguna orden coincide con los filtros.
            </div>
          ) : (
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="sticky top-0 z-10 bg-muted text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr className="[&>th]:h-10 [&>th]:px-3">
                  <th className="w-28">Orden</th>
                  <th>Orden de producción</th>
                  <th>Estado</th>
                  <th>Punteo</th>
                  <th>Creada</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filas.map((o) => (
                  <FilaOrden key={o.id} o={o} onAbrir={() => setDetalleId(o.id)} />
                ))}
              </tbody>
            </table>
          )}
        </div>

        {pag && pag.totalPages > 1 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-sm text-muted-foreground">
            <span>
              {pag.total} orden(es) · página {pag.page} de {pag.totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" className="h-10 sm:h-9" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="size-4" />
              </Button>
              <Button variant="outline" className="h-10 sm:h-9" disabled={page >= pag.totalPages} onClick={() => setPage((p) => p + 1)}>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </section>

      {nueva && (
        <NuevaOrdenDialog
          onClose={() => setNueva(false)}
          onCreada={(o) => {
            setNueva(false);
            avisar(`Orden ${formatOI(o.oiNumber)} creada.`);
            setDetalleId(o.id);
          }}
        />
      )}

      {detalleId && <DetalleOrdenDialog id={detalleId} onClose={() => setDetalleId(null)} onAviso={avisar} />}
    </div>
  );
}

function FilaOrden({ o, onAbrir }: { o: OrdenInventarioGestion; onAbrir: () => void }) {
  const e = estadoDe(o);
  return (
    <tr onClick={onAbrir} className="h-14 cursor-pointer transition-colors hover:bg-muted/40 [&>td]:px-3">
      <td className="relative">
        <span className={cn('absolute inset-y-0 left-0 w-1', ESTADO[e].barra)} />
        <span className="text-base font-bold tabular-nums text-primary">{formatOI(o.oiNumber)}</span>
      </td>
      <td className="max-w-96">
        <div className="truncate font-semibold uppercase">
          <span className="tabular-nums text-primary">{formatOP(o.productionOrder.opNumber)}</span> · {o.productionOrder.cliente.concepto}
        </div>
        <div className="text-xs text-muted-foreground">Proceso {dia(o.productionOrder.processDate)}</div>
      </td>
      <td>
        <EstadoChip estado={e} />
        {o.closedAt && <div className="mt-0.5 text-[11px] text-muted-foreground">{fechaHora(o.closedAt)}</div>}
      </td>
      <td>
        <Avance punteadas={o.punteadas} total={o.canastillas} />
      </td>
      <td className="text-xs uppercase text-muted-foreground">
        {o.creadaPor}
        <div className="normal-case">{fechaHora(o.createdAt)}</div>
      </td>
      <td className="text-muted-foreground">
        <ChevronRight className="size-5" />
      </td>
    </tr>
  );
}

function NuevaOrdenDialog({
  onClose,
  onCreada,
}: {
  onClose: () => void;
  onCreada: (o: { id: string; oiNumber: number }) => void;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [opId, setOpId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = useOrdenInventarioNextNumber();
  const ops = useOpsConInventario(busqueda);
  const crear = useCreateOrdenInventario();
  const lista = ops.data ?? [];
  const elegida = lista.find((o) => o.id === opId);

  async function guardar() {
    if (!opId) return;
    setError(null);
    try {
      onCreada(await crear.mutateAsync(opId));
    } catch (err) {
      setError(mensajeApi(err, 'No se pudo crear la orden de inventario.'));
    }
  }

  return (
    <Dialog open onClose={onClose} title="Nueva orden de inventario" className="max-w-2xl">
      <div className="space-y-4">
        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">OI N.º</div>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-primary sm:text-3xl">{next.data ? formatOI(next.data.next) : '—'}</p>
          <p className="text-xs text-muted-foreground">
            Se asigna al guardar. La orden toma las canastillas de la OP que siguen en inventario (sin despachar ni trasladar).
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar OP o cliente"
            className="h-11 pl-10 text-base"
          />
        </div>

        <div className="scrollbar-app max-h-80 overflow-auto rounded-lg border border-border">
          {ops.isLoading ? (
            <div className="flex justify-center p-6 text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
            </div>
          ) : !lista.length ? (
            <p className="p-6 text-center text-sm text-muted-foreground">No hay órdenes de producción con canastillas en inventario.</p>
          ) : (
            <ul className="divide-y divide-border">
              {lista.map((o) => {
                const bloqueada = o.oiAbierta !== null;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      disabled={bloqueada}
                      onClick={() => setOpId(o.id)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        opId === o.id ? 'bg-primary/10' : 'hover:bg-muted/50',
                        bloqueada && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <span className="w-24 shrink-0 text-base font-bold tabular-nums text-primary">{formatOP(o.opNumber)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold uppercase">{o.cliente.concepto}</span>
                        <span className="text-xs text-muted-foreground">
                          Proceso {dia(o.processDate)}
                          {bloqueada && ` · ya tiene la ${formatOI(o.oiAbierta!)} abierta`}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs tabular-nums">
                        <b className="text-sm">{o.canastillas}</b> canastillas
                        <div className="text-muted-foreground">{kg(o.netoKg)} kg</div>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void guardar()} disabled={!elegida || crear.isPending}>
            {crear.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
            {elegida ? `Crear OI de ${formatOP(elegida.opNumber)}` : 'Crear orden'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function DetalleOrdenDialog({ id, onClose, onAviso }: { id: string; onClose: () => void; onAviso: (texto: string) => void }) {
  const { data: o, isLoading } = useOrdenInventarioDetalle(id);
  const puntear = usePuntearCanastilla(id);
  const quitar = useQuitarPunteo(id);
  const cerrar = useCerrarOrdenInventario();
  const anular = useAnularOrdenInventario();
  const reabrir = useReabrirOrdenInventario();
  const { exigir } = usePermiso('/orden-inventario');
  const [codigo, setCodigo] = useState('');
  const [lectura, setLectura] = useState<{ ok: boolean; texto: string } | null>(null);
  const [filtro, setFiltro] = useState<EstadoCanastillaOI | 'todas'>('todas');
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [pedirMotivo, setPedirMotivo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [pin, setPin] = useState<'anular' | 'reabrir' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const estado = o ? estadoDe(o) : null;
  const items = useMemo(() => o?.items ?? [], [o]);
  const cuenta = (e: EstadoCanastillaOI) => items.filter((i) => i.estado === e).length;
  const punteadas = cuenta('punteada');
  const visibles = filtro === 'todas' ? items : items.filter((i) => i.estado === filtro);
  const activa = estado === 'activo';

  async function enviarCodigo(e: React.FormEvent) {
    e.preventDefault();
    const c = codigo.trim();
    if (!c || puntear.isPending) return;
    setCodigo('');
    try {
      const r = await puntear.mutateAsync(c);
      setLectura({
        ok: true,
        texto: `${c} · ${r.item.productoCodigo} - ${r.item.productoNombre} · canastilla ${r.item.canastillaNumero} (${r.punteadas}/${r.total})`,
      });
    } catch (err) {
      setLectura({ ok: false, texto: mensajeApi(err, 'No se pudo puntear la canastilla.') });
    }
    inputRef.current?.focus();
  }

  async function cerrarOrden() {
    if (!o) return;
    setError(null);
    try {
      const r = await cerrar.mutateAsync(o.id);
      setConfirmarCierre(false);
      onAviso(
        `Orden ${formatOI(o.oiNumber)} cerrada${r.faltantes ? ` con ${r.faltantes} canastilla(s) faltante(s)` : ' completa'}.`,
      );
    } catch (err) {
      setError(mensajeApi(err, 'No se pudo cerrar la orden.'));
    }
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={o ? `Orden de inventario ${formatOI(o.oiNumber)}` : 'Orden de inventario'}
        description={o ? `${formatOP(o.productionOrder.opNumber)} · ${o.productionOrder.cliente.concepto}` : undefined}
        className="max-w-5xl"
        scrollInterno
        acciones={
          o && (
            <div className="flex flex-wrap gap-2">
              {activa && (
                <Button className="h-10 sm:h-9" onClick={() => exigir('cerrar') && (setError(null), setConfirmarCierre(true))}>
                  <Lock className="size-4" />
                  Cerrar orden
                </Button>
              )}
              {estado === 'facturado' && (
                <Button variant="outline" className="h-10 sm:h-9" onClick={() => exigir('reabrir') && setPin('reabrir')}>
                  <LockOpen className="size-4" />
                  Reabrir
                </Button>
              )}
              {(estado === 'activo' || estado === 'inactivo') && (
                <Button
                  variant="outline"
                  className="h-10 text-red-600 hover:bg-red-50 hover:text-red-700 sm:h-9"
                  onClick={() => exigir('anular') && setPedirMotivo(true)}
                >
                  <Ban className="size-4" />
                  Anular
                </Button>
              )}
            </div>
          )
        }
      >
        {isLoading || !o || !estado ? (
          <div className="flex justify-center py-10 text-muted-foreground">
            <LoaderCircle className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="space-y-5">
            {estado === 'anulada' && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  Anulada el {fechaHora(o.deletedAt)} por <b>{o.anuladaPor ?? '—'}</b>. Motivo: {o.motivoAnulacion ?? '—'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-muted/40 px-4 py-3 md:grid-cols-4">
              <Campo label="Estado">
                <EstadoChip estado={estado} />
              </Campo>
              <Campo label="Orden de producción">
                {formatOP(o.productionOrder.opNumber)}
                <div className="text-xs font-normal text-muted-foreground">Proceso {dia(o.productionOrder.processDate)}</div>
              </Campo>
              <Campo label="Creada por">
                {o.creadaPor ?? '—'}
                <div className="text-xs font-normal text-muted-foreground">{fechaHora(o.createdAt)}</div>
              </Campo>
              <Campo label="Cerrada">
                {o.closedAt ? (
                  <>
                    {o.cerradaPor ?? '—'}
                    <div className="text-xs font-normal text-muted-foreground">{fechaHora(o.closedAt)}</div>
                  </>
                ) : (
                  '—'
                )}
              </Campo>
              <Campo label="Punteo">
                <Avance punteadas={punteadas} total={items.length} />
              </Campo>
              <Campo label="Pendientes">{cuenta('pendiente')}</Campo>
              <Campo label="Salieron (DC/OT)">{cuenta('salio')}</Campo>
              <Campo label="Neto punteado (kg)">
                {kg(items.filter((i) => i.estado === 'punteada').reduce((s, i) => s + i.netoKg, 0))}
              </Campo>
            </div>

            {activa && (
              <form onSubmit={enviarCodigo} className="space-y-2 rounded-xl border-2 border-primary/30 bg-primary/5 p-4">
                <label htmlFor="oi-codigo" className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <ScanBarcode className="size-5" />
                  Pistolea la etiqueta de la canastilla
                </label>
                <Input
                  id="oi-codigo"
                  ref={inputRef}
                  autoFocus
                  inputMode="numeric"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Código de barras (8 dígitos)"
                  className="h-12 font-mono text-lg"
                />
                {lectura && (
                  <p
                    className={cn(
                      'rounded-md border px-3 py-2 text-sm',
                      lectura.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700',
                    )}
                  >
                    {lectura.texto}
                  </p>
                )}
              </form>
            )}

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wide text-primary">Canastillas ({items.length})</h3>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
                  {(['todas', 'pendiente', 'punteada', 'salio'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFiltro(f)}
                      className={cn(
                        'h-8 rounded-md px-3 text-xs font-semibold transition-colors',
                        filtro === f ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {f === 'todas' ? `Todas (${items.length})` : `${ESTADO_CANASTILLA[f].texto} (${cuenta(f)})`}
                    </button>
                  ))}
                </div>
              </div>
              {visibles.length ? (
                <div className="scrollbar-app overflow-auto rounded-lg border border-border">
                  <table className="w-full whitespace-nowrap text-sm">
                    <thead className="bg-muted text-left text-xs font-semibold uppercase text-muted-foreground">
                      <tr className="[&>th]:h-9 [&>th]:px-3">
                        <th>Código de barras</th>
                        <th>Producto</th>
                        <th className="text-right">Canastilla</th>
                        <th>Tienda</th>
                        <th className="text-right">Unds</th>
                        <th className="text-right">Neto (kg)</th>
                        <th>Estado</th>
                        <th>Punteada</th>
                        {activa && <th className="w-10" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibles.map((i) => (
                        <tr key={i.id} className="h-10 [&>td]:px-3">
                          <td className="font-mono font-semibold">{i.codigo}</td>
                          <td className="max-w-72 truncate uppercase">
                            {i.productoCodigo} - {i.productoNombre}
                          </td>
                          <td className="text-right tabular-nums">{i.canastillaNumero}</td>
                          <td className="max-w-56 truncate text-xs uppercase">{i.tienda}</td>
                          <td className="text-right tabular-nums">{i.unds}</td>
                          <td className="text-right font-semibold tabular-nums">{kg(i.netoKg)}</td>
                          <td>
                            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold uppercase', ESTADO_CANASTILLA[i.estado].clase)}>
                              {ESTADO_CANASTILLA[i.estado].texto}
                              {i.salida ? ` · ${i.salida}` : ''}
                            </span>
                          </td>
                          <td className="text-xs text-muted-foreground">
                            {i.punteadaAt ? (
                              <>
                                {fechaHora(i.punteadaAt)}
                                <div className="uppercase">{i.punteadaPor ?? ''}</div>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          {activa && (
                            <td>
                              {i.punteadaAt && (
                                <Button
                                  variant="ghost"
                                  className="size-8 p-0"
                                  title="Quitar punteo"
                                  disabled={quitar.isPending}
                                  onClick={() => void quitar.mutateAsync(i.id).catch(() => undefined)}
                                >
                                  <Undo2 className="size-4" />
                                </Button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                  No hay canastillas en este filtro.
                </p>
              )}
            </section>
          </div>
        )}
      </Dialog>

      {confirmarCierre && o && (
        <Dialog open onClose={() => setConfirmarCierre(false)} title={`Cerrar ${formatOI(o.oiNumber)}`} className="max-w-lg">
          <div className="space-y-4">
            {items.length - punteadas > 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  Faltan <b>{items.length - punteadas}</b> de {items.length} canastilla(s) por puntear. La orden se cierra y quedan
                  registradas como faltantes.
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Todas las canastillas están punteadas.</p>
            )}
            {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmarCierre(false)}>
                Cancelar
              </Button>
              <Button onClick={() => void cerrarOrden()} disabled={cerrar.isPending}>
                {cerrar.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Lock className="size-4" />}
                Cerrar orden
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {pedirMotivo && o && (
        <Dialog open onClose={() => setPedirMotivo(false)} title={`Anular ${formatOI(o.oiNumber)}`} className="max-w-lg">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              La orden queda anulada (no se borra) y sale de las listas. Escribe el motivo; luego un supervisor autoriza con su PIN.
            </p>
            <textarea
              autoFocus
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Ej.: orden creada por error, OP equivocada…"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPedirMotivo(false)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={motivo.trim().length < 5}
                onClick={() => {
                  setPedirMotivo(false);
                  setPin('anular');
                }}
              >
                Continuar
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {pin && o && (
        <SupervisorPinDialog
          open
          title={pin === 'anular' ? `Anular ${formatOI(o.oiNumber)}` : `Reabrir ${formatOI(o.oiNumber)}`}
          description={
            pin === 'anular' ? (
              <>
                Motivo: <b>{motivo.trim()}</b>
              </>
            ) : (
              'La orden vuelve a quedar activa para seguir punteando.'
            )
          }
          accion={pin === 'anular' ? 'Anular orden' : 'Reabrir orden'}
          onClose={() => setPin(null)}
          onConfirm={async (p) => {
            try {
              if (pin === 'anular') await anular.mutateAsync({ id: o.id, pin: p, motivo: motivo.trim() });
              else await reabrir.mutateAsync({ id: o.id, pin: p });
              onAviso(`Orden ${formatOI(o.oiNumber)} ${pin === 'anular' ? 'anulada' : 'reabierta'}.`);
              setPin(null);
              setMotivo('');
              if (pin === 'anular') onClose();
              return null;
            } catch (err) {
              return mensajeApi(err, 'No se pudo completar la acción.');
            }
          }}
        />
      )}
    </>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="truncate text-base font-semibold">{children}</div>
    </div>
  );
}
