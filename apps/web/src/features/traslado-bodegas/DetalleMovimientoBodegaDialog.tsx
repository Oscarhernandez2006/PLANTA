import { isAxiosError } from 'axios';
import { ArrowRight, CalendarDays, CheckCircle2, FileText, LoaderCircle, Package, UserRound, Warehouse } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { formatDateTime, formatKg } from '@/lib/utils';
import { useDetalleMovimientoBodega, type TipoInventarioBodega } from './api';

export function DetalleMovimientoBodegaDialog({ id, onClose, tipo = 'posta' }: { id: string; onClose: () => void; tipo?: TipoInventarioBodega }) {
  const consulta = useDetalleMovimientoBodega(id, tipo);
  const detalle = consulta.data;
  const productos = new Map<string, { codigo: string; nombre: string; piezas: number; kg: number }>();
  for (const item of detalle?.items ?? []) {
    const clave = JSON.stringify([item.productCodigo, item.productNombre]);
    const producto = productos.get(clave) ?? { codigo: item.productCodigo, nombre: item.productNombre, piezas: 0, kg: 0 };
    producto.piezas++;
    producto.kg += item.netoKg;
    productos.set(clave, producto);
  }

  return (
    <Dialog
      open onClose={onClose} scrollInterno className="max-w-5xl"
      title={detalle ? `Traslado TBB${detalle.tbbNumber}` : 'Detalle del traslado'}
      description="Remisión de traslado entre bodegas · Registro histórico"
      subencabezado={detalle && !consulta.isError ? (
        <div className="grid grid-cols-3 gap-2 bg-gradient-to-r from-primary/10 to-primary/5 px-4 py-3 sm:px-6">
          <div className="min-w-0 rounded-xl border border-primary/10 bg-card px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Productos</p>
            <p className="text-xl font-bold tabular-nums text-primary">{productos.size}</p>
          </div>
          <div className="min-w-0 rounded-xl border border-primary/10 bg-card px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Piezas</p>
            <p className="text-xl font-bold tabular-nums text-primary">{detalle.etiquetas}</p>
          </div>
          <div className="min-w-0 rounded-xl border border-primary bg-primary px-3 py-2 text-primary-foreground">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-primary-foreground/80">Neto (kg)</p>
            <p className="break-all text-xl font-bold tabular-nums">{formatKg(detalle.netoKg)}</p>
          </div>
        </div>
      ) : undefined}
    >
      {consulta.isLoading ? (
        <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <LoaderCircle className="size-5 animate-spin" /> Cargando detalle del traslado…
        </p>
      ) : consulta.isError ? (
        <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>{isAxiosError(consulta.error) && consulta.error.response?.status === 404
            ? 'El traslado no existe o no está disponible en esta planta.'
            : 'No se pudo cargar el detalle del traslado.'}</p>
          <Button variant="outline" onClick={() => void consulta.refetch()} disabled={consulta.isFetching}>Reintentar</Button>
        </div>
      ) : detalle ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone="success" className="gap-1.5 py-1 font-semibold"><CheckCircle2 className="size-3.5" />Traslado registrado</Badge>
            <span className="text-xs text-muted-foreground">Datos guardados al realizar el movimiento</span>
          </div>
          <dl className="grid gap-4 rounded-xl border border-border p-4 text-sm sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Cliente</dt>
              <dd className="break-words font-bold uppercase">{detalle.cliente}</dd>
            </div>
            <div className="min-w-0">
              <dt className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"><CalendarDays className="size-3.5" />Fecha y hora</dt>
              <dd className="break-words font-medium">{formatDateTime(detalle.createdAt)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"><UserRound className="size-3.5" />Registrado por</dt>
              <dd className="break-words font-medium">{detalle.usuario}</dd>
            </div>
          </dl>
          <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <div className="min-w-0 rounded-xl border border-border bg-muted/50 p-4">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground"><Warehouse className="size-4" />Bodega origen</p>
              <p className="break-words font-bold">{detalle.origen}</p>
            </div>
            <ArrowRight className="mx-auto size-5 rotate-90 text-primary sm:rotate-0" />
            <div className="min-w-0 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-primary"><Warehouse className="size-4" />Bodega destino</p>
              <p className="break-words font-bold">{detalle.destino}</p>
            </div>
          </div>
          {detalle.observaciones && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <h3 className="mb-1 flex items-center gap-2 font-semibold"><FileText className="size-4" />Observaciones</h3>
              <p className="whitespace-pre-wrap break-words">{detalle.observaciones}</p>
            </section>
          )}
          <section className="overflow-hidden rounded-xl border border-border">
            <h3 className="flex items-center gap-2 border-b border-primary/15 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary"><Package className="size-4" />Resumen por producto</h3>
            <div className="scrollbar-app max-h-64 overflow-auto">
              <table className="w-full min-w-[380px] text-sm">
                <thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground">
                  <tr><th className="px-4 py-2.5">Producto</th><th className="px-4 py-2.5 text-right">Piezas</th><th className="px-4 py-2.5 text-right">Neto kg</th></tr>
                </thead>
                <tbody>
                  {[...productos].map(([clave, producto]) => (
                    <tr key={clave} className="border-t border-border odd:bg-muted/20">
                      <td className="px-4 py-3"><span className="mr-2 font-mono text-xs font-semibold text-primary">{producto.codigo}</span>{producto.nombre}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{producto.piezas}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKg(producto.kg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="overflow-hidden rounded-xl border border-border">
            <h3 className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3 text-sm font-semibold">
              {tipo === 'canales' ? 'Piezas trasladadas' : 'Etiquetas trasladadas'}<Badge tone="neutral">Solo consulta</Badge>
            </h3>
            <div className="scrollbar-app max-h-80 overflow-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground">
                  <tr><th className="p-3">No.</th><th className="p-3">Barcode</th><th className="p-3">Producto</th>{tipo === 'posta' && <th className="p-3">Tienda</th>}<th className="p-3 text-right">Pieza</th><th className="p-3 text-right">Neto kg</th></tr>
                </thead>
                <tbody>
                  {detalle.items.map((item, index) => (
                    <tr key={item.id} className="border-t border-border odd:bg-muted/20">
                      <td className="p-3 text-muted-foreground tabular-nums">{String(index + 1).padStart(2, '0')}</td>
                      <td className="p-3 font-mono text-xs font-semibold">{item.codigo ?? '—'}</td>
                      <td className="p-3"><span className="mr-2 font-mono text-xs text-primary">{item.productCodigo}</span>{item.productNombre}</td>
                      {tipo === 'posta' && <td className="p-3">{item.tiendaCodigo && <span className="mr-1 font-mono text-xs text-muted-foreground">{item.tiendaCodigo}</span>}{item.tienda ?? '—'}</td>}
                      <td className="p-3 text-right tabular-nums">{item.pieza}</td>
                      <td className="p-3 text-right font-semibold tabular-nums">{formatKg(item.netoKg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!detalle.items.length && <p className="p-4 text-sm text-muted-foreground">Este traslado no tiene ítems registrados.</p>}
          </section>
          <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-3 border-t border-primary/20 bg-card p-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
            <p className="text-sm font-bold tabular-nums">{detalle.etiquetas} piezas <span className="mx-1 text-muted-foreground">·</span><span className="text-lg text-primary">{formatKg(detalle.netoKg)} kg</span></p>
            <Button className="h-11 rounded-lg px-6" onClick={onClose}>Cerrar detalle</Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
