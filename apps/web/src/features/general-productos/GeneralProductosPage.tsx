import { useState, type ReactNode } from 'react';
import { Boxes, ChevronRight, Inbox, LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { diasVence, DIAS_VENCE } from '@/features/inventarios/semaforo-ui';
import {
  useGeneralProductos,
  useGeneralProductosCliente,
  useGeneralProductosProducto,
  type ExistenciaCliente,
  type ExistenciaProducto,
} from './api';

const kgFmt = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const undFmt = new Intl.NumberFormat('es-CO');
const no = (i: number) => String(i + 1).padStart(2, '0');

function fechaHora(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function Encabezado({ titulo, fecha, detalle }: { titulo: string; fecha?: string; detalle: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Boxes className="size-7 text-primary" />
      <h1 className="text-lg font-bold uppercase tracking-tight">
        {titulo}: {fechaHora(fecha)} <span className="text-muted-foreground">| {detalle}</span>
      </h1>
    </div>
  );
}

function Estado({ cargando, error, vacio }: { cargando: boolean; error: boolean; vacio: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      {cargando ? (
        <LoaderCircle className="size-6 animate-spin" />
      ) : error ? (
        <p className="text-destructive">No se pudieron cargar las existencias.</p>
      ) : (
        <>
          <Inbox className="size-8" />
          <p>{vacio}</p>
        </>
      )}
    </div>
  );
}

interface FilaExistencia {
  key: string;
  nombre: ReactNode;
  unidades: number;
  kg: number;
  title?: string;
  onClick?: () => void;
}

const celda = 'border border-border px-3 py-1.5';

/** Tabla tipo FrigoAPP: encabezado fijo, filas alternadas y totales siempre visibles abajo. */
function TablaExistencias({
  columna,
  filas,
  totalUnidades,
  totalKg,
}: {
  columna: string;
  filas: FilaExistencia[];
  totalUnidades: number;
  totalKg: number;
}) {
  return (
    <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[32rem] border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-10 bg-muted text-xs font-bold uppercase text-foreground/80">
          <tr>
            <th className={cn(celda, 'w-16 text-center')}>No.</th>
            <th className={cn(celda, 'text-center')}>{columna}</th>
            <th className={cn(celda, 'w-32 text-center')}>Piezas</th>
            <th className={cn(celda, 'w-40 text-center')}>Cant. (kg)</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr
              key={f.key}
              title={f.title}
              onClick={f.onClick}
              className={cn('even:bg-muted/40 hover:bg-primary/5', f.onClick && 'cursor-pointer')}
            >
              <td className={cn(celda, 'tabular-nums text-muted-foreground')}>{no(i)}</td>
              <td className={celda}>{f.nombre}</td>
              <td className={cn(celda, 'text-right tabular-nums')}>{undFmt.format(f.unidades)}</td>
              <td className={cn(celda, 'text-right tabular-nums')}>{kgFmt.format(f.kg)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 z-10 bg-primary/10 text-base font-bold backdrop-blur">
          <tr>
            <td colSpan={2} className={cn(celda, 'py-2.5 text-right')}>
              TOTALES
            </td>
            <td className={cn(celda, 'py-2.5 text-right tabular-nums')}>{undFmt.format(totalUnidades)}</td>
            <td className={cn(celda, 'py-2.5 text-right tabular-nums')}>{kgFmt.format(totalKg)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const tarjeta = 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card p-2 shadow-sm';

export function GeneralProductosPage() {
  const [cliente, setCliente] = useState<ExistenciaCliente | null>(null);
  const [producto, setProducto] = useState<ExistenciaProducto | null>(null);

  return (
    <section className="flex h-full min-h-0 flex-col gap-4 p-4">
      {cliente && producto ? (
        <DetalleProducto cliente={cliente} producto={producto} onVolver={() => setProducto(null)} />
      ) : cliente ? (
        <DetalleCliente cliente={cliente} onElegir={setProducto} onVolver={() => setCliente(null)} />
      ) : (
        <ListaClientes onElegir={setCliente} />
      )}
    </section>
  );
}

function ListaClientes({ onElegir }: { onElegir: (c: ExistenciaCliente) => void }) {
  const { data, isLoading, isError } = useGeneralProductos();
  const clientes = data?.clientes ?? [];

  return (
    <>
      <Encabezado titulo="Existencias (productos) x cliente" fecha={data?.generadoAt} detalle="General" />
      <div className={tarjeta}>
        {!clientes.length ? (
          <Estado cargando={isLoading} error={isError} vacio="No hay productos en inventario." />
        ) : (
          <TablaExistencias
            columna="Cliente"
            totalUnidades={data?.totalUnidades ?? 0}
            totalKg={data?.totalKg ?? 0}
            filas={clientes.map((c) => ({
              key: c.clienteId,
              unidades: c.unidades,
              kg: c.kg,
              onClick: () => onElegir(c),
              nombre: (
                <button type="button" className="flex items-center gap-1 text-left font-medium text-primary hover:underline">
                  {c.nit ? `${c.nit} - ` : ''}
                  {c.cliente}
                  <ChevronRight className="size-4" />
                </button>
              ),
            }))}
          />
        )}
      </div>
    </>
  );
}

function DetalleCliente({
  cliente,
  onElegir,
  onVolver,
}: {
  cliente: ExistenciaCliente;
  onElegir: (p: ExistenciaProducto) => void;
  onVolver: () => void;
}) {
  const { data, isLoading, isError } = useGeneralProductosCliente(cliente.clienteId);
  const productos = data?.productos ?? [];

  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Encabezado
            titulo={`Existencias (productos) x cliente: ${cliente.nit ? `${cliente.nit} ` : ''}${cliente.cliente}`}
            fecha={data?.generadoAt}
            detalle="General"
          />
        </div>
        <Button variant="outline" size="sm" onClick={onVolver} title="Volver a clientes">
          <X className="size-4" /> Cerrar
        </Button>
      </div>
      <div className={tarjeta}>
        {!productos.length ? (
          <Estado cargando={isLoading} error={isError} vacio="Este cliente no tiene productos en inventario." />
        ) : (
          <TablaExistencias
            columna="Producto"
            totalUnidades={data?.totalUnidades ?? 0}
            totalKg={data?.totalKg ?? 0}
            filas={productos.map((p) => ({
              key: p.codigo,
              unidades: p.unidades,
              kg: p.kg,
              title: `Bodegas: ${p.bodegas.join(', ')}`,
              onClick: () => onElegir(p),
              nombre: (
                <button type="button" className="flex items-center gap-1 text-left font-medium text-primary hover:underline">
                  {p.codigo} - {p.producto}
                  <ChevronRight className="size-4" />
                </button>
              ),
            }))}
          />
        )}
      </div>
    </>
  );
}

const fechaCorta = (iso: string | null) => iso ?? '—';

function estadoVence(dias: number | null) {
  if (dias == null) return { clase: 'bg-slate-300', texto: 'Sin fecha de vencimiento' };
  if (dias < 0) return { clase: 'bg-red-600', texto: `Vencido hace ${-dias} día(s)` };
  if (dias < DIAS_VENCE) return { clase: 'bg-red-500', texto: `Vence en ${dias} día(s)` };
  if (dias === DIAS_VENCE) return { clase: 'bg-amber-400', texto: `Vence en ${dias} día(s)` };
  return { clase: 'bg-emerald-500', texto: `Faltan ${dias} día(s)` };
}

function DetalleProducto({
  cliente,
  producto,
  onVolver,
}: {
  cliente: ExistenciaCliente;
  producto: ExistenciaProducto;
  onVolver: () => void;
}) {
  const { data, isLoading, isError } = useGeneralProductosProducto(cliente.clienteId, producto.codigo);
  const ordenes = data?.ordenes ?? [];

  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Encabezado
            titulo={`Existencia (productos) x cliente: (${cliente.nit ? `${cliente.nit} ` : ''}${cliente.cliente}`}
            fecha={data?.generadoAt}
            detalle={`${producto.codigo} - ${producto.producto})`}
          />
        </div>
        <Button variant="outline" size="sm" onClick={onVolver} title="Volver a productos">
          <X className="size-4" /> Cerrar
        </Button>
      </div>
      <div className={tarjeta}>
        {!ordenes.length ? (
          <Estado cargando={isLoading} error={isError} vacio="Este producto ya no tiene existencias." />
        ) : (
          <div className="scrollbar-app min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[56rem] border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-muted text-xs font-bold uppercase text-foreground/80">
                <tr>
                  <th className={cn(celda, 'w-14 text-left')}>No.</th>
                  <th className={cn(celda, 'text-left')}>Orden No.</th>
                  <th className={cn(celda, 'w-24 text-left')}>Piezas</th>
                  <th className={cn(celda, 'w-32 text-left')}>Cant. (kg)</th>
                  <th className={cn(celda, 'text-left')}>Fec. sacrificio</th>
                  <th className={cn(celda, 'text-left')}>Fec. producción</th>
                  <th className={cn(celda, 'text-left')}>Fec. vencimiento</th>
                  <th className={cn(celda, 'w-20 text-left')}>Días</th>
                  <th className={cn(celda, 'w-32 text-left')}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {ordenes.map((o, i) => {
                  const dias = diasVence(o.fechaVencimiento);
                  const estado = estadoVence(dias);
                  return (
                    <tr key={o.orden} className="even:bg-muted/40 hover:bg-primary/5">
                      <td className={cn(celda, 'tabular-nums text-muted-foreground')}>{no(i)}</td>
                      <td className={cn(celda, 'font-medium')}>{o.orden}</td>
                      <td className={cn(celda, 'text-right tabular-nums')}>{undFmt.format(o.unidades)}</td>
                      <td className={cn(celda, 'text-right tabular-nums')}>{kgFmt.format(o.kg)}</td>
                      <td className={cn(celda, 'text-center tabular-nums')}>{fechaCorta(o.fechaSacrificio)}</td>
                      <td className={cn(celda, 'text-center tabular-nums')}>{fechaCorta(o.fechaProduccion)}</td>
                      <td className={cn(celda, 'text-center tabular-nums')}>{fechaCorta(o.fechaVencimiento)}</td>
                      <td className={cn(celda, 'text-right tabular-nums', dias != null && dias < 0 && 'font-bold text-red-600')}>
                        {dias ?? '—'}
                      </td>
                      <td className={cn(celda, 'p-0')} title={estado.texto}>
                        <div className={cn('h-8 w-full', estado.clase)} aria-label={estado.texto} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 bg-primary/10 text-base font-bold backdrop-blur">
                <tr>
                  <td colSpan={2} className={cn(celda, 'py-2.5 text-right')}>
                    TOTALES
                  </td>
                  <td className={cn(celda, 'py-2.5 text-right tabular-nums')}>{undFmt.format(data?.totalUnidades ?? 0)}</td>
                  <td className={cn(celda, 'py-2.5 text-right tabular-nums')}>{kgFmt.format(data?.totalKg ?? 0)}</td>
                  <td colSpan={5} className={celda} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}