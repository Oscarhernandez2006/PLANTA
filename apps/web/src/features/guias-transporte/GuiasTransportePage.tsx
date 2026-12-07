import { useState } from 'react';
import { FileDown, Link2, LoaderCircle, Pencil, Plus, RefreshCw, Save, ScrollText, Search, Unlink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { cn, formatFechaDia } from '@/lib/utils';
import { usePermiso } from '@/lib/permisos';
import { useAuth } from '../auth/auth-context';
import { formatDC } from '../registrar/despacho-canales-api';
import {
  descargarGuiaDespacho,
  formatGM,
  useActualizarGuia,
  useAsociarGuia,
  useCrearGuia,
  useDesasociarGuia,
  useDespachosSinGuia,
  useGuiasTransporte,
  useNextGuiaNumber,
  type GuiaTransporte,
} from './api';
import { GuiaCampos, guiaPayload, guiaVacia, guiaValida, hoyISO, mensajeApi, type GuiaValores } from './components';

const TIPO_TEXTO = { caliente: 'Caliente', frio: 'Frío', posta: 'Posta' } as const;

function haceDias(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
}

/** Logística → Guías de transporte: crear, editar y consultar las guías (GM) y sus órdenes DC. */
export function GuiasTransportePage() {
  const { user } = useAuth();
  const { exigir } = usePermiso('/guias-transporte');
  const [buscar, setBuscar] = useState('');
  const [desde, setDesde] = useState(haceDias(30));
  const [hasta, setHasta] = useState(hoyISO());
  const guias = useGuiasTransporte({ buscar: buscar.trim(), desde, hasta });
  const crear = useCrearGuia();
  const actualizar = useActualizarGuia();
  const [form, setForm] = useState<GuiaTransporte | 'nueva' | null>(null);
  const [valores, setValores] = useState<GuiaValores>(guiaVacia);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [descargando, setDescargando] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [asociando, setAsociando] = useState<GuiaTransporte | null>(null);
  const desasociar = useDesasociarGuia();
  const next = useNextGuiaNumber(form === 'nueva');
  const editando = form && form !== 'nueva' ? form : null;
  const guardando = crear.isPending || actualizar.isPending;
  const rows = guias.data ?? [];
  const elegida = rows.find((g) => g.id === seleccion) ?? null;

  function abrir(g: GuiaTransporte | 'nueva') {
    setForm(g);
    setError(null);
    setValores(
      g === 'nueva'
        ? guiaVacia()
        : {
            fecha: g.fecha,
            tipoVehiculo: g.tipoVehiculo,
            placa: g.placa,
            conductor: g.conductor,
            cedula: g.cedula ?? '',
            observacion: g.observacion ?? '',
          },
    );
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const datos = guiaPayload(valores);
      const g = editando
        ? await actualizar.mutateAsync({ id: editando.id, ...datos })
        : await crear.mutateAsync(datos);
      setForm(null);
      setSeleccion(g.id);
      setAviso(`Guía ${formatGM(g)} ${editando ? 'actualizada' : 'creada'}.`);
      // Guía nueva: enseguida se asocia a la remisión (orden de despacho) que lleva.
      if (!editando) setAsociando(g);
    } catch (err) {
      setError(mensajeApi(err, 'No se pudo guardar la guía de transporte.'));
    }
  }

  async function quitar(g: GuiaTransporte, dcId: string, pickingId?: string) {
    setAviso(null);
    try {
      await desasociar.mutateAsync({ id: g.id, canalDispatchOrderId: dcId, pickingId });
      setAviso(`Se quitó la remisión de la guía ${formatGM(g)}.`);
    } catch (err) {
      setAviso(mensajeApi(err, 'No se pudo quitar la remisión de la guía.'));
    }
  }

  async function descargar(dcId: string, pickingId?: string) {
    setDescargando(pickingId ?? dcId);
    setAviso(null);
    try {
      await descargarGuiaDespacho(dcId, user?.fullName ?? '', 'cliente', pickingId);
    } catch (err) {
      setAviso(mensajeApi(err, 'No se pudo generar el PDF de la guía.'));
    } finally {
      setDescargando(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <ScrollText className="size-7 text-primary" />
        <div className="mr-auto">
          <h2 className="text-lg font-bold">Guías de transporte</h2>
          <p className="text-sm text-muted-foreground">
            Vehículo y conductor de cada despacho. Crea la guía y asóciala a la remisión de una orden cerrada.
          </p>
        </div>
        <div className="w-full space-y-1 sm:w-auto">
          <Label htmlFor="guias-buscar">Buscar</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="guias-buscar"
              className="h-10 w-full pl-8 sm:w-56"
              placeholder="GM, placa o conductor"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="guias-desde">Desde</Label>
          <Input id="guias-desde" type="date" className="h-10" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="guias-hasta">Hasta</Label>
          <Input id="guias-hasta" type="date" className="h-10" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        <Button variant="outline" className="h-10" onClick={() => guias.refetch()} disabled={guias.isFetching}>
          <RefreshCw className={cn('size-4', guias.isFetching && 'animate-spin')} />
          Refrescar
        </Button>
        <Button className="h-10" onClick={() => abrir('nueva')}>
          <Plus className="size-4" />
          Nueva guía
        </Button>
      </div>

      {aviso && (
        <p className="flex shrink-0 items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          {aviso}
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso">
            <X className="size-4" />
          </button>
        </p>
      )}

      <div className="grid flex-1 gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="scrollbar-app min-h-[25rem] overflow-auto rounded-xl border border-border bg-card lg:min-h-0">
          <Table className="whitespace-nowrap">
            <THead>
              <TR>
                <TH>Guía</TH>
                <TH>Fecha</TH>
                <TH>Vehículo</TH>
                <TH>Placa</TH>
                <TH>Conductor</TH>
                <TH className="text-center">Órdenes</TH>
                <TH className="w-24 text-right">Acciones</TH>
              </TR>
            </THead>
            <TBody>
              {guias.isLoading ? (
                <TR>
                  <TD colSpan={7} className="py-8 text-center text-muted-foreground">
                    Cargando…
                  </TD>
                </TR>
              ) : rows.length === 0 ? (
                <TR>
                  <TD colSpan={7} className="py-8 text-center text-muted-foreground">
                    No hay guías de transporte en el periodo.
                  </TD>
                </TR>
              ) : (
                rows.map((g) => (
                  <TR
                    key={g.id}
                    className={cn('cursor-pointer', seleccion === g.id && 'bg-emerald-50')}
                    onClick={() => setSeleccion(g.id)}
                  >
                    <TD className="font-bold tabular-nums text-primary">{formatGM(g)}</TD>
                    <TD className="tabular-nums">{formatFechaDia(g.fecha)}</TD>
                    <TD>{g.tipoVehiculo}</TD>
                    <TD className="font-semibold tracking-wider">{g.placa}</TD>
                    <TD>{g.conductor}</TD>
                    <TD className="text-center tabular-nums">{g.despachos.length}</TD>
                    <TD>
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (exigir('editar')) abrir(g);
                          }}
                        >
                          <Pencil className="size-4" />
                          Editar
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))
              )}
            </TBody>
          </Table>
        </div>

        <aside className="flex min-h-[16rem] flex-col rounded-xl border border-border bg-card p-4 lg:min-h-0">
          {!elegida ? (
            <p className="m-auto text-center text-sm text-muted-foreground">
              Selecciona una guía para ver sus órdenes de despacho y descargar las remisiones.
            </p>
          ) : (
            <>
              <div className="shrink-0 space-y-1 border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="text-xl font-bold text-primary sm:text-2xl">{formatGM(elegida)}</span>
                  <span className="text-sm text-muted-foreground">{formatFechaDia(elegida.fecha)}</span>
                </div>
                <p className="text-sm">
                  {elegida.tipoVehiculo} · <b className="tracking-wider">{elegida.placa}</b>
                </p>
                <p className="text-sm">
                  {elegida.conductor}
                  {elegida.cedula && <span className="text-muted-foreground"> · C.C. {elegida.cedula}</span>}
                </p>
                {elegida.observacion && <p className="text-xs text-muted-foreground">{elegida.observacion}</p>}
              </div>
              <div className="mt-3 flex shrink-0 items-center justify-between gap-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Órdenes de despacho ({elegida.despachos.length})
                </h3>
                <Button size="sm" onClick={() => setAsociando(elegida)}>
                  <Link2 className="size-4" />
                  Asociar remisión
                </Button>
              </div>
              <div className="scrollbar-app mt-2 min-h-0 flex-1 space-y-2 overflow-auto">
                {elegida.despachos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aún no tiene órdenes. Usa "Asociar remisión" para amarrarla a una orden de despacho cerrada.
                  </p>
                ) : (
                  elegida.despachos.flatMap((d) =>
                    // Remisiones por tienda: un renglón (y un PDF) por cada tienda de este camión.
                    (d.tiendas.length ? d.tiendas : [null]).map((t) => {
                      const clave = t?.pickingId ?? d.id;
                      return (
                    <div key={clave} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">
                          {formatDC(d.dcNumber)}{' '}
                          <span className="text-xs font-normal text-muted-foreground">{TIPO_TEXTO[d.tipo]}</span>
                        </div>
                        <div className="truncate text-xs uppercase text-muted-foreground">
                          {t
                            ? `${t.nombre} (${d.cliente})`
                            : d.puntoEnvio
                              ? `${d.puntoEnvio} (cliente de ${d.cliente})`
                              : d.tienda ? `${d.cliente} · ${d.tienda.codigo} - ${d.tienda.nombre}` : d.cliente}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={descargando === clave}
                        onClick={() => void descargar(d.id, t?.pickingId)}
                        title="Descargar la guía de transporte (remisión)"
                      >
                        {descargando === clave ? (
                          <LoaderCircle className="size-4 animate-spin" />
                        ) : (
                          <FileDown className="size-4" />
                        )}
                        PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={desasociar.isPending}
                        onClick={() => void quitar(elegida, d.id, t?.pickingId)}
                        title="Quitar esta remisión de la guía"
                      >
                        <Unlink className="size-4" />
                      </Button>
                    </div>
                      );
                    }),
                  )
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {form && (
        <Dialog
          open
          onClose={() => setForm(null)}
          title={editando ? `Editar guía ${formatGM(editando)}` : 'Nueva guía de transporte'}
          className="max-w-3xl"
        >
          <form onSubmit={guardar}>
            <GuiaCampos
              valores={valores}
              onChange={setValores}
              numero={
                editando
                  ? formatGM(editando)
                  : next.data
                    ? `${next.data.codigo ?? formatGM({ numero: next.data.next })} (al guardar)`
                    : undefined
              }
            />
            <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="outline" className="h-10" onClick={() => setForm(null)}>
                <X className="size-4" />
                Cancelar
              </Button>
              <Button type="submit" className="h-10 px-6" disabled={!guiaValida(valores) || guardando}>
                <Save className="size-4" />
                {guardando ? 'Guardando…' : 'Guardar'}
              </Button>
            </div>
            {error && (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            )}
          </form>
        </Dialog>
      )}

      {asociando && (
        <AsociarGuiaDialog
          guia={asociando}
          onClose={() => setAsociando(null)}
          onAsociada={(m) => {
            setAsociando(null);
            setSeleccion(asociando.id);
            setAviso(m);
          }}
        />
      )}
    </div>
  );
}

/** Elige la orden de despacho cerrada (y sus remisiones de tienda) que lleva esta guía. */
function AsociarGuiaDialog({
  guia,
  onClose,
  onAsociada,
}: {
  guia: GuiaTransporte;
  onClose: () => void;
  onAsociada: (mensaje: string) => void;
}) {
  const pendientes = useDespachosSinGuia();
  const asociar = useAsociarGuia();
  const [dcId, setDcId] = useState<string | null>(null);
  const [tiendas, setTiendas] = useState<string[]>([]);
  const [buscar, setBuscar] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Una guía va con una sola orden: si ya tiene una, solo se le agregan tiendas de esa orden.
  const ordenActual = guia.despachos[0]?.id ?? null;
  const q = buscar.trim().toLowerCase();
  const rows = (pendientes.data ?? [])
    .filter((d) => !ordenActual || d.id === ordenActual)
    .filter(
      (d) =>
        !q ||
        formatDC(d.dcNumber).toLowerCase().includes(q) ||
        d.cliente.toLowerCase().includes(q) ||
        [d.tienda?.codigo, d.tienda?.nombre].some((v) => v?.toLowerCase().includes(q)) ||
        (d.puntoEnvio ?? '').toLowerCase().includes(q) ||
        d.tiendas.some((t) => t.nombre.toLowerCase().includes(q)),
    );
  const elegida = rows.find((d) => d.id === dcId) ?? null;
  const listo = !!elegida && (elegida.tiendas.length === 0 || tiendas.length > 0);

  function elegir(id: string) {
    setDcId(id);
    setError(null);
    setTiendas((pendientes.data ?? []).find((d) => d.id === id)?.tiendas.map((t) => t.pickingId) ?? []);
  }

  async function guardar() {
    if (!elegida) return;
    setError(null);
    try {
      await asociar.mutateAsync({
        id: guia.id,
        canalDispatchOrderId: elegida.id,
        ...(elegida.tiendas.length ? { pickingIds: tiendas } : {}),
      });
      onAsociada(`Guía ${formatGM(guia)} asociada a ${formatDC(elegida.dcNumber)}.`);
    } catch (err) {
      setError(mensajeApi(err, 'No se pudo asociar la guía.'));
    }
  }

  return (
    <Dialog
      open
      onClose={asociar.isPending ? () => undefined : onClose}
      title={`Asociar guía ${formatGM(guia)} · ${guia.placa}`}
      description="Elige la orden de despacho cerrada (remisión) que lleva este vehículo."
      className="max-w-3xl"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-10 pl-8"
            placeholder="Buscar DC, cliente, punto de envío o tienda"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </div>
        <div className="scrollbar-app max-h-[45vh] space-y-2 overflow-auto">
          {pendientes.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Cargando remisiones sin guía…
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded-md bg-muted px-3 py-6 text-center text-sm text-muted-foreground">
              No hay órdenes de despacho cerradas con remisiones sin guía.
            </p>
          ) : (
            rows.map((d) => {
              const sel = d.id === dcId;
              return (
                <div
                  key={d.id}
                  className={cn(
                    'rounded-lg border-2 px-3 py-2 transition-colors',
                    sel ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40',
                  )}
                >
                  <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => elegir(d.id)}>
                    <span className="font-bold text-primary">{formatDC(d.dcNumber)}</span>
                    <span className="text-xs text-muted-foreground">{TIPO_TEXTO[d.tipo]}</span>
                    <span className="min-w-0 flex-1 truncate text-sm uppercase">
                      {d.puntoEnvio ? `${d.puntoEnvio} (cliente de ${d.cliente})` : d.tienda ? `${d.cliente} · ${d.tienda.codigo} - ${d.tienda.nombre}` : d.cliente}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {new Date(d.cerradaAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </button>
                  {sel && d.tiendas.length > 0 && (
                    <div className="mt-2 grid gap-1 border-t border-border pt-2 sm:grid-cols-2">
                      {d.tiendas.map((t) => (
                        <label key={t.pickingId} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={tiendas.includes(t.pickingId)}
                            onChange={(e) =>
                              setTiendas((prev) =>
                                e.target.checked ? [...prev, t.pickingId] : prev.filter((x) => x !== t.pickingId),
                              )
                            }
                          />
                          <span className="truncate">
                            {t.remisionNumero != null && <b>T{String(t.remisionNumero).padStart(2, '0')} · </b>}
                            {t.nombre}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="outline" className="h-10" onClick={onClose} disabled={asociar.isPending}>
            {ordenActual || guia.despachos.length ? 'Cerrar' : 'Después'}
          </Button>
          <Button className="h-10 px-6" disabled={!listo || asociar.isPending} onClick={() => void guardar()}>
            {asociar.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <Link2 className="size-4" />}
            Asociar
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
