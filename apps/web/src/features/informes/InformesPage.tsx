import { createContext, Fragment, useContext, useState } from 'react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Info,
  FileBarChart,
  FileDown,
  FileSpreadsheet,
  FileText,
  Inbox,
  LoaderCircle,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table';
import { cn, calendarToday as today } from '@/lib/utils';
import { useAuth } from '../auth/auth-context';
import { AccionesInforme, EstadoHoja, HOJA_CAB, HOJA_CEL, HojaInforme, TotalesHoja } from './hoja-informe';
import { descargarDespachoPdf } from './despacho-canales-export';
import { descargarListadoExcel, descargarListadoPdf, type ListadoInforme } from './listado-export';
import { desplazarFecha, pesoInforme, ResumenInforme } from './resumen-informe';
import { DescargasDesposte } from './DescargasDesposte';
import { InformeDespachos } from './InformeDespachos';
import { InformeTrasladosProceso, ReporteTrasladoDialog } from './InformeTrasladosProceso';
import { InformeTraslados } from './InformeTraslados';
import { InformeAcondicionamiento } from './InformeAcondicionamiento';
import {
  columnasInternas,
  descargarInternoExcel,
  descargarInternoPdf,
  encabezadoInterno,
  resumenInterno,
  textoAlerta,
} from './canal-caliente-interno';
import { formatPieza } from '../rotulado/etiqueta-desposte-zpl';
import { formatOB, type OrdenBeneficioStatus } from '../registrar/orden-beneficio-api';
import { PrepararOrdenDialog } from '../registrar/PrepararOrden';
import {
  useDetalleCanalCaliente,
  useDetalleProduccion,
  obtenerDetalleTrasladoProceso,
  useListadoInforme,
  exportarFilasInforme,
  useDetalleSacrificio,
  type CampoListado,
  type TipoListado,
  useDetalleProceso,
  type InformeProcesoRow,
  type InformeCanalCalienteRow,
  type InformeProduccionRow,
  type InformeSacrificioRow,
} from './api';
import {
  GRUPOS_SACRIFICIO,
  LEYENDA_SACRIFICIO,
  TIPOS_ANIMAL,
  clienteTexto,
  conteoAnimales,
  descargarSacrificioExcel,
  descargarSacrificioPdf,
  filasSacrificio,
  guiasEncabezado,
  num,
  tituloSacrificio,
} from './sacrificio-export';
import {
  COLUMNAS_ANIMALES,
  COLUMNAS_SUBPRODUCTOS,
  LEYENDA_PROCESO,
  bloquesResumen,
  descargarProcesoExcel,
  descargarProcesoPdf,
  filasAnimales,
  filasSubproductos,
  num as numProceso,
  personal,
  textoCelda,
  totalesResumen,
} from './proceso-export';
import {
  ESTADO_OP_LABEL,
  consecutivoProduccion,
  descargarProduccionExcel,
  descargarProduccionPdf,
  totalesEtiquetado,
  analisisProduccion,
  totalesProduccion,
} from './produccion-export';

const INFORMES = [
  { key: 'sacrificio', label: 'Sacrificio', descripcion: 'Guías y animales sacrificados', disponible: true },
  { key: 'canal-caliente', label: 'Canal caliente', descripcion: 'Pesaje y órdenes de proceso', disponible: true },
  { key: 'proceso-general', label: 'Proceso general', descripcion: 'Trazabilidad por orden de beneficio', disponible: true },
  { key: 'produccion', label: 'Producción', descripcion: 'Órdenes, piezas y rotulado', disponible: true },
  { key: 'acondicionamiento', label: 'Acondicionamiento', descripcion: 'Salida de inventario (OT) y entrada (OC)', disponible: true },
  { key: 'despachos', label: 'Despachos', descripcion: 'Guías de transporte / remisiones', disponible: true },
  { key: 'traslados-proceso', label: 'Traslados a proceso', descripcion: 'Canales de M.P. a desposte (OD)', disponible: true },
  { key: 'traslados', label: 'Traslados', descripcion: 'Órdenes de traslado (OT) a sala', disponible: true },
] as const;

type InformeKey = (typeof INFORMES)[number]['key'];

/** Cada área del menú tiene su módulo de informes con sus propios tipos. */
const GRUPOS_INFORME = {
  beneficio: { titulo: 'Informe Beneficio', informes: ['sacrificio', 'canal-caliente', 'proceso-general'] },
  desposte: { titulo: 'Informe Desposte', informes: ['produccion', 'acondicionamiento'] },
  logistica: { titulo: 'Informes Logística', informes: ['despachos', 'traslados-proceso', 'traslados'] },
} as const satisfies Record<string, { titulo: string; informes: readonly InformeKey[] }>;

export type GrupoInforme = keyof typeof GRUPOS_INFORME;

type RangoInforme = { desde: string; hasta: string };
const PeriodoInforme = createContext<{
  rango: RangoInforme;
  cambiar: (rango: RangoInforme) => void;
} | null>(null);

export function usePeriodoInforme() {
  const periodo = useContext(PeriodoInforme);
  if (!periodo) throw new Error('Falta el periodo del informe.');
  return periodo;
}

function rangoReciente(dias: number): RangoInforme {
  const hasta = today();
  return { desde: desplazarFecha(hasta, 1 - dias), hasta };
}

export function InformesPage({ grupo }: { grupo: GrupoInforme }) {
  const config = GRUPOS_INFORME[grupo];
  const informes = INFORMES.filter((i) => (config.informes as readonly InformeKey[]).includes(i.key));
  const [seleccionado, setSeleccionado] = useState<InformeKey>(informes[0].key);
  const [periodo, setPeriodo] = useState('30');
  const [rango, setRango] = useState(() => rangoReciente(30));
  const actual = INFORMES.find((i) => i.key === seleccionado);
  const queryClient = useQueryClient();
  const queryKey = ['informes', seleccionado, 'listado-paginado'];
  const actualizando = useIsFetching({ queryKey }) > 0;

  return (
    <PeriodoInforme.Provider value={{ rango, cambiar: (r) => { setPeriodo('personalizado'); setRango(r); } }}>
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
        <FileBarChart className="size-9 shrink-0 text-primary" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{config.titulo}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Consulta, analiza y exporta la información operativa de planta.</p>
        </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Periodo" className="h-10 w-auto bg-card" value={periodo} onChange={(e) => {
            const valor = e.target.value;
            setPeriodo(valor);
            if (valor !== 'personalizado') setRango(rangoReciente(Number(valor)));
          }}>
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="60">Últimos 60 días</option>
            <option value="personalizado">Periodo personalizado</option>
          </Select>
          <Button type="button" className="h-10" disabled={!actual?.disponible || actualizando} onClick={() => void queryClient.invalidateQueries({ queryKey })}>
            <RefreshCw className={cn('size-4', actualizando && 'animate-spin')} />
            {actualizando ? 'Actualizando…' : 'Actualizar'}
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-3 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)]">
        <nav aria-label="Tipos de informe" className="order-1 min-w-0 lg:col-start-1 lg:row-start-2 lg:self-stretch lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-2 lg:shadow-sm">
          <p className="px-2 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:pt-2">Tipos de informe</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1 sm:grid-cols-3 lg:grid-cols-1 lg:bg-transparent lg:p-0">
            {informes.map((i) => (
              <button
                key={i.key}
                type="button"
                onClick={() => {
                  if (i.disponible && i.key !== 'produccion' && rango.hasta > today()) {
                    setRango(rangoReciente(30));
                    setPeriodo('30');
                  }
                  setSeleccionado(i.key);
                }}
                aria-pressed={seleccionado === i.key}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring lg:gap-3 lg:px-3 lg:py-3',
                  seleccionado === i.key ? 'bg-card text-primary shadow-sm lg:bg-primary/10 lg:shadow-none' : 'hover:bg-muted',
                  !i.disponible && seleccionado !== i.key && 'text-muted-foreground',
                )}
              >
                <FileText className="size-4 shrink-0 text-primary lg:size-5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold lg:text-sm">{i.label}</span>
                  <span className={cn('text-xs text-muted-foreground', i.disponible && 'hidden lg:block')}>{i.descripcion}</span>
                </span>
                <ChevronRight className="hidden size-4 shrink-0 lg:block" />
              </button>
            ))}
          </div>
        </nav>
          {seleccionado === 'canal-caliente' && <InformeCanalCaliente />}
          {seleccionado === 'produccion' && <InformeProduccion />}
          {seleccionado === 'sacrificio' && <InformeSacrificio />}
          {seleccionado === 'proceso-general' && <InformeProceso />}
          {seleccionado === 'despachos' && <InformeDespachos />}
          {seleccionado === 'traslados-proceso' && <InformeTrasladosProceso />}
          {seleccionado === 'traslados' && <InformeTraslados />}
          {seleccionado === 'acondicionamiento' && <InformeAcondicionamiento />}
          {actual && !actual.disponible && (
            <section className="order-2 flex min-h-60 flex-col items-center justify-center gap-2 rounded-xl bg-card p-6 text-center shadow-sm lg:col-start-2 lg:row-start-2">
              <FileText className="size-7 text-primary" />
              <h2 className="font-semibold">{actual.label}</h2>
              <p className="text-sm text-muted-foreground">Este informe aún no está disponible.</p>
            </section>
          )}
      </div>
    </div>
    </PeriodoInforme.Provider>
  );
}

const ESTADO_LABEL: Record<OrdenBeneficioStatus, string> = {
  activo: 'Activo',
  inactivo: 'Inactivo',
  procesado: 'Procesado',
};

type FilaFiltrable = { cliente: string; status: string; clienteId?: string };

export function useFiltrosInforme() {
  const [busqueda, setBusqueda] = useState('');
  const [cliente, setCliente] = useState('');
  const [estado, setEstado] = useState('');
  return {
    busqueda, setBusqueda,
    cliente, setCliente,
    estado, setEstado,
    limpiar: () => { setBusqueda(''); setCliente(''); setEstado(''); },
  };
}

export function FiltrosInforme({
  filtros, estados, limitarFecha = true, todosEstados = 'Todos los estados',
}: {
  filtros: ReturnType<typeof useFiltrosInforme> & { clientes: string[]; estados: string[] };
  estados: Record<string, string>;
  limitarFecha?: boolean;
  /** Texto de la opción "todos" del segundo filtro (estado, tipo…). */
  todosEstados?: string;
}) {
  const { rango: { desde, hasta }, cambiar } = usePeriodoInforme();
  const [errorFecha, setErrorFecha] = useState('');
  const cambiarFecha = (campo: keyof RangoInforme, value: string) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const nuevo = { desde, hasta, [campo]: value };
    if (campo === 'hasta' && (desde > value || desde < desplazarFecha(value, -60))) {
      nuevo.desde = desplazarFecha(value, -29);
    }
    if (nuevo.desde > nuevo.hasta || (limitarFecha && nuevo.hasta > today()) || nuevo.desde < desplazarFecha(nuevo.hasta, -60)) {
      setErrorFecha('Elige un rango válido, con un máximo de 60 días de diferencia.');
      return;
    }
    setErrorFecha('');
    cambiar(nuevo);
  };
  return (
    <div className="grid grid-cols-2 items-end gap-2 @min-[53rem]:grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <label className="col-span-2 min-w-0 text-xs font-semibold text-muted-foreground @min-[53rem]:col-span-1">
        <span className="sr-only">Buscar</span>
        <span className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <Input className="h-9 bg-card pl-9 font-normal text-foreground shadow-none" value={filtros.busqueda} maxLength={200}
            onChange={(e) => filtros.setBusqueda(e.target.value)} placeholder="Orden, cliente u otro dato…" />
        </span>
      </label>
      <label className="min-w-0 text-xs font-semibold text-muted-foreground">
        <span className="sr-only">Cliente</span>
        <Select className="h-9 bg-card font-normal text-foreground shadow-none" value={filtros.cliente} onChange={(e) => filtros.setCliente(e.target.value)}>
          <option value="">Todos los clientes</option>
          {filtros.clientes.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-muted-foreground">
        <span className="sr-only">Estado</span>
        <Select className="h-9 bg-card font-normal text-foreground shadow-none" value={filtros.estado} onChange={(e) => filtros.setEstado(e.target.value)}>
          <option value="">{todosEstados}</option>
          {filtros.estados.map((e) => <option key={e} value={e}>{estados[e] ?? e}</option>)}
        </Select>
      </label>
      <label className="min-w-0 space-y-1 text-xs font-semibold text-muted-foreground">
        Desde
        <Input type="date" className="h-9 min-w-0 bg-card font-normal text-foreground shadow-none" value={desde}
          min={desplazarFecha(hasta, -60)} max={hasta} onChange={(e) => cambiarFecha('desde', e.target.value)} />
      </label>
      <label className="min-w-0 space-y-1 text-xs font-semibold text-muted-foreground">
        Hasta
        <Input type="date" className="h-9 min-w-0 bg-card font-normal text-foreground shadow-none" value={hasta} max={limitarFecha ? today() : undefined}
          onChange={(e) => cambiarFecha('hasta', e.target.value)} />
      </label>
      <Button type="button" variant="ghost" className="h-9 justify-self-start self-end px-2 text-xs text-muted-foreground"
        disabled={!filtros.busqueda && !filtros.cliente && !filtros.estado && !errorFecha}
        aria-label="Limpiar filtros" onClick={() => { filtros.limpiar(); setErrorFecha(''); }}>
        <X className="size-4" /> Limpiar
      </Button>
      {errorFecha && <p role="alert" className="col-span-full text-xs text-destructive">{errorFecha}</p>}
    </div>
  );
}

function ExportarListado({ preparar, disponible }: { preparar: () => Promise<ListadoInforme>; disponible: boolean }) {
  const [exportando, setExportando] = useState(false);
  const [resultado, setResultado] = useState<'error' | 'listo' | null>(null);

  async function exportar(tipo: 'pdf' | 'excel') {
    setExportando(true);
    setResultado(null);
    try {
      const listado = await preparar();
      if (tipo === 'pdf') await descargarListadoPdf(listado);
      else await descargarListadoExcel(listado);
      setResultado('listo');
    } catch (err) {
      console.error('Error al exportar el listado de informes:', err);
      setResultado('error');
    } finally {
      setExportando(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Exportar listado filtrado">
        {resultado === 'error' && <span role="alert" className="text-xs text-destructive">No se pudo exportar. Intenta nuevamente.</span>}
        {resultado === 'listo' && <span role="status" className="text-xs text-primary">Archivo generado</span>}
        {exportando && <LoaderCircle aria-label="Generando archivo" className="size-4 animate-spin text-primary" />}
        <Button type="button" variant="outline" className="h-9" title="Exportar listado filtrado a PDF" disabled={!disponible || exportando} onClick={() => exportar('pdf')}>
          <FileDown className="size-4" /> PDF
        </Button>
        <Button type="button" variant="outline" className="h-9 text-primary" title="Exportar listado filtrado a Excel" disabled={!disponible || exportando} onClick={() => exportar('excel')}>
          <FileSpreadsheet className="size-4" /> Excel
        </Button>
    </div>
  );
}

function EstadoInforme({ estado, label }: { estado: string; label: string }) {
  return (
    <span className={cn(
      'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold',
      estado === 'activo' ? 'bg-primary/10 text-primary' :
        estado === 'inactivo' ? 'bg-muted text-muted-foreground' : 'bg-emerald-100 text-emerald-800',
    )}>{label}</span>
  );
}

function ListadoOrdenes<T extends FilaFiltrable & { id: string }>({
  titulo, archivo, descripcion, estados, tipo, columnas, campos,
  celdas, abrir, limitarFecha,
}: {
  titulo: string;
  archivo: string;
  descripcion: string;
  estados: Record<string, string>;
  tipo: TipoListado;
  columnas: string[];
  campos: (CampoListado | null)[];
  celdas: (fila: T) => string[];
  abrir: (fila: T) => void;
  limitarFecha?: boolean;
}) {
  const { rango } = usePeriodoInforme();
  const filtros = useFiltrosInforme();
  const [orden, setOrden] = useState<{ col: number; asc: boolean } | null>(null);
  const [pagina, setPagina] = useState({ clave: '', indice: 0 });
  const nombres = [...columnas, 'Estado'];
  const camposOrden = [...campos, 'estado' as const];
  const params = {
    ...rango,
    buscar: filtros.busqueda.trim() || undefined,
    cliente: filtros.cliente || undefined,
    estado: filtros.estado || undefined,
    ordenar: orden ? camposOrden[orden.col] ?? undefined : undefined,
    direccion: orden ? (orden.asc ? 'asc' as const : 'desc' as const) : undefined,
  };
  const clave = JSON.stringify(params);
  const indice = pagina.clave === clave ? pagina.indice : 0;
  const consulta = useListadoInforme<T>(tipo, { ...params, pagina: indice + 1 });
  const total = consulta.data?.total ?? 0;
  const paginas = Math.ceil(total / 20);
  const valoresDe = (fila: T) => [...celdas(fila), estados[fila.status] ?? fila.status];
  const visibles = (consulta.data?.filas ?? []).map((fila) => ({ fila, valores: valoresDe(fila) }));
  const disponible = !consulta.isLoading && !consulta.isError;
  const preparar = async (): Promise<ListadoInforme> => {
    const datos = await exportarFilasInforme<T>(tipo, params);
    if (!datos.filas.length) throw new Error('No quedan órdenes para exportar.');
    return {
      titulo, archivo, ...rango, columnas: nombres, filas: datos.filas.map(valoresDe),
      total: tipo === 'canal-caliente' ? `Peso total del listado: ${pesoInforme(datos.pesoFiltrado)}` : undefined,
      filtros: [
        params.buscar && `Búsqueda: ${params.buscar}`,
        params.cliente && `Cliente: ${params.cliente}`,
        params.estado && `Estado: ${estados[params.estado] ?? params.estado}`,
      ].filter((valor): valor is string => Boolean(valor)),
    };
  };
  const opciones = (valores: string[] | undefined, seleccion: string) =>
    [...new Set([...(valores ?? []), ...(seleccion ? [seleccion] : [])])];

  return (
    <>
    <ResumenInforme resumen={disponible ? consulta.data?.resumen : undefined} tipo={tipo} cargando={consulta.isLoading} />
    <section className="@container order-2 min-h-[27rem] min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-start-2 lg:row-start-2">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{descripcion}</p>
        </div>
        <ExportarListado preparar={preparar} disponible={disponible && total > 0} />
      </header>
      <div className="mx-3 rounded-lg bg-muted/50 px-3 py-2.5">
        <FiltrosInforme filtros={{ ...filtros,
          clientes: opciones(consulta.data?.clientes, filtros.cliente),
          estados: opciones(consulta.data?.estados, filtros.estado),
        }} estados={estados} limitarFecha={limitarFecha} />
      </div>
      <div className="px-4 py-2.5 sm:px-5">
        <p className="text-xs text-muted-foreground">
          {disponible && <><span className="font-semibold text-primary">{total} {total === 1 ? 'orden' : 'órdenes'}</span> · </>}
          {total > 0 && disponible ? 'Selecciona una orden para ver su detalle.' : 'Resultados del periodo seleccionado.'}
        </p>
      </div>
      {!disponible || !visibles.length ? (
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 p-5 text-center text-sm text-muted-foreground">
          {consulta.isLoading ? <div role="status" className="w-full space-y-2">
            <span className="sr-only">Cargando órdenes…</span>
            {[1, 2, 3].map((n) => <div key={n} className="h-8 animate-pulse rounded bg-muted" />)}
          </div> : consulta.isError ? (
            <><p role="alert" className="text-destructive">No se pudieron cargar las órdenes.</p>
              <Button variant="outline" onClick={() => void consulta.refetch()}>Reintentar</Button></>
          ) : <><Inbox className="size-7" />{total > 0 ? 'Esta página ya no tiene órdenes.' : 'No hay órdenes que coincidan con los filtros.'}
            {total > 0 && <Button variant="outline" onClick={() => setPagina({ clave, indice: 0 })}>Volver a la primera página</Button>}</>}
        </div>
      ) : (
        <>
          <div className="mx-4 hidden overflow-hidden rounded-lg border border-border/60 sm:mx-5 @min-[44rem]:block">
            <Table>
              <THead className="bg-muted/45">
                <TR>
                  {nombres.map((columna, col) => (
                    <TH key={columna} scope="col" className={cn(
                      'h-11 px-4 py-2 leading-snug',
                      col === 1 && 'w-2/5',
                      camposOrden[col] === 'peso' && 'text-right',
                    )} aria-sort={orden?.col === col ? (orden.asc ? 'ascending' : 'descending') : undefined}>
                      {camposOrden[col] ? <button type="button" className="cursor-pointer text-inherit hover:text-primary" onClick={() =>
                        setOrden({ col, asc: orden?.col === col ? !orden.asc : true })}>
                        {columna}{orden?.col === col && (orden.asc ? ' ↑' : ' ↓')}
                      </button> : columna}
                    </TH>
                  ))}
                  <TH scope="col" className="w-11 px-3"><span className="sr-only">Detalle</span></TH>
                </TR>
              </THead>
              <TBody>
                {visibles.map(({ fila, valores }) => (
                  <TR key={fila.id} onClick={() => abrir(fila)} className="cursor-pointer border-border/60 hover:bg-primary/5">
                    <TD className="px-4 py-3.5">
                      <button type="button" className="font-semibold whitespace-nowrap text-primary hover:underline" onClick={(event) => {
                        event.stopPropagation();
                        abrir(fila);
                      }}>{valores[0]}</button>
                    </TD>
                    {valores.slice(1, -1).map((valor, i) => {
                      const campo = campos[i + 1];
                      return <TD key={columnas[i + 1]} className={cn(
                        'px-4 py-3.5 leading-snug wrap-anywhere',
                        campo === 'cliente' && 'font-medium',
                        (campo === 'fecha' || campo === 'peso' || campo === 'animales') && 'whitespace-nowrap tabular-nums',
                        campo === 'peso' && 'text-right',
                      )}>{valor}</TD>;
                    })}
                    <TD className="px-4 py-3.5 whitespace-nowrap"><EstadoInforme estado={fila.status} label={valores[valores.length - 1]} /></TD>
                    <TD className="px-3 py-3.5 text-muted-foreground"><ChevronRight aria-hidden="true" className="size-4" /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
          <ul className="divide-y divide-border/60 @min-[44rem]:hidden">
            {visibles.map(({ fila, valores }) => (
              <li key={fila.id}>
                <button type="button" onClick={() => abrir(fila)} className="flex w-full min-w-0 items-center gap-2 px-4 py-3 text-left hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-bold text-primary">{valores[0]}</span>
                      <EstadoInforme estado={fila.status} label={valores[valores.length - 1]} />
                    </span>
                    <span className="block text-sm font-medium wrap-break-word">{valores[1]}</span>
                    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {valores.slice(2, -1).map((valor, i) => <span key={columnas[i + 2]} className="max-w-full wrap-break-word">{columnas[i + 2]}: {valor}</span>)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          {paginas > 1 && <nav aria-label="Paginación del listado" className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground">
            <Button type="button" variant="outline" size="sm" disabled={indice === 0} onClick={() => setPagina({ clave, indice: indice - 1 })}>Anterior</Button>
            <span>Página {indice + 1} de {paginas}</span>
            <Button type="button" variant="outline" size="sm" disabled={indice + 1 >= paginas} onClick={() => setPagina({ clave, indice: indice + 1 })}>Siguiente</Button>
          </nav>}
          <div className="mx-4 mt-6 flex items-center gap-2 border-t border-border py-3 text-xs text-muted-foreground sm:mx-5">
            <Info className="size-4 shrink-0 text-primary" /> Abre una orden para consultar sus registros y descargas.
          </div>
        </>
      )}
    </section>
    </>
  );
}

function InformeProduccion() {
  const [detalle, setDetalle] = useState<InformeProduccionRow | null>(null);

  return (
    <>
      <ListadoOrdenes<InformeProduccionRow> tipo="produccion" titulo="Órdenes de producción" archivo="ordenes-produccion"
        descripcion="Consulta la materia prima, las piezas y el rotulado de cada orden."
        estados={ESTADO_OP_LABEL} campos={['orden', 'cliente', 'fecha']}
        limitarFecha={false} columnas={['Consecutivo', 'Cliente', 'Fecha de proceso']} abrir={setDetalle}
        celdas={(r) => [consecutivoProduccion(r), r.clienteNit ? `${r.clienteNit} - ${r.cliente}` : r.cliente, r.processDate]} />
      {detalle && <DetalleProduccionDialog orden={detalle} onClose={() => setDetalle(null)} />}
    </>
  );
}

function DetalleProduccionDialog({
  orden,
  onClose,
}: {
  orden: InformeProduccionRow;
  onClose: () => void;
}) {
  const detalle = useDetalleProduccion(orden.id);
  const { user } = useAuth();
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);
  const [preparando, setPreparando] = useState(false);
  // Filas consolidadas desplegadas para ver su detalle por canastilla.
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  // Reporte de traslado de canales de la OD, abierto desde la tabla de M.P.
  const [traslado, setTraslado] = useState(false);
  const d = detalle.data;
  const tot = d ? totalesProduccion(d) : { piezas: 0, kg: 0 };
  const te = d ? totalesEtiquetado(d) : { canastillas: 0, unds: 0, kg: 0, rendimiento: 0 };
  const an = d ? analisisProduccion(d) : null;
  const generado = new Date(detalle.dataUpdatedAt || Date.now()).toLocaleString('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const cab = cn(HOJA_CAB, 'text-xs uppercase');
  const cel = cn(HOJA_CEL, 'text-center');

  async function exportar(tipo: 'pdf' | 'excel') {
    if (!d) return;
    setExportando(tipo);
    try {
      const trasladoOD = d.dispatchOrderId ? await obtenerDetalleTrasladoProceso(d.dispatchOrderId) : null;
      if (tipo === 'pdf') await descargarProduccionPdf(d, user?.fullName ?? '', trasladoOD);
      else await descargarProduccionExcel(d, user?.fullName ?? '', trasladoOD);
    } finally {
      setExportando(null);
    }
  }

  return (
    <>
    <Dialog
      open
      onClose={traslado ? () => undefined : onClose}
      title={`Informe de producción consecutivo: ${consecutivoProduccion(orden)} | ${generado}`}
      className="max-w-[min(96vw,80rem)]"
      scrollInterno
      acciones={
        <AccionesInforme
          exportando={exportando}
          disabled={!d}
          onExportar={exportar}
          actualizar={{ cargando: detalle.isFetching, onClick: () => void detalle.refetch() }}
        >
          <Button
            variant="outline"
            size="icon"
            className="size-9"
            aria-label="Preparar orden"
            title="Preparar orden"
            onClick={() => setPreparando(true)}
          >
            <Paperclip className="size-4" />
          </Button>
        </AccionesInforme>
      }
    >
      <div className="space-y-4">
        <DescargasDesposte opNumber={orden.opNumber} />
        {!d || !an ? (
          <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} />
        ) : (
          <HojaInforme
            titulo={`INFORME DE PRODUCCIÓN CONSECUTIVO: ${consecutivoProduccion(d)}`}
            operario={user?.fullName ?? ''}
            className="min-w-[64rem]"
          >
            {/* Datos de la orden y trazabilidad */}
            <table className="w-full table-fixed border-collapse text-center">
              <tbody>
                {[
                  [
                    ['CLIENTE', d.cliente],
                    ['PRODUCTO TERMINADO', d.productoTerminado ?? '—'],
                    ['CONSECUTIVO', consecutivoProduccion(d)],
                    ['ESTADO', ESTADO_OP_LABEL[d.status]],
                  ],
                  [
                    ['FECHA DE SACRIFICIO', d.fechaSacrificio ?? '—'],
                    ['FECHA DE INGRESO', d.fechaIngreso ?? '—'],
                    ['FECHA DE PROCESO', d.processDate],
                    [
                      'CIERRE',
                      d.cerradaAt
                        ? `${new Date(d.cerradaAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}${d.cerradaPor ? ` · ${d.cerradaPor}` : ''}`
                        : '—',
                    ],
                  ],
                  [
                    ['LOTE', d.opNumber],
                    ['ÓRDENES DE BENEFICIO', d.obReferencias?.length ? d.obReferencias.map((n) => `OB${n}`).join(', ') : '—'],
                    [d.guias && d.guias.length > 1 ? 'GUÍAS' : 'GUÍA', d.guias?.length ? d.guias.join(', ') : '—'],
                  ],
                ].map((fila, n) => (
                  <Fragment key={n}>
                    <tr>
                      {fila.map(([k], x) => (
                        <td key={String(k)} colSpan={fila.length === 3 && x === 2 ? 2 : 1} className={cn(HOJA_CAB, 'text-xs')}>{k}</td>
                      ))}
                    </tr>
                    <tr>
                      {fila.map(([k, v], x) => (
                        <td key={String(k)} colSpan={fila.length === 3 && x === 2 ? 2 : 1} className={cn(HOJA_CEL, 'tabular-nums')}>{v}</td>
                      ))}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>

            <TotalesHoja
              titulo="RESUMEN"
              datos={[
                ['MATERIA PRIMA', `${kg(an.mpKg)} kg · ${an.canales} canales`],
                ['PRODUCIDO', `${kg(an.producidoKg)} kg · ${an.unds} unds`],
                ['RENDIMIENTO', `${kg(an.rendimiento)} %`],
                ['DIFERENCIA (HUESO, GRASA Y MERMA)', `${kg(an.diferenciaKg)} kg`],
                ['CANASTILLAS', an.canastillas],
                [
                  'PROM. POR CANAL',
                  `${kg(an.canales ? an.producidoKg / an.canales : 0)} kg · ${an.canales ? (an.unds / an.canales).toLocaleString('es-CO', { maximumFractionDigits: 1 }) : 0} unds`,
                ],
              ]}
            />

            {d.control && (
              <TotalesHoja
                titulo="CONTROL"
                datos={[
                  ['NO IMPRESAS', <span className={cn(d.control.noImpresas > 0 && 'text-amber-700')}>{d.control.noImpresas}</span>],
                  ['SOBRANTES', <span className={cn(d.control.sobrantes > 0 && 'text-amber-700')}>{d.control.sobrantes}</span>],
                  ['BORRADAS', <span className={cn(d.control.borradas > 0 && 'text-amber-700')}>{d.control.borradas}</span>],
                  ['REIMPRESIONES', <span className={cn((d.control.reimpresiones ?? 0) > 0 && 'text-amber-700')}>{d.control.reimpresiones ?? 0}</span>],
                  ['ESTACIONES', d.control.estaciones.length ? d.control.estaciones.join(', ') : '—'],
                ]}
              />
            )}

            <div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th colSpan={5} className={cab}>
                      Orden de traslado de M.P a sala No. {d.odNumber}
                    </th>
                  </tr>
                  <tr>
                    <th className={cn(cab, 'w-20')}>No.</th>
                    <th className={cn(cab, 'w-32')}>Código</th>
                    <th className={cab}>Producto</th>
                    <th className={cn(cab, 'w-40')}>Piezas</th>
                    <th className={cn(cab, 'w-48')}>Cant.(kg)</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {d.detalle.length === 0 ? (
                    <tr>
                      <td colSpan={5} className={cn(cel, 'py-6 text-gray-500')}>
                        La orden de despacho aún no tiene canales pesadas en Canal Fría.
                      </td>
                    </tr>
                  ) : (
                    d.detalle.map((r, i) => (
                      <tr
                        key={r.codigo}
                        className={cn('hover:bg-primary/5', d.dispatchOrderId && 'cursor-pointer')}
                        title={d.dispatchOrderId ? 'Ver el reporte de traslado de canales' : undefined}
                        onClick={d.dispatchOrderId ? () => setTraslado(true) : undefined}
                      >
                        <td className={cel}>{String(i + 1).padStart(2, '0')}</td>
                        <td className={cel}>{r.codigo}</td>
                        <td className={cn(cel, d.dispatchOrderId && 'font-semibold text-primary underline-offset-2 hover:underline')}>
                          {r.producto}
                        </td>
                        <td className={cel}>{r.piezas}</td>
                        <td className={cn(cel, 'text-right')}>{kg(r.kg)}</td>
                      </tr>
                    ))
                  )}
                  <tr className="text-base font-bold">
                    <td colSpan={3} className={cn(cel, 'text-right uppercase')}>
                      Totales
                    </td>
                    <td className={cel}>{tot.piezas}</td>
                    <td className={cn(cel, 'text-right')}>{kg(tot.kg)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th colSpan={8} className={cab}>
                      Orden de producción (pesaje y etiquetado) No. {d.opNumber}
                    </th>
                  </tr>
                  <tr>
                    <th className={cn(cab, 'w-12')}>No.</th>
                    <th className={cn(cab, 'w-20')}>Código</th>
                    <th className={cab}>Producto</th>
                    <th className={cn(cab, 'w-24')}>Canastillas</th>
                    <th className={cn(cab, 'w-16')}>Unds</th>
                    <th className={cn(cab, 'w-28')}>Cant.(kg)</th>
                    <th className={cn(cab, 'w-24')}>Kg/canal</th>
                    <th className={cn(cab, 'w-20')}>RND(%)</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {d.etiquetado.length === 0 ? (
                    <tr>
                      <td colSpan={8} className={cn(cel, 'py-6 text-gray-500')}>
                        Aún no hay productos etiquetados en Desposte Etiquetado para esta orden.
                      </td>
                    </tr>
                  ) : (
                    an.grupos.map((g) => (
                      <Fragment key={g.tipo}>
                        {g.filas.map((r, i) => {
                          const clave = `${r.codigo}-${r.tiendaCodigo}`;
                          const abierta = abiertas.has(clave);
                          const desplegable = r.detalle.length > 0;
                          return (
                            <Fragment key={clave}>
                              <tr
                                className={cn('hover:bg-primary/5', desplegable && 'cursor-pointer')}
                                onClick={
                                  desplegable
                                    ? () =>
                                        setAbiertas((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(clave)) next.delete(clave);
                                          else next.add(clave);
                                          return next;
                                        })
                                    : undefined
                                }
                              >
                                <td className={cel}>{String(i + 1).padStart(2, '0')}</td>
                                <td className={cel}>{r.codigo}</td>
                                <td className={cn(cel, 'text-left')}>
                                  {r.producto}
                                  {r.sobrantes > 0 && (
                                    <span className="ml-1.5 rounded-sm bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                                      {r.sobrantes} SOBRANTE{r.sobrantes > 1 ? 'S' : ''}
                                    </span>
                                  )}
                                </td>
                                <td className={cn(cel, 'font-semibold')}>
                                  <span className="inline-flex items-center justify-center gap-1">
                                    {desplegable &&
                                      (abierta ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />)}
                                    {r.canastillas}
                                  </span>
                                </td>
                                <td className={cel}>{r.unds}</td>
                                <td className={cn(cel, 'text-right font-semibold')}>{kg(r.kg)}</td>
                                <td className={cn(cel, 'text-right')}>{kg(r.kgCanal)}</td>
                                <td className={cel}>{kg(r.rendimiento)}</td>
                              </tr>
                              {abierta &&
                                r.detalle.map((c, j) => (
                                  <tr key={`${clave}-${c.canastilla ?? 's'}-${c.piezaDesde}-${j}`} className="bg-muted/10 text-xs">
                                    <td className={cel} />
                                    <td className={cel}>{r.codigo}</td>
                                    <td className={cn(cel, 'text-left')}>
                                      <span className="text-muted-foreground">
                                        {c.canastilla != null ? `Canastilla N.º ${c.canastilla} · ` : ''}
                                        {c.unds > 1
                                          ? `Piezas #${formatPieza(c.piezaDesde)}–#${formatPieza(c.piezaHasta)}`
                                          : `Pieza #${formatPieza(c.piezaDesde)}`}
                                        {' · '}
                                        {c.empaque}
                                        {c.sobrantes > 0 && ` · ${c.sobrantes} SOBRANTE${c.sobrantes > 1 ? 'S' : ''}`}
                                      </span>
                                    </td>
                                    <td className={cel}>{c.canastillas}</td>
                                    <td className={cel}>{c.unds}</td>
                                    <td className={cn(cel, 'text-right')}>{kg(c.kg)}</td>
                                    <td className={cel} />
                                    <td className={cel}>{kg(c.rendimiento)}</td>
                                  </tr>
                                ))}
                            </Fragment>
                          );
                        })}
                        {g.subtotal && (
                          <tr className="bg-muted/40 font-semibold">
                            <td colSpan={3} className={cn(cel, 'text-right text-xs uppercase')}>
                              Subtotal {g.tipo.toLowerCase()}
                            </td>
                            <td className={cel}>{g.canastillas}</td>
                            <td className={cel}>{g.unds}</td>
                            <td className={cn(cel, 'text-right')}>{kg(g.kg)}</td>
                            <td className={cn(cel, 'text-right')}>{kg(an.canales ? g.kg / an.canales : 0)}</td>
                            <td className={cel}>{kg(g.rendimiento)}</td>
                          </tr>
                        )}
                      </Fragment>
                    ))
                  )}
                  <tr className="text-base font-bold">
                    <td colSpan={3} className={cn(cel, 'text-right uppercase')}>
                      Totales
                    </td>
                    <td className={cel}>{te.canastillas} canast.</td>
                    <td className={cel}>{te.unds}</td>
                    <td className={cn(cel, 'text-right')}>{kg(te.kg)}</td>
                    <td className={cn(cel, 'text-right')}>{kg(an.canales ? te.kg / an.canales : 0)}</td>
                    <td className={cel}>{kg(te.rendimiento)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {an.tiendas.length > 1 && (
              <div>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th colSpan={4} className={cab}>Resumen por tienda</th>
                    </tr>
                    <tr>
                      <th className={cab}>Tienda</th>
                      <th className={cn(cab, 'w-28')}>Canastillas</th>
                      <th className={cn(cab, 'w-20')}>Unds</th>
                      <th className={cn(cab, 'w-32')}>Cant.(kg)</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {an.tiendas.map((t) => (
                      <tr key={t.tienda} className="hover:bg-primary/5">
                        <td className={cn(cel, 'text-left')}>{t.tienda}</td>
                        <td className={cel}>{t.canastillas}</td>
                        <td className={cel}>{t.unds}</td>
                        <td className={cn(cel, 'text-right')}>{kg(t.kg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </HojaInforme>
        )}
      </div>
      {preparando && (
        <PrepararOrdenDialog
          orden={{
            id: orden.id,
            opNumber: orden.opNumber,
            odNumber: orden.odNumber,
            clienteId: orden.clienteId,
            clienteNit: orden.clienteNit,
            clienteNombre: orden.cliente,
          }}
          onClose={() => setPreparando(false)}
        />
      )}
    </Dialog>
    {traslado && d?.dispatchOrderId && (
      <ReporteTrasladoDialog
        orden={{ id: d.dispatchOrderId, odNumber: d.odNumber }}
        onClose={() => setTraslado(false)}
      />
    )}
    </>
  );
}

function InformeCanalCaliente() {
  const [detalle, setDetalle] = useState<InformeCanalCalienteRow | null>(null);

  return (
    <>
      <ListadoOrdenes<InformeCanalCalienteRow> tipo="canal-caliente" titulo="Órdenes de canal caliente" archivo="ordenes-canal-caliente"
        descripcion="Consulta el pesaje de canales y el detalle por orden."
        estados={ESTADO_LABEL} campos={['orden', 'cliente', null, 'fecha', 'peso']}
        columnas={['OD No.', 'Cliente', 'Tipo', 'Fecha de proceso', 'Peso total']} abrir={setDetalle}
        celdas={(r) => [formatOB(r.reference), clienteConDestino(r), 'CANAL/CALIENTE', r.date,
          r.pesoTotalKg == null ? '—' : pesoInforme(r.pesoTotalKg)]} />
      {detalle && (
        <DetalleCanalCalienteDialog orden={detalle} onClose={() => setDetalle(null)} />
      )}
    </>
  );
}

const kg = (n: number) =>
  n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const clienteConDestino = (o: { cliente: string; destino: string | null }) =>
  o.destino ? `${o.cliente} (${o.destino.toUpperCase()})` : o.cliente;

function DetalleCanalCalienteDialog({
  orden,
  onClose,
}: {
  orden: InformeCanalCalienteRow;
  onClose: () => void;
}) {
  const detalle = useDetalleCanalCaliente(orden.id);
  const { user } = useAuth();
  const [exportando, setExportando] = useState<'pdf' | 'excel' | 'cliente' | null>(null);
  const piezas = detalle.data?.piezas ?? [];
  const r = detalle.data ? resumenInterno(detalle.data) : null;
  const enc = detalle.data ? encabezadoInterno(detalle.data) : null;
  const columnas = columnasInternas(r?.modo ?? 'medias');
  const celda = HOJA_CEL;
  const k1 = (n: number) => n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pc = (n: number | null) => (n == null ? '—' : `${k1(n)} %`);

  async function exportar(tipo: 'pdf' | 'excel' | 'cliente') {
    if (!detalle.data) return;
    setExportando(tipo);
    try {
      if (tipo === 'pdf') await descargarInternoPdf(detalle.data, user?.fullName ?? '');
      else if (tipo === 'excel') await descargarInternoExcel(detalle.data);
      else await descargarDespachoPdf(detalle.data, user?.fullName ?? '');
    } finally {
      setExportando(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Canal caliente · Orden de beneficio ${formatOB(orden.reference)}`}
      description={enc ? `${enc.sacrificio} · Reporte interno` : 'Reporte interno'}
      className="max-w-[min(96vw,90rem)]"
      scrollInterno
      acciones={
        <AccionesInforme
          exportando={exportando}
          disabled={!piezas.length}
          onExportar={exportar}
          actualizar={{ cargando: detalle.isFetching, onClick: () => void detalle.refetch() }}
        >
          <Button
            variant="ghost"
            className="h-9"
            onClick={() => exportar('cliente')}
            disabled={!piezas.length || exportando !== null}
            title="Formato de despacho de canales para el cliente"
          >
            <FileDown className="size-4" />
            {exportando === 'cliente' ? 'Generando…' : 'Formato cliente'}
          </Button>
        </AccionesInforme>
      }
    >
      {!detalle.data || !r || !enc ? (
        <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} />
      ) : (
        <HojaInforme titulo={enc.titulo} operario={user?.fullName ?? ''} className="min-w-[66rem]">
          <table className="w-full table-fixed border-collapse text-center">
            <tbody>
              <tr>
                <td className={HOJA_CAB}>SACRIFICIO</td>
                <td colSpan={3} className={HOJA_CAB}>DATOS DE LA ORDEN</td>
              </tr>
              <tr>
                <td className={HOJA_CEL}>{enc.sacrificio}</td>
                <td colSpan={3} className={HOJA_CEL}>{enc.lote || clienteConDestino(orden)}</td>
              </tr>
            </tbody>
          </table>

          <TotalesHoja
            titulo="RESUMEN"
            datos={[
              ['ANIMALES', r.animales.length],
              [r.piezasLabel.toUpperCase(), r.piezas],
              ['PESO VIVO(kg)', k1(r.vivo)],
              ['CANAL CALIENTE(kg)', k1(r.canal)],
              ['RENDIMIENTO', pc(r.rendimiento)],
              ['PROM. CANAL(kg)', k1(r.promCanal)],
              ['CON ALERTA', <span className={cn(r.conAlerta > 0 && 'text-amber-700')}>{r.conAlerta}</span>],
            ]}
          />

          <table className="w-full border-collapse text-xs whitespace-nowrap">
            <thead>
              <tr>
                {columnas.map((c) => (
                  <th key={c.key} className={cn(HOJA_CAB, 'uppercase')}>{c.titulo}</th>
                ))}
              </tr>
            </thead>
            <tbody className="text-center">
              {r.animales.length === 0 ? (
                <tr>
                  <td colSpan={columnas.length} className={cn(celda, 'py-6 text-gray-500')}>Esta orden no tiene canales pesadas.</td>
                </tr>
              ) : (
                r.animales.map((a) => (
                  <tr key={a.turno} className={cn('hover:bg-primary/5', a.alertas.length && 'bg-amber-50')} title={a.alertas.join(' · ') || undefined}>
                    {columnas.map(({ key }) => {
                      switch (key) {
                        case 'turno':
                          return <td key={key} className={cn(celda, 'font-semibold tabular-nums')}>{a.turno}</td>;
                        case 'tipo':
                          return <td key={key} className={celda}>{a.tipo}</td>;
                        case 'presentacion':
                          return <td key={key} className={celda}>{a.completa ? 'Completa' : 'Media'}</td>;
                        case 'vivo':
                          return <td key={key} className={cn(celda, 'text-right tabular-nums')}>{a.vivoKg != null ? k1(a.vivoKg) : '—'}</td>;
                        case 'codigo':
                        case 'izqCod':
                          return <td key={key} className={cn(celda, 'font-mono')}>{a.izq?.barcode ?? '—'}</td>;
                        case 'izqKg':
                          return <td key={key} className={cn(celda, 'text-right tabular-nums')}>{a.izq && !a.completa ? k1(a.izq.pesoKg) : '—'}</td>;
                        case 'derCod':
                          return <td key={key} className={cn(celda, 'font-mono')}>{a.der?.barcode ?? '—'}</td>;
                        case 'derKg':
                          return <td key={key} className={cn(celda, 'text-right tabular-nums')}>{a.der ? k1(a.der.pesoKg) : '—'}</td>;
                        case 'canal':
                          return <td key={key} className={cn(celda, 'text-right font-semibold tabular-nums')}>{k1(a.canalKg)}</td>;
                        case 'rend':
                          return (
                            <td key={key} className={cn(celda, 'text-right tabular-nums', a.alertas.some((x) => x.startsWith('Rendimiento')) && 'font-bold text-amber-800')}>
                              {a.alertas.length > 0 && '⚠ '}
                              {pc(a.rendimiento)}
                            </td>
                          );
                        case 'dif':
                          return (
                            <td key={key} className={cn(celda, 'text-right tabular-nums', a.alertas.includes('Medias desiguales') && 'font-bold text-amber-800')}>
                              {a.difKg != null ? k1(a.difKg) : '—'}
                            </td>
                          );
                        case 'cava':
                          return <td key={key} className={celda}>{a.cava}</td>;
                        case 'hora':
                          return (
                            <td key={key} className={cn(celda, 'text-gray-600')}>
                              {a.hora} · {a.operario}
                            </td>
                          );
                      }
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {r.animales.length > 0 && (
            <div className="grid grid-cols-3 items-start gap-3">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th colSpan={2} className={HOJA_CAB}>POR TIPO</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {r.porTipo.map((t) => (
                    <tr key={t.tipo}>
                      <td className={HOJA_CEL}>{t.tipo} · {t.n}</td>
                      <td className={cn(HOJA_CEL, 'text-right font-semibold')}>{pc(t.rendimiento)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th colSpan={2} className={HOJA_CAB}>POR CAVA</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {r.porCava.map((c) => (
                    <tr key={c.cava}>
                      <td className={HOJA_CEL}>{c.cava} · {c.medias} {r.piezasLabel.toLowerCase()}</td>
                      <td className={cn(HOJA_CEL, 'text-right font-semibold')}>{k1(c.kg)} kg</td>
                    </tr>
                  ))}
                  {r.modo !== 'completa' && (
                    <tr>
                      <td colSpan={2} className={cn(HOJA_CEL, 'text-xs text-gray-600')}>
                        Media con cola {k1(r.promIzq)} kg · sin cola {k1(r.promDer)} kg (promedio)
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={HOJA_CAB}>EXTREMOS Y ALERTAS</th>
                  </tr>
                </thead>
                <tbody>
                  {r.mejor && (
                    <tr>
                      <td className={HOJA_CEL}>Mejor: turno {r.mejor.turno} ({pc(r.mejor.rendimiento)})</td>
                    </tr>
                  )}
                  {r.peor && (
                    <tr>
                      <td className={HOJA_CEL}>Más bajo: turno {r.peor.turno} ({pc(r.peor.rendimiento)})</td>
                    </tr>
                  )}
                  <tr>
                    <td className={cn(HOJA_CEL, r.conAlerta ? 'font-semibold text-amber-800' : 'text-gray-600')}>
                      {r.conAlerta ? `⚠ ${r.conAlerta} animal(es) con alerta` : 'Sin alertas'}
                    </td>
                  </tr>
                  <tr>
                    <td className={cn(HOJA_CEL, 'text-xs text-gray-600')}>Alerta si el {textoAlerta(r.modo)}.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </HojaInforme>
      )}
    </Dialog>
  );
}

// ===================== Informe de sacrificio =====================

function InformeSacrificio() {
  const [detalle, setDetalle] = useState<InformeSacrificioRow | null>(null);

  return (
    <>
      <ListadoOrdenes<InformeSacrificioRow> tipo="sacrificio" titulo="Órdenes de sacrificio" archivo="ordenes-sacrificio"
        descripcion="Consulta las guías y los animales sacrificados por orden."
        estados={ESTADO_LABEL} campos={['orden', 'cliente', 'guia', 'animales', 'fecha']}
        columnas={['OS No.', 'Cliente', 'Guía', 'Animales', 'Fecha de sacrificio']} abrir={setDetalle}
        celdas={celdasOrdenBeneficio} />
      {detalle && <DetalleSacrificioDialog orden={detalle} onClose={() => setDetalle(null)} />}
    </>
  );
}

function DetalleSacrificioDialog({
  orden,
  onClose,
}: {
  orden: InformeSacrificioRow;
  onClose: () => void;
}) {
  const detalle = useDetalleSacrificio(orden.id);
  const { user } = useAuth();
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);
  const d = detalle.data;
  const filas = d ? filasSacrificio(d) : [];
  const cab = cn(HOJA_CAB, 'text-xs uppercase');
  const cel = HOJA_CEL;

  async function exportar(tipo: 'pdf' | 'excel') {
    if (!d) return;
    setExportando(tipo);
    try {
      if (tipo === 'pdf') await descargarSacrificioPdf(d, user?.fullName ?? '');
      else await descargarSacrificioExcel(d, user?.fullName ?? '');
    } finally {
      setExportando(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Reporte beneficio de animales orden/lote No. ${formatOB(orden.reference)}`}
      description={`${orden.cliente} · ${orden.date}${d?.finca ? ` · ${d.finca}` : ''}`}
      className="max-w-[min(96vw,80rem)]"
      scrollInterno
      acciones={
        <AccionesInforme
          exportando={exportando}
          disabled={!filas.length}
          onExportar={exportar}
          actualizar={{ cargando: detalle.isFetching, onClick: () => void detalle.refetch() }}
        />
      }
    >
        {!d ? (
          <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} />
        ) : (
          <HojaInforme titulo={tituloSacrificio(d)} operario={user?.fullName ?? ''} className="min-w-[62rem]">
            <div>
              <table className="w-full border-collapse text-center text-sm">
                <tbody>
                  <tr>
                    <th className={cn(cab, 'w-1/5 text-center')}>Fecha de proceso</th>
                    <th className={cn(cab, 'text-center')} colSpan={2}>
                      Cliente
                    </th>
                  </tr>
                  <tr>
                    <td className={cel}>{d.date}</td>
                    <td className={cel} colSpan={2}>
                      {clienteTexto(d)}
                    </td>
                  </tr>
                  <tr>
                    <th className={cn(cab, 'text-center')} colSpan={3}>
                      Guías de movilización de animales en pie
                    </th>
                  </tr>
                  <tr>
                    <th className={cn(cab, 'text-center')}>Guía de movilización</th>
                    <th className={cn(cab, 'text-center')}>Proveedor</th>
                    <th className={cn(cab, 'text-center')}>Procedencia</th>
                  </tr>
                  {guiasEncabezado(d).map((g) => (
                    <tr key={g.guia}>
                      <td className={cn(cel, 'tabular-nums')}>{g.guia}</td>
                      <td className={cel}>{g.proveedor ?? '—'}</td>
                      <td className={cel}>{g.procedencia ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={cn(cab, 'text-center')} rowSpan={2}>No.</th>
                    {GRUPOS_SACRIFICIO.slice(0, 3).map((g) => (
                      <th key={g.titulo} className={cn(cab, 'text-center')} colSpan={g.columnas.length}>
                        {g.titulo}
                      </th>
                    ))}
                    <th className={cn(cab, 'text-center')} rowSpan={2}>RND(%)</th>
                    <th className={cn(cab, 'text-center')} colSpan={GRUPOS_SACRIFICIO[3].columnas.length}>
                      {GRUPOS_SACRIFICIO[3].titulo}
                    </th>
                  </tr>
                  <tr>
                    {GRUPOS_SACRIFICIO.flatMap((g) => g.columnas).map((c) => (
                      <th key={c} className={cn(cab, 'text-center')}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-center tabular-nums">
                  {filas.map((f) => (
                    <tr key={f.turno} className="hover:bg-primary/5">
                      <td className={cel}>{f.no}</td>
                      <td className={cel}>{f.ref}</td>
                      <td className={cel}>{f.tipo}</td>
                      <td className={cel}>{f.codigo}</td>
                      <td className={cn(cel, 'font-semibold')}>{f.turno}</td>
                      <td className={cn(cel, 'font-semibold')}>{f.gancho}</td>
                      <td className={cn(cel, 'text-right')}>{num(f.pep)}</td>
                      <td className={cn(cel, 'text-right font-semibold')}>{num(f.pec)}</td>
                      <td className={cn(cel, 'text-right')}>{num(f.pecf)}</td>
                      <td className={cn(cel, 'text-right')}>{num(f.piel)}</td>
                      <td className={cn(cel, 'text-right font-semibold')}>{num(f.rnd)}</td>
                      <td className={cel}>{f.observacion}</td>
                      <td className={cel}>{f.ubicacion}</td>
                      <td className={cel}>{f.destino}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(() => {
              const c = conteoAnimales(d);
              return (
                <div>
                  <table className="w-full border-collapse text-center text-sm">
                    <thead>
                      <tr>
                        <th className={cn(cab, 'text-center')} colSpan={8}>Animales</th>
                      </tr>
                      <tr>
                        <th className={cn(cab, 'text-center')} colSpan={2}>Sexo</th>
                        <th className={cn(cab, 'text-center')} colSpan={6}>Tipo</th>
                      </tr>
                      <tr>
                        {['Hembras', 'Machos', ...TIPOS_ANIMAL.map(([, t]) => t)].map((h) => (
                          <th key={h} className={cn(cab, 'text-center')}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="text-base font-bold tabular-nums">
                        <td className={cel}>{c.hembras}</td>
                        <td className={cel}>{c.machos}</td>
                        {TIPOS_ANIMAL.map(([t]) => (
                          <td key={t} className={cel}>
                            {c.tipos[t]}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}

            <TotalesHoja
              datos={[
                ['ANIMALES', d.totales.animales],
                ['PEP(kg)', num(d.totales.pepKg)],
                ['PIEL(kg)', num(d.totales.pielKg)],
                ['SEBO(kg)', num(d.totales.seboKg)],
                ['PEC(kg)', num(d.totales.pecKg)],
                ['PROM(kg)', num(d.totales.promedioKg)],
                ['RND(%)', num(d.totales.rendimiento)],
              ]}
            />
            <p className="text-xs font-semibold text-gray-600">{LEYENDA_SACRIFICIO}</p>
          </HojaInforme>
        )}
    </Dialog>
  );
}

// ===================== Informe de proceso general =====================

function InformeProceso() {
  const [detalle, setDetalle] = useState<InformeProcesoRow | null>(null);

  return (
    <>
      <ListadoOrdenes<InformeProcesoRow> tipo="proceso-general" titulo="Órdenes de proceso general" archivo="ordenes-proceso-general"
        descripcion="Consulta la trazabilidad de la orden, desde el ingreso hasta los subproductos."
        estados={ESTADO_LABEL} campos={['orden', 'cliente', 'guia', 'animales', 'fecha']}
        columnas={['OS No.', 'Cliente', 'Guía', 'Sacrificados', 'Fecha']} abrir={setDetalle}
        celdas={celdasOrdenBeneficio} />
      {detalle && <DetalleProcesoDialog orden={detalle} onClose={() => setDetalle(null)} />}
    </>
  );
}

function celdasOrdenBeneficio(r: InformeSacrificioRow) {
  return [formatOB(r.reference), r.cliente, r.guias.join(', ') || '—', `${r.sacrificados} / ${r.animalCount}`, r.date];
}


function DetalleProcesoDialog({
  orden,
  onClose,
}: {
  orden: InformeProcesoRow;
  onClose: () => void;
}) {
  const detalle = useDetalleProceso(orden.id);
  const { user } = useAuth();
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);
  const d = detalle.data;
  const cab = cn(HOJA_CAB, 'text-[11px] uppercase');
  const cel = HOJA_CEL;

  async function exportar(tipo: 'pdf' | 'excel') {
    if (!d) return;
    setExportando(tipo);
    try {
      if (tipo === 'pdf') await descargarProcesoPdf(d, user?.fullName ?? '');
      else await descargarProcesoExcel(d, user?.fullName ?? '');
    } finally {
      setExportando(null);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Informe de proceso general OS No.: ${formatOB(orden.reference)}`}
      description={`${orden.cliente} · ${orden.date} · Guía ${orden.guias.join(', ') || '—'}`}
      className="max-w-[min(96vw,1500px)]"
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
        {!d ? (
          <EstadoHoja cargando={detalle.isLoading} error={detalle.isError} />
        ) : (
          <HojaInforme
            titulo={`INFORME DE PROCESO GENERAL OS No. ${formatOB(d.orden.reference)}`}
            operario={user?.fullName ?? ''}
            className="min-w-[72rem]"
          >
            <TotalesHoja datos={totalesResumen(d)} />

            {/* Orden, guía y peso en pie */}
            <div className="grid gap-3 lg:grid-cols-3">
              {bloquesResumen(d).map((b) => (
                <table key={b.titulo} className="w-full self-start border-collapse text-sm">
                  <thead>
                    <tr>
                      <th colSpan={2} className={cn(cab, 'text-center')}>
                        {b.titulo}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.datos.map(([k, v]) => (
                      <tr key={k}>
                        <td className={cn(cel, 'w-32 bg-gray-100 font-semibold sm:w-44')}>{k}</td>
                        <td className={cn(cel, 'tabular-nums')}>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>

            {/* Personal */}
            <div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {personal(d).map(([k]) => (
                      <th key={k} className={cn(cab, 'text-center')}>
                        Personal {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="text-center">
                    {personal(d).map(([k, v]) => (
                      <td key={k} className={cel}>
                        {v}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Proceso por animal */}
            <div>
              <div className={cn(cab, 'border-b-0 text-xs')}>PROCESO POR ANIMAL</div>
              <div>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      {COLUMNAS_ANIMALES.map((c) => (
                        <th key={c.key} className={cn(cab, 'whitespace-nowrap text-center')}>
                          {c.titulo}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {d.animales.length === 0 ? (
                      <tr>
                        <td colSpan={COLUMNAS_ANIMALES.length} className={cn(cel, 'py-6 text-center text-gray-500')}>
                          Aún no hay animales sacrificados en esta orden.
                        </td>
                      </tr>
                    ) : (
                      filasAnimales(d).map((f) => (
                        <tr key={f.turno} className="hover:bg-primary/5">
                          {COLUMNAS_ANIMALES.map((c) => (
                            <td
                              key={c.key}
                              className={cn(
                                cel,
                                c.tipo ? 'text-right' : 'whitespace-nowrap',
                                c.key === 'observacion' && 'whitespace-normal',
                                c.resaltar && 'font-semibold',
                              )}
                            >
                              {textoCelda(f, c)}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Subproductos */}
            <div>
              <div className={cn(cab, 'border-b-0 text-xs')}>SUBPRODUCTOS</div>
              {d.subproductos.length === 0 ? (
                <p className="border border-gray-800 px-3 py-4 text-center text-sm text-gray-500">
                  No hay subproductos registrados en esta orden.
                </p>
              ) : (
                <div>
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        {COLUMNAS_SUBPRODUCTOS.map((c) => (
                          <th key={c} className={cn(cab, 'text-center')}>
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {filasSubproductos(d).map((s) => (
                        <tr key={s.codigo + s.producto} className="hover:bg-primary/5">
                          <td className={cn(cel, 'text-center')}>{s.codigo}</td>
                          <td className={cel}>{s.producto}</td>
                          <td className={cn(cel, 'text-center')}>{s.unidad}</td>
                          <td className={cn(cel, 'text-center')}>{s.animales}</td>
                          <td className={cn(cel, 'text-center')}>{s.unidades ?? '—'}</td>
                          <td className={cn(cel, 'text-right')}>{numProceso(s.kg, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <p className="text-xs font-semibold text-gray-600">{LEYENDA_PROCESO}</p>
          </HojaInforme>
        )}
    </Dialog>
  );
}
