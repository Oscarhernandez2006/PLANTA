import { useState } from 'react';
import { Boxes, ChevronRight, Inbox, LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { useGeneralProductos, useGeneralProductosCliente, type ExistenciaCliente } from './api';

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

export function GeneralProductosPage() {
  const [cliente, setCliente] = useState<ExistenciaCliente | null>(null);

  return (
    <section className="scrollbar-app flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-4">
      {cliente ? (
        <DetalleCliente cliente={cliente} onVolver={() => setCliente(null)} />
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
      <div className="rounded-xl border border-border bg-card shadow-sm">
        {!clientes.length ? (
          <Estado cargando={isLoading} error={isError} vacio="No hay productos en inventario." />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH className="w-16 text-center">No.</TH>
                <TH className="text-center">Cliente</TH>
                <TH className="w-28 text-right">Piezas</TH>
                <TH className="w-40 text-right">Cant. (kg)</TH>
              </TR>
            </THead>
            <TBody>
              {clientes.map((c, i) => (
                <TR key={c.clienteId} className="cursor-pointer" onClick={() => onElegir(c)}>
                  <TD className="text-center tabular-nums text-muted-foreground">{no(i)}</TD>
                  <TD>
                    <button type="button" className="flex items-center gap-1 text-left font-medium text-primary hover:underline">
                      {c.nit ? `${c.nit} - ` : ''}
                      {c.cliente}
                      <ChevronRight className="size-4" />
                    </button>
                  </TD>
                  <TD className="text-right tabular-nums">{undFmt.format(c.unidades)}</TD>
                  <TD className="text-right tabular-nums">{kgFmt.format(c.kg)}</TD>
                </TR>
              ))}
            </TBody>
            <tfoot>
              <TR className="border-t-2 border-primary/20 bg-primary/5 hover:bg-primary/5">
                <TD colSpan={2} className="py-3 text-right text-base font-bold">TOTALES</TD>
                <TD className="py-3 text-right text-base font-bold tabular-nums">{undFmt.format(data?.totalUnidades ?? 0)}</TD>
                <TD className="py-3 text-right text-base font-bold tabular-nums">{kgFmt.format(data?.totalKg ?? 0)}</TD>
              </TR>
            </tfoot>
          </Table>
        )}
      </div>
    </>
  );
}

function DetalleCliente({ cliente, onVolver }: { cliente: ExistenciaCliente; onVolver: () => void }) {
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
      <div className="rounded-xl border border-border bg-card shadow-sm">
        {!productos.length ? (
          <Estado cargando={isLoading} error={isError} vacio="Este cliente no tiene productos en inventario." />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH className="w-16 text-center">No.</TH>
                <TH className="text-center">Producto</TH>
                <TH className="w-32 text-right">Piezas</TH>
                <TH className="w-40 text-right">Cant. (kg)</TH>
              </TR>
            </THead>
            <TBody>
              {productos.map((p, i) => (
                <TR key={p.codigo} title={`Bodegas: ${p.bodegas.join(', ')}`}>
                  <TD className="text-center tabular-nums text-muted-foreground">{no(i)}</TD>
                  <TD className="font-medium">
                    {p.codigo} - {p.producto}
                  </TD>
                  <TD className="text-right tabular-nums">{undFmt.format(p.unidades)}</TD>
                  <TD className="text-right tabular-nums">{kgFmt.format(p.kg)}</TD>
                </TR>
              ))}
            </TBody>
            <tfoot>
              <TR className="border-t-2 border-primary/20 bg-primary/5 hover:bg-primary/5">
                <TD colSpan={2} className="py-3 text-right text-base font-bold">TOTALES</TD>
                <TD className="py-3 text-right text-base font-bold tabular-nums">{undFmt.format(data?.totalUnidades ?? 0)}</TD>
                <TD className="py-3 text-right text-base font-bold tabular-nums">{kgFmt.format(data?.totalKg ?? 0)}</TD>
              </TR>
            </tfoot>
          </Table>
        )}
      </div>
    </>
  );
}
