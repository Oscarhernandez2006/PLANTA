import { useState } from 'react';
import { isAxiosError } from 'axios';
import { ArrowRightLeft, CheckCircle2, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { formatKg } from '@/lib/utils';
import { useEtiquetasCliente, useMoverEtiquetasLote, useProductosCliente, type ResultadoMovimiento, type TipoInventarioBodega } from './api';

const piezasTexto = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

function mensajeErrorMovimiento(e: unknown) {
  if (isAxiosError(e)) {
    const m = e.response?.data?.message;
    if (Array.isArray(m)) return m.join(' ');
    if (typeof m === 'string') return m;
  }
  return 'No se pudo hacer el movimiento.';
}

export type SeleccionMovimiento = {
  clienteId: string;
  cliente: string;
  bodegaId?: string;
} & (
  | { tipo: 'inventario' }
  | { tipo: 'productos'; productIds: string[] }
  | { tipo: 'etiquetas'; etiquetaIds: string[] }
);

export function MovimientoBodegaDialog({ seleccion, onClose, onSuccess, tipo = 'posta' }: {
  seleccion: SeleccionMovimiento;
  onClose: () => void;
  onSuccess: () => void;
  tipo?: TipoInventarioBodega;
}) {
  const esCanales = tipo === 'canales';
  const datos = useEtiquetasCliente(seleccion.clienteId, seleccion.bodegaId, true, tipo);
  const resumen = useProductosCliente(seleccion.clienteId, tipo);
  const mover = useMoverEtiquetasLote(tipo);
  const [destinoId, setDestinoId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resultados, setResultados] = useState<ResultadoMovimiento[] | null>(null);

  const todas = datos.data ?? [];
  const ids = seleccion.tipo === 'etiquetas' ? new Set(seleccion.etiquetaIds) : null;
  const productos = seleccion.tipo === 'productos' ? new Set(seleccion.productIds) : null;
  const seleccionadas = todas.filter((e) => ids ? ids.has(e.id) : productos ? productos.has(e.productId) : true);
  const sinCanastilla = esCanales ? 0 : seleccionadas.filter((e) => !e.canastillaId).length;
  const elegidas = seleccionadas.filter((e) => esCanales || e.canastillaId);
  const canastillas = new Set(elegidas.map((e) => e.canastillaId).filter(Boolean));
  const elegidasIds = new Set(elegidas.map((e) => e.id));
  const completas = esCanales ? elegidas : todas.filter((e) => elegidasIds.has(e.id) || (!!e.canastillaId && canastillas.has(e.canastillaId)));
  const faltantes = ids ? [...ids].filter((id) => !elegidasIds.has(id)).length : 0;
  const adicionales = completas.length - elegidas.length;
  const porMover = completas.filter((e) => e.bodegaId !== destinoId);
  const enDestino = completas.length - porMover.length;
  const bodegas = resumen.data?.bodegas ?? [];
  const destinos = (resumen.data?.destinos ?? []).filter((b) => b.id !== seleccion.bodegaId);
  const destino = destinos.find((b) => b.id === destinoId);
  const otroCliente = !!destino && destino.clienteId !== seleccion.clienteId;
  const grupos = new Map<string, { origenBodegaId: string; destinoBodegaId: string; etiquetaIds: string[] }>();
  const detalleProductos = new Map<string, { codigo: string; nombre: string; piezas: number; kg: number }>();
  for (const e of porMover) {
    const g = grupos.get(e.bodegaId) ?? { origenBodegaId: e.bodegaId, destinoBodegaId: destinoId, etiquetaIds: [] };
    g.etiquetaIds.push(e.id);
    grupos.set(e.bodegaId, g);
    const p = detalleProductos.get(e.productId) ?? { codigo: e.productCodigo, nombre: e.productNombre, piezas: 0, kg: 0 };
    p.piezas++;
    p.kg += e.netoKg;
    detalleProductos.set(e.productId, p);
  }
  const cargando = datos.isFetching || resumen.isFetching;
  const fallo = datos.isError || resumen.isError;
  const excedido = porMover.length > 5000 || grupos.size > 100;
  const puedeMover = !!destino && porMover.length > 0 && !excedido && !faltantes && !cargando && !fallo;
  const totalKg = porMover.reduce((s, e) => s + e.netoKg, 0);
  const totalCanastillas = new Set(porMover.map((e) => e.canastillaId)).size;

  function cerrar() {
    if (mover.isPending) return;
    if (resultados) onSuccess();
    else onClose();
  }

  function realizarMovimiento() {
    if (!puedeMover || mover.isPending) return;
    setError(null);
    mover.mutate([...grupos.values()].map(({ origenBodegaId, destinoBodegaId, etiquetaIds }) =>
      ({ origenBodegaId, destinoBodegaId, etiquetaIds })), {
      onSuccess: (r) => setResultados(r),
      onError: (e) => { setError(mensajeErrorMovimiento(e)); void datos.refetch(); },
    });
  }

  return (
    <Dialog
      open onClose={cerrar} title={resultados ? 'Movimiento realizado' : esCanales ? 'Movimiento de canales' : 'Movimiento entre bodegas'}
      className="max-w-2xl" scrollInterno
      subencabezado={
        <div className="space-y-2 bg-primary/5 px-4 py-3 sm:px-6">
          <p className="break-words text-sm font-bold uppercase">{seleccion.cliente}</p>
          {!resultados && !cargando && !fallo && (
            <dl className={`grid gap-2 ${esCanales ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {[
                ...(!esCanales ? [['Canastillas', String(totalCanastillas)]] : []),
                ['Peso (kg)', formatKg(totalKg)],
                ['Piezas', String(porMover.length)],
              ].map(([label, valor]) => (
                <div key={label} className="min-w-0 rounded-lg border border-border bg-card px-2 py-2 sm:px-3">
                  <dt className="text-[10px] font-semibold uppercase text-muted-foreground sm:text-xs">{label}</dt>
                  <dd className="mt-1 break-all text-lg font-bold leading-tight tabular-nums sm:text-xl">{valor}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      }
    >
      {resultados ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
            <CheckCircle2 className="size-8 shrink-0" />
            <p className="text-sm font-semibold">Se completó todo el movimiento. Estas son tus remisiones:</p>
          </div>
          {resultados.map((r) => (
            <div key={r.id} className="space-y-2 rounded-xl border border-primary/15 bg-primary/5 p-4 text-sm">
              <Badge tone="success" className="gap-1.5 py-1 font-bold"><CheckCircle2 className="size-3.5" />TBB{r.tbbNumber}</Badge>
              <p className="break-words">{r.origen} → <b>{r.destino}</b></p>
              <p className="tabular-nums">{piezasTexto(r.etiquetas)} · {formatKg(r.netoKg)} kg</p>
            </div>
          ))}
          <Button className="h-11 w-full sm:ml-auto sm:flex sm:w-auto" aria-label="Cerrar resultado" onClick={cerrar}>Cerrar</Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); realizarMovimiento(); }} className="space-y-4 text-sm">
          {cargando ? (
            <p role="status" className="flex items-center gap-2 py-6"><LoaderCircle className="size-5 animate-spin" /> Consultando existencias disponibles…</p>
          ) : fallo ? (
            <div role="alert" className="space-y-2 text-destructive">
              <p>No se pudo consultar el inventario.</p>
              <Button type="button" variant="outline" onClick={() => { void datos.refetch(); void resumen.refetch(); }}>Reintentar</Button>
            </div>
          ) : (
            <>
              {grupos.size > 0 && (
                <div role="group" aria-label="Bodega origen" className="space-y-2">
                  <p className="font-semibold">Bodega origen</p>
                  <div className="scrollbar-app max-h-28 min-h-12 overflow-y-auto break-words rounded-xl border-2 border-border bg-muted/50 px-3 py-3 font-semibold text-muted-foreground">
                    {[...grupos.keys()].map((id) => `${seleccion.cliente} - ${bodegas.find((b) => b.id === id)?.nombre ?? id}`).join(' · ')}
                  </div>
                </div>
              )}
              <label className="block space-y-2">
                <span className="block font-semibold">Bodega destino</span>
                <select
                  aria-label="Bodega destino"
                  className="h-12 w-full min-w-0 rounded-xl border-2 border-primary/30 bg-primary/5 px-3 font-semibold text-primary outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-70"
                  value={destinoId} disabled={mover.isPending}
                  onChange={(e) => { setDestinoId(e.target.value); setError(null); }}
                >
                  <option value="">Selecciona la bodega…</option>
                  {destinos.map((b) => <option key={b.id} value={b.id}>{b.cliente} - {b.nombre}</option>)}
                </select>
              </label>
              {!destinos.length && <p role="alert" className="text-destructive">No hay otra bodega activa para recibir el producto.</p>}
              {otroCliente && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
                El destino es de otro cliente: el producto pasa a ser de <b>{destino.cliente}</b>.
              </p>}
              {!!faltantes && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{faltantes} {esCanales ? 'pieza(s)' : 'etiqueta(s)'} de la selección ya no están disponibles. Cierra y actualiza la lista antes de continuar.</p>}
              {sinCanastilla > 0 && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">
                {sinCanastilla} etiqueta(s) sin canastilla no se trasladan. La unidad mínima de traslado es la canastilla completa.
              </p>}
              {adicionales > 0 && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
                {adicionales === 1 ? 'Se incluye 1 etiqueta adicional' : `Se incluyen ${adicionales} etiquetas adicionales`} para mover las canastillas completas.
              </p>}
              {!!destinoId && enDestino > 0 && <p className="rounded-lg bg-muted p-3">Ya en destino: {piezasTexto(enDestino)}. No se incluyen en el movimiento.</p>}
              <div className="overflow-hidden rounded-lg border border-border">
                <div className="scrollbar-app max-h-64 overflow-auto">
                  <table className="w-full table-fixed text-sm">
                    <colgroup><col /><col className="w-16" /><col className="w-24" /></colgroup>
                    <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground"><tr><th className="p-3">Producto</th><th className="p-3 text-right">Piezas</th><th className="p-3 text-right">Neto kg</th></tr></thead>
                    <tbody>
                      {[...detalleProductos].map(([id, p]) => (
                        <tr key={id} className="border-t border-border">
                          <td className="break-words p-3"><span className="block font-mono text-xs text-muted-foreground">{p.codigo}</span>{p.nombre}</td>
                          <td className="p-3 text-right tabular-nums">{p.piezas}</td><td className="p-3 text-right tabular-nums">{formatKg(p.kg)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {!porMover.length && <p role="alert">No hay {esCanales ? 'piezas' : 'canastillas'} disponibles para mover a este destino.</p>}
              {excedido && <p role="alert" className="text-destructive">La selección supera el límite de 5000 etiquetas o 100 bodegas. Selecciona menos productos.</p>}
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
          <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card p-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
            <Button type="button" variant="outline" onClick={cerrar} disabled={mover.isPending}>Cancelar</Button>
            <Button type="submit" className="h-11 w-full rounded-lg px-6 font-semibold sm:w-auto sm:min-w-48" disabled={!puedeMover || mover.isPending}>
              {mover.isPending ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowRightLeft className="size-4" />}
              {mover.isPending ? 'Moviendo…' : 'Mover de bodega'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
