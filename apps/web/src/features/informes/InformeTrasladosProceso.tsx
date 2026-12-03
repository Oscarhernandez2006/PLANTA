import { useState } from 'react';
import { ChevronRight, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useAuth } from '../auth/auth-context';
import { formatOD } from '../registrar/orden-despacho-api';
import { useDetalleTrasladoProceso, useTrasladosProceso, type DetalleTrasladoProceso, type EstadoOD, type TrasladoProcesoRow } from './api';
import { FiltrosInforme, useFiltrosInforme, usePeriodoInforme } from './InformesPage';
import { AccionesInforme, EstadoHoja, HOJA_CAB, HOJA_CEL, HojaInforme, TotalesHoja } from './hoja-informe';
import {
  CIUDAD_TRASLADO,
  DESTINO_TRASLADO,
  DIRECCION_TRASLADO,
  descargarTrasladoExcel,
  descargarTrasladoPdf,
  clienteTraslado,
  filasTraslado,
  observacionesTraslado,
  tituloTraslado,
  totalesTraslado,
} from './traslado-proceso-export';

const ESTADO_TEXTO: Record<EstadoOD, string> = { activo: 'Abierta', facturado: 'Cerrada', inactivo: 'Inactiva' };

const kg = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const merma = (f: TrasladoProcesoRow) =>
  f.mermaKg == null ? '—' : `${kg(f.mermaKg)} kg · ${(f.mermaPct ?? 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })}%`;

/** Informes Logística → Traslados a proceso: órdenes OD de canales que logística pasa a desposte. */
export function InformeTrasladosProceso() {
  const { rango } = usePeriodoInforme();
  const filtros = useFiltrosInforme();
  const consulta = useTrasladosProceso(rango.hasta, rango.desde);
  const [abierta, setAbierta] = useState<TrasladoProcesoRow | null>(null);
  const todas = consulta.data ?? [];
  const texto = filtros.busqueda.trim().toUpperCase().replace(/^OD/, '');
  const filas = todas.filter(
    (f) =>
      (!filtros.cliente || f.cliente === filtros.cliente) &&
      (!filtros.estado || f.status === filtros.estado) &&
      (!texto || String(f.odNumber).includes(texto) || f.cliente.toUpperCase().includes(texto)),
  );
  const clientes = [...new Set([...todas.map((f) => f.cliente), ...(filtros.cliente ? [filtros.cliente] : [])])].sort();
  const estados = [...new Set(todas.map((f) => f.status))];
  const disponible = !consulta.isLoading && !consulta.isError;
  const totalCaliente = filas.reduce((s, f) => s + f.calienteKg, 0);
  const totalPiezas = filas.reduce((s, f) => s + f.piezas, 0);

  return (
    <>
      <section className="@container order-2 min-h-[27rem] min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-start-2 lg:row-start-2">
        <header className="px-4 py-4 sm:px-5">
          <h2 className="text-lg font-semibold tracking-tight">Traslados de canales a proceso</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Órdenes de despacho de M.P. a proceso (OD): canales que logística traslada a las salas de desposte, con su peso en caliente, en frío y la merma.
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
                  {filas.length} {filas.length === 1 ? 'traslado' : 'traslados'}
                </span>{' '}
                · {totalPiezas} piezas · {kg(totalCaliente)} kg en caliente ·{' '}
              </>
            )}
            {filas.length > 0 && disponible ? 'Selecciona una orden para ver su reporte.' : 'Resultados del periodo seleccionado.'}
          </p>
        </div>
        {!disponible || !filas.length ? (
          <div className="flex min-h-40 flex-col items-center justify-center gap-2 p-5 text-center text-sm text-muted-foreground">
            {consulta.isLoading ? (
              <div role="status" className="w-full space-y-2">
                <span className="sr-only">Cargando traslados…</span>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-8 animate-pulse rounded bg-muted" />
                ))}
              </div>
            ) : consulta.isError ? (
              <>
                <p role="alert" className="text-destructive">No se pudieron cargar los traslados.</p>
                <Button variant="outline" onClick={() => void consulta.refetch()}>Reintentar</Button>
              </>
            ) : (
              <>
                <Inbox className="size-7" />
                No hay traslados a proceso que coincidan con los filtros.
              </>
            )}
          </div>
        ) : (
          <>
            <div className="mx-4 mb-4 hidden overflow-hidden rounded-lg border border-border/60 sm:mx-5 @min-[44rem]:block">
              <Table>
                <THead className="bg-muted/45">
                  <TR>
                    {['Orden', 'Fecha', 'Cliente', 'Piezas', 'Caliente', 'Frío', 'Merma', 'Estado'].map((c) => (
                      <TH
                        key={c}
                        scope="col"
                        className={cn(
                          'h-11 px-4 py-2 leading-snug',
                          c === 'Cliente' && 'w-1/4',
                          ['Piezas', 'Caliente', 'Frío', 'Merma'].includes(c) && 'text-right',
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
                          {formatOD(f.odNumber)}
                        </button>
                        {f.ordenesProduccion.length > 0 && (
                          <span className="block text-xs text-muted-foreground">
                            {f.ordenesProduccion.map((n) => `OP${n}`).join(' · ')}
                          </span>
                        )}
                      </TD>
                      <TD className="px-4 py-3.5 whitespace-nowrap tabular-nums">{f.fecha}</TD>
                      <TD className="px-4 py-3.5 font-medium leading-snug uppercase wrap-anywhere">{f.cliente}</TD>
                      <TD className="px-4 py-3.5 text-right tabular-nums">{f.piezas}</TD>
                      <TD className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">{kg(f.calienteKg)} kg</TD>
                      <TD className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                        {f.pesadasFrio ? `${kg(f.frioKg)} kg` : '—'}
                        {f.pesadasFrio > 0 && f.pesadasFrio < f.piezas && (
                          <span className="block text-xs text-muted-foreground">{f.pesadasFrio} de {f.piezas} pesadas</span>
                        )}
                      </TD>
                      <TD className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">{merma(f)}</TD>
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
                        {formatOD(f.odNumber)} · {f.fecha}
                      </span>
                      <span className="block text-sm uppercase">{f.cliente}</span>
                      <span className="block text-xs text-muted-foreground">
                        {f.piezas} piezas · {kg(f.calienteKg)} kg caliente · merma {merma(f)}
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
      {abierta && <ReporteTrasladoDialog orden={abierta} onClose={() => setAbierta(null)} />}
    </>
  );
}

/** Detalle de la OD con el mismo diseño del PDF, y descarga en PDF y Excel. */
export function ReporteTrasladoDialog({
  orden,
  onClose,
}: {
  orden: Pick<TrasladoProcesoRow, 'id' | 'odNumber'>;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const operario = user?.fullName ?? '';
  const detalle = useDetalleTrasladoProceso(orden.id);
  const d = detalle.data;
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);

  async function exportar(tipo: 'pdf' | 'excel') {
    if (!d) return;
    setExportando(tipo);
    try {
      if (tipo === 'pdf') await descargarTrasladoPdf(d, operario);
      else await descargarTrasladoExcel(d, operario);
    } finally {
      setExportando(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Traslado de canales a desposte · ${formatOD(orden.odNumber)}`}
      className="max-w-[min(96vw,72rem)]"
      scrollInterno
      acciones={
        <AccionesInforme
          exportando={exportando}
          disabled={!d?.piezas.length}
          onExportar={exportar}
          actualizar={{ cargando: detalle.isFetching, onClick: () => void detalle.refetch() }}
        />
      }
    >
      {!d ? <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} /> : <ReporteTraslado d={d} operario={operario} />}
    </Dialog>
  );
}

const k2 = (n: number | null) =>
  n == null ? '—' : n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Hoja del reporte: misma estructura del PDF (datos, piezas, totales y observaciones). */
function ReporteTraslado({ d, operario }: { d: DetalleTrasladoProceso; operario: string }) {
  const t = totalesTraslado(d);
  const k1 = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <HojaInforme titulo={tituloTraslado(d)} operario={operario} className="min-w-[60rem]">
      <table className="w-full table-fixed border-collapse text-center">
        <tbody>
          <tr>
            <td className={HOJA_CAB}>FECHA DE TRASLADO</td>
            <td colSpan={2} className={HOJA_CAB}>CLIENTE</td>
          </tr>
          <tr>
            <td className={HOJA_CEL}>{d.fecha}</td>
            <td colSpan={2} className={cn(HOJA_CEL, 'uppercase')}>{clienteTraslado(d)}</td>
          </tr>
          <tr>
            <td className={HOJA_CAB}>DESTINO</td>
            <td className={HOJA_CAB}>DIRECCIÓN</td>
            <td className={HOJA_CAB}>CIUDAD</td>
          </tr>
          <tr>
            <td className={HOJA_CEL}>{DESTINO_TRASLADO}</td>
            <td className={HOJA_CEL}>{DIRECCION_TRASLADO}</td>
            <td className={HOJA_CEL}>{CIUDAD_TRASLADO}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse text-center text-xs">
        <thead>
          <tr>
            <th rowSpan={2} className={HOJA_CAB}>No.</th>
            <th colSpan={4} className={HOJA_CAB}>SACRIFICIO</th>
            <th rowSpan={2} className={HOJA_CAB}>GÉNERO</th>
            <th colSpan={2} className={HOJA_CAB}>PIEZA</th>
            <th colSpan={2} className={HOJA_CAB}>PESAJE</th>
            <th colSpan={2} className={HOJA_CAB}>MERMA</th>
            <th rowSpan={2} className={HOJA_CAB}>OBSERVACIÓN</th>
          </tr>
          <tr>
            {['LOTE', 'FECHA', 'CÓDIGO', 'TURNO', 'BARCODE', 'TIPO', 'CALIENTE(kg)', 'FRÍO(kg)', 'kg', '%'].map((c) => (
              <th key={c} className={HOJA_CAB}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filasTraslado(d).map((f) => (
            <tr key={f.no} className="hover:bg-primary/5">
              <td className={HOJA_CEL}>{f.no}</td>
              <td className={HOJA_CEL}>{f.lote}</td>
              <td className={cn(HOJA_CEL, 'whitespace-nowrap')}>{f.fecha}</td>
              <td className={HOJA_CEL}>{f.codigo}</td>
              <td className={HOJA_CEL}>{f.turno}</td>
              <td className={cn(HOJA_CEL, 'whitespace-nowrap')}>{f.genero}</td>
              <td className={cn(HOJA_CEL, 'whitespace-nowrap')}>{f.barcode}</td>
              <td className={HOJA_CEL}>{f.tipo}</td>
              <td className={cn(HOJA_CEL, 'text-right tabular-nums')}>{k2(f.caliente)}</td>
              <td className={cn(HOJA_CEL, 'text-right tabular-nums')}>{k2(f.frio)}</td>
              <td className={cn(HOJA_CEL, 'text-right tabular-nums')}>{k2(f.mermaKg)}</td>
              <td className={cn(HOJA_CEL, 'text-right tabular-nums')}>{k2(f.mermaPct)}</td>
              <td className={cn(HOJA_CEL, 'text-left')}>{f.observaciones}</td>
            </tr>
          ))}
          {!d.piezas.length && (
            <tr>
              <td colSpan={13} className={cn(HOJA_CEL, 'py-4 text-gray-500')}>Esta orden no tiene canales.</td>
            </tr>
          )}
        </tbody>
      </table>

      <TotalesHoja
        datos={[
          ['PIEZAS', t.piezas],
          ['CALIENTE(kg)', k1(t.caliente)],
          ['FRÍO(kg)', k1(t.frio)],
          ['PROMEDIO(kg)', k1(t.promedio)],
          ['MERMA(kg | %)', t.mermaKg == null ? '—' : `${k2(t.mermaKg)} | ${k2(t.mermaPct)}`],
        ]}
      />

      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={HOJA_CAB}>OBSERVACIONES</td>
          </tr>
          <tr>
            <td className={cn(HOJA_CEL, 'h-16 align-top')}>{observacionesTraslado(d)}</td>
          </tr>
        </tbody>
      </table>
    </HojaInforme>
  );
}
