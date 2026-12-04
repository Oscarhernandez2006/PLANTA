import { useState } from 'react';
import { ChevronRight, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useAuth } from '../auth/auth-context';
import { formatOT } from '../registrar/orden-traslado-api';
import { useDetalleTrasladoOt, useTrasladosOt, type DetalleTrasladoOt, type EstadoOD, type TrasladoOtRow } from './api';
import { FiltrosInforme, useFiltrosInforme, usePeriodoInforme } from './InformesPage';
import { AccionesInforme, EstadoHoja, HOJA_CAB, HOJA_CEL, HojaInforme } from './hoja-informe';
import {
  ESTADO_OT,
  bodegasOt,
  descargarOtExcel,
  descargarOtPdf,
  kgOt,
  observacionesOt,
  ocsOt,
  tituloOt,
  tituloTablaOt,
} from './traslados-ot-export';

const ESTADO_TEXTO: Record<EstadoOD, string> = { activo: 'Activa', facturado: 'Finalizada', inactivo: 'Inactiva' };

const kg = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Informes Logística → Traslados: órdenes de traslado (OT) a sala con su cliente y bodega de origen. */
export function InformeTraslados() {
  const { rango } = usePeriodoInforme();
  const filtros = useFiltrosInforme();
  const consulta = useTrasladosOt(rango.hasta, rango.desde);
  const [abierta, setAbierta] = useState<TrasladoOtRow | null>(null);
  const todas = consulta.data ?? [];
  const texto = filtros.busqueda.trim().toUpperCase().replace(/^OT/, '');
  const filas = todas.filter(
    (f) =>
      (!filtros.cliente || f.cliente === filtros.cliente) &&
      (!filtros.estado || f.status === filtros.estado) &&
      (!texto ||
        String(f.otNumber).includes(texto) ||
        f.cliente.toUpperCase().includes(texto) ||
        f.bodegas.some((b) => b.bodega.toUpperCase().includes(texto))),
  );
  const clientes = [...new Set([...todas.map((f) => f.cliente), ...(filtros.cliente ? [filtros.cliente] : [])])].sort();
  const estados = [...new Set(todas.map((f) => f.status))];
  const disponible = !consulta.isLoading && !consulta.isError;
  const totalKg = filas.reduce((s, f) => s + f.kg, 0);
  const totalPiezas = filas.reduce((s, f) => s + f.piezas, 0);

  return (
    <>
      <section className="@container order-2 min-h-[27rem] min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-start-2 lg:row-start-2">
        <header className="px-4 py-4 sm:px-5">
          <h2 className="text-lg font-semibold tracking-tight">Traslados</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Órdenes de traslado (OT) de materia prima a sala: cliente, bodega de la que salió el producto y lo trasladado por código.
          </p>
        </header>
        <div className="mx-3 rounded-lg bg-muted/50 px-3 py-2.5">
          <FiltrosInforme filtros={{ ...filtros, clientes, estados }} estados={ESTADO_TEXTO} />
        </div>
        <div className="px-4 py-2.5 sm:px-5">
          <p className="text-xs text-muted-foreground">
            {disponible && (
              <>
                <span className="font-semibold text-primary">
                  {filas.length} {filas.length === 1 ? 'orden' : 'órdenes'}
                </span>{' '}
                · {totalPiezas} piezas · {kg(totalKg)} kg ·{' '}
              </>
            )}
            {filas.length > 0 && disponible ? 'Selecciona una orden para ver su reporte.' : 'Resultados del periodo seleccionado.'}
          </p>
        </div>
        {!disponible || !filas.length ? (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 p-5 text-center text-sm text-muted-foreground">
            {consulta.isLoading ? (
              <div role="status" className="w-full space-y-2">
                <span className="sr-only">Cargando órdenes…</span>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-8 animate-pulse rounded bg-muted" />
                ))}
              </div>
            ) : consulta.isError ? (
              <>
                <p role="alert" className="text-destructive">No se pudieron cargar las órdenes de traslado.</p>
                <Button variant="outline" onClick={() => void consulta.refetch()}>Reintentar</Button>
              </>
            ) : (
              <>
                <Inbox className="size-7" />
                No hay órdenes de traslado que coincidan con los filtros.
              </>
            )}
          </div>
        ) : (
          <>
            <div className="mx-4 mb-4 hidden overflow-hidden rounded-lg border border-border/60 sm:mx-5 @min-[44rem]:block">
              <Table>
                <THead className="bg-muted/45">
                  <TR>
                    {['Orden', 'Fecha', 'Cliente', 'Bodega origen', 'Trasladado', 'Estado'].map((c) => (
                      <TH
                        key={c}
                        scope="col"
                        className={cn(
                          'h-11 px-4 py-2 leading-snug',
                          c === 'Cliente' && 'w-1/4',
                          c === 'Trasladado' && 'text-right',
                        )}
                      >
                        {c}
                      </TH>
                    ))}
                    <TH scope="col" className="w-11 px-3"><span className="sr-only">Detalle</span></TH>
                  </TR>
                </THead>
                <TBody>
                  {filas.map((f) => (
                    <TR key={f.id} onClick={() => setAbierta(f)} className="cursor-pointer border-border/60 hover:bg-primary/5">
                      <TD className="px-4 py-3.5">
                        <button
                          type="button"
                          className="font-semibold whitespace-nowrap text-primary hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAbierta(f);
                          }}
                        >
                          {formatOT(f.otNumber)}
                        </button>
                        {f.ocNumbers.length > 0 && (
                          <span className="block text-xs text-muted-foreground">{ocsOt(f.ocNumbers)}</span>
                        )}
                      </TD>
                      <TD className="px-4 py-3.5 whitespace-nowrap tabular-nums">{f.fecha}</TD>
                      <TD className="px-4 py-3.5 font-medium leading-snug uppercase wrap-anywhere">{f.cliente}</TD>
                      <TD className="px-4 py-3.5 leading-snug wrap-anywhere">{bodegasOt(f.bodegas, f.cliente)}</TD>
                      <TD className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                        {kg(f.kg)} kg
                        <span className="block text-xs text-muted-foreground">{f.piezas} piezas</span>
                      </TD>
                      <TD className="px-4 py-3.5">{ESTADO_TEXTO[f.status]}</TD>
                      <TD className="px-3 py-3.5 text-muted-foreground"><ChevronRight aria-hidden="true" className="size-4" /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <ul className="divide-y divide-border/60 @min-[44rem]:hidden">
              {filas.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setAbierta(f)}
                    className="flex w-full min-w-0 items-center gap-2 px-4 py-3 text-left hover:bg-primary/5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-primary">
                        {formatOT(f.otNumber)} · {f.fecha}
                      </span>
                      <span className="block text-sm uppercase">{f.cliente}</span>
                      <span className="block text-xs text-muted-foreground">
                        Bodega {bodegasOt(f.bodegas, f.cliente)} · {f.piezas} piezas · {kg(f.kg)} kg
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {abierta && <ReporteOtDialog orden={abierta} onClose={() => setAbierta(null)} />}
    </>
  );
}

function ReporteOtDialog({ orden, onClose }: { orden: TrasladoOtRow; onClose: () => void }) {
  const { user } = useAuth();
  const operario = user?.fullName ?? '';
  const detalle = useDetalleTrasladoOt(orden.id);
  const d = detalle.data;
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);

  async function exportar(tipo: 'pdf' | 'excel') {
    if (!d) return;
    setExportando(tipo);
    try {
      if (tipo === 'pdf') await descargarOtPdf(d, operario);
      else await descargarOtExcel(d, operario);
    } finally {
      setExportando(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Traslado · ${formatOT(orden.otNumber)}`}
      className="max-w-[min(96vw,60rem)]"
      scrollInterno
      acciones={
        <AccionesInforme
          exportando={exportando}
          disabled={!d}
          onExportar={exportar}
          actualizar={{ cargando: detalle.isFetching, onClick: () => void detalle.refetch() }}
        />
      }
    >
      {!d ? <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} /> : <ReporteOt d={d} operario={operario} />}
    </Dialog>
  );
}

const NUM = cn(HOJA_CEL, 'text-right tabular-nums');
const TOT = cn(HOJA_CAB, 'text-right tabular-nums');

/** Hoja del reporte con la misma estructura del PDF. */
function ReporteOt({ d, operario }: { d: DetalleTrasladoOt; operario: string }) {
  return (
    <HojaInforme titulo={tituloOt(d)} operario={operario} className="min-w-[48rem]">
      <table className="w-full table-fixed border-collapse text-center">
        <tbody>
          <tr>
            <td className={HOJA_CAB}>N.I.T / C.C.</td>
            <td className={HOJA_CAB}>CLIENTE</td>
            <td className={HOJA_CAB}>ESTADO</td>
          </tr>
          <tr>
            <td className={HOJA_CEL}>{d.clienteNit ?? '—'}</td>
            <td className={cn(HOJA_CEL, 'uppercase')}>{d.cliente}</td>
            <td className={HOJA_CEL}>{ESTADO_OT[d.status]}</td>
          </tr>
          <tr>
            <td className={HOJA_CAB}>FECHA TRASLADO</td>
            <td className={HOJA_CAB}>BODEGA ORIGEN</td>
            <td className={HOJA_CAB}>ORDEN ACOND. (OC)</td>
          </tr>
          <tr>
            <td className={HOJA_CEL}>{d.fecha}</td>
            <td className={HOJA_CEL}>{bodegasOt(d.bodegas, d.cliente)}</td>
            <td className={HOJA_CEL}>{ocsOt(d.ocNumbers)}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse text-center text-xs">
        <thead>
          <tr>
            <th colSpan={5} className={HOJA_CAB}>{tituloTablaOt(d)}</th>
          </tr>
          <tr>
            {['No.', 'CÓDIGO', 'PRODUCTO', 'PIEZAS', 'CANT.(kg)'].map((c) => (
              <th key={c} className={HOJA_CAB}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.productos.map((p, i) => (
            <tr key={p.codigo} className="hover:bg-primary/5">
              <td className={HOJA_CEL}>{i + 1}</td>
              <td className={HOJA_CEL}>{p.codigo}</td>
              <td className={cn(HOJA_CEL, 'text-left')}>{p.producto}</td>
              <td className={NUM}>{p.piezas}</td>
              <td className={NUM}>{kgOt(p.kg)}</td>
            </tr>
          ))}
          {!d.productos.length && (
            <tr>
              <td colSpan={5} className={cn(HOJA_CEL, 'py-4 text-gray-500')}>La orden de traslado no tiene productos.</td>
            </tr>
          )}
          <tr>
            <td colSpan={3} className={HOJA_CAB}>TOTALES</td>
            <td className={TOT}>{d.totales.piezas}</td>
            <td className={TOT}>{kgOt(d.totales.kg)}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={HOJA_CAB}>OBSERVACIONES</td>
          </tr>
          <tr>
            <td className={cn(HOJA_CEL, 'h-16 align-top')}>{observacionesOt(d)}</td>
          </tr>
        </tbody>
      </table>
    </HojaInforme>
  );
}
