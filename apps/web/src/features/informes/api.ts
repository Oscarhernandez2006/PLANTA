import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { OrdenBeneficioStatus } from '../registrar/orden-beneficio-api';
import type { CanalAnimalTipo, CanalPiezaTipo, CanalTipo } from '../canal-caliente/api';

export type TipoListado = 'canal-caliente' | 'produccion' | 'sacrificio' | 'proceso-general';
export type CampoListado = 'orden' | 'cliente' | 'fecha' | 'estado' | 'peso' | 'guia' | 'animales';
type ParamsListado = {
  desde: string;
  hasta: string;
  buscar?: string;
  cliente?: string;
  estado?: string;
  ordenar?: CampoListado;
  direccion?: 'asc' | 'desc';
  pagina?: number;
};
export interface ResumenListado {
  procesadas: number;
  pendientes: number;
  clientes: number;
  ordenes: number;
  peso: number;
  sacrificados: number;
}
interface ResultadoListado<T> {
  filas: T[];
  total: number;
  clientes: string[];
  estados: string[];
  resumen: ResumenListado;
  pesoFiltrado: number;
}

export function useListadoInforme<T>(tipo: TipoListado, params: ParamsListado) {
  return useQuery({
    queryKey: ['informes', tipo, 'listado-paginado', params],
    queryFn: async ({ signal }) =>
      (await api.get<ResultadoListado<T>>(`/informes/listado/${tipo}`, { params, signal })).data,
  });
}

export async function exportarFilasInforme<T>(tipo: TipoListado, params: ParamsListado) {
  return (await api.get<ResultadoListado<T>>(`/informes/listado/${tipo}/exportar`, { params })).data;
}

export interface InformeCanalCalienteRow {
  id: string;
  reference: number;
  cliente: string;
  destino: string | null;
  date: string;
  status: OrdenBeneficioStatus;
  pesoTotalKg?: number;
}

export function useInformeCanalCaliente(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'canal-caliente', 'listado', hasta, desde],
    queryFn: async () =>
      (
        await api.get<InformeCanalCalienteRow[]>('/informes/canal-caliente', {
          params: { hasta, desde },
        })
      ).data,
  });
}

export interface DetallePieza {
  piezaId: string;
  sequence: number;
  turno: number | null;
  pieza: CanalPiezaTipo;
  canalTipo: CanalTipo | null;
  canalAnimalTipo: CanalAnimalTipo | null;
  observaciones: string | null;
  codigo: string;
  producto: string;
  pesoKg: number;
  /** Peso vivo vigente del animal (repesado si lo hubo). */
  vivoKg: number | null;
  /** El peso vivo es el promedio de la guía (no se pesó uno a uno). */
  vivoPromediado?: boolean;
  cava: string | null;
  weighedAt: string;
  operario: string | null;
}

export interface DetalleCanalCaliente {
  id: string;
  reference: number;
  cliente: string;
  clienteNit: string | null;
  clienteDireccion: string | null;
  clienteCiudad: string | null;
  destino: string | null;
  date: string;
  guias: string[];
  lotes: string[];
  procedencias: string[];
  proveedores: string[];
  sacrificioDesde: string | null;
  sacrificioHasta: string | null;
  piezas: DetallePieza[];
}

export function useDetalleCanalCaliente(ordenId: string) {
  return useQuery({
    queryKey: ['informes', 'canal-caliente', 'detalle', ordenId],
    queryFn: async () =>
      (await api.get<DetalleCanalCaliente>(`/informes/canal-caliente/${ordenId}`)).data,
  });
}

// ---- Informe de producción ----

export type EstadoOP = 'activo' | 'inactivo' | 'facturado';

export interface InformeProduccionRow {
  id: string;
  opNumber: number;
  odNumber: number;
  clienteId: string;
  cliente: string;
  clienteNit: string | null;
  processDate: string;
  status: EstadoOP;
}

export interface DetalleProduccion extends InformeProduccionRow {
  /** Orden de despacho (traslado de canales a desposte) de la OP. */
  dispatchOrderId?: string;
  productoTerminado: string | null;
  fechaSacrificio: string | null;
  fechaIngreso: string | null;
  cerradaAt?: string | null;
  cerradaPor?: string | null;
  /** Animales (canales) de la materia prima. */
  canales?: number;
  obReferencias?: number[];
  guias?: string[];
  control?: { noImpresas: number; sobrantes: number; borradas: number; reimpresiones?: number; estaciones: string[] };
  detalle: { codigo: string; producto: string; piezas: number; kg: number }[];
  /** Productos etiquetados en Rotulado Desposte, consolidados por producto y tienda. */
  etiquetado: {
    codigo: string;
    producto: string;
    tipo?: string;
    tiendaCodigo: string;
    tienda: string;
    canastillas: number;
    unds: number;
    sobrantes: number;
    kg: number;
    rendimiento: number;
    /** Detalle por canastilla (o pieza suelta sin canastilla), para desplegar la fila consolidada. */
    detalle: {
      /** N.º de la canastilla (referencia); null si la pieza no tiene canastilla. */
      canastilla: number | null;
      /** Cantidad de canastillas de la fila (1, o 0 si no tiene). */
      canastillas: number;
      unds: number;
      piezaDesde: number;
      piezaHasta: number;
      empaque: string;
      sobrantes: number;
      kg: number;
      rendimiento: number;
    }[];
  }[];
}

export function useInformeProduccion(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'produccion', 'listado', hasta, desde],
    queryFn: async () =>
      (
        await api.get<InformeProduccionRow[]>('/informes/produccion', { params: { hasta, desde } })
      ).data,
  });
}

export function useDetalleProduccion(opId: string) {
  return useQuery({
    queryKey: ['informes', 'produccion', 'detalle', opId],
    queryFn: async () =>
      (await api.get<DetalleProduccion>(`/informes/produccion/${opId}`)).data,
  });
}

// ---- Informe de sacrificio ----

export interface InformeSacrificioRow {
  id: string;
  reference: number;
  cliente: string;
  date: string;
  status: OrdenBeneficioStatus;
  guias: string[];
  animalCount: number;
  sacrificados: number;
}

export interface SacrificioAnimal {
  sequence: number;
  turno: number;
  guia: string | null;
  /** Referencia del ganado/finca digitada en Peso en Camión. */
  referencia: string | null;
  tipo: string | null;
  canalAnimalTipo: CanalAnimalTipo | null;
  canalTipo: CanalTipo | null;
  piezas: { pieza: CanalPiezaTipo; turno: number | null }[];
  stunnedAt: string;
  /** Peso en pie (kg). */
  pepKg: number | null;
  /** Peso en caliente (kg). */
  pecKg: number | null;
  /** Peso en frío (kg) = peso de despacho de la canal. */
  pecfKg: number | null;
  pielKg: number | null;
  /** PEC ÷ PEP × 100. */
  rendimiento: number | null;
  /** Gancho = lote de la orden + turno diario (p. ej. 3-29). */
  gancho: string;
  /** Merma de frío = PEC − peso en frío (kg). */
  mermaFrioKg: number | null;
  observacion: string | null;
  /** Cava de Canal Caliente. */
  ubicacion: string | null;
  destino: string | null;
}

export interface DetalleSacrificio {
  id: string;
  reference: number;
  date: string;
  status: OrdenBeneficioStatus;
  cliente: string;
  clienteNit: string | null;
  guias: string[];
  /** Guías de movilización con su proveedor y procedencia (código - nombre). */
  guiasDetalle: { guia: string; referencia: string | null; proveedor: string | null; procedencia: string | null }[];
  finca: string | null;
  animalCount: number;
  animales: SacrificioAnimal[];
  totales: {
    animales: number;
    pepKg: number;
    pecKg: number;
    pecfKg: number;
    pielKg: number;
    seboKg: number;
    promedioKg: number | null;
    rendimiento: number | null;
  };
}

export function useInformeSacrificio(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'sacrificio', 'listado', hasta, desde],
    queryFn: async () =>
      (
        await api.get<InformeSacrificioRow[]>('/informes/sacrificio', { params: { hasta, desde } })
      ).data,
  });
}

export function useDetalleSacrificio(ordenId: string) {
  return useQuery({
    queryKey: ['informes', 'sacrificio', 'detalle', ordenId],
    queryFn: async () =>
      (await api.get<DetalleSacrificio>(`/informes/sacrificio/${ordenId}`)).data,
  });
}

// ---- Informe de proceso general ----

export type InformeProcesoRow = InformeSacrificioRow;

export interface ProcesoPieza {
  pieza: CanalPiezaTipo;
  pesoKg: number;
  turno: number | null;
  weighedAt: string;
  operario: string | null;
  bodega: string | null;
  cava: string | null;
  destino: string | null;
  observaciones: string | null;
  traslados: number;
  /** OD000001 / DC000001 (caliente) o null si no se ha despachado. */
  despacho: string | null;
}

export interface ProcesoAnimal {
  sequence: number;
  turno: number;
  pie: {
    reference: number;
    bpReference: number;
    corral: string | null;
    sexo: string | null;
    tipoPesaje: 'individual' | 'promediado';
    pesoInicialKg: number;
    pesoActualKg: number;
    mermaKg: number;
    repesajes: number;
    pesadoAt: string;
    operario: string | null;
    observaciones: string | null;
  } | null;
  sacrificio: { at: string; operario: string | null };
  piel: { kg: number | null; at: string | null; operario: string | null };
  canal: {
    tipoAnimal: CanalAnimalTipo | null;
    canalTipo: CanalTipo | null;
    conCola: boolean | null;
    expendio: string | null;
    piezas: ProcesoPieza[];
    pecKg: number | null;
  };
  subproductos: { registrados: number; kg: number };
  rendimiento: number | null;
}

export interface DetalleProceso {
  orden: {
    id: string;
    reference: number;
    date: string;
    status: OrdenBeneficioStatus;
    cliente: string;
    clienteNit: string | null;
    guias: string[];
    animalCount: number;
    observaciones: string | null;
    cabezasPatas: boolean;
    subproductoDestino: string;
    subproductoRetiroAt: string | null;
    subproductoRetiroPor: string | null;
    subproductoRetiroObservaciones: string | null;
    creadaPor: string | null;
    createdAt: string;
  };
  guia: {
    guia: string | null;
    bcReference: number;
    bcReferencias: number[];
    referenciaLote: string | null;
    date: string;
    procedencia: string | null;
    proveedor: string | null;
    cliente: string | null;
    placa: string | null;
    conductor: string | null;
    cantidad: number | null;
    entradaKg: number | null;
    salidaKg: number | null;
    netoKg: number | null;
    promedioKg: number | null;
    estadoCamion: 'abierta' | 'cerrada';
    estadoPie: 'abierta' | 'cerrada';
    observaciones: string | null;
    registradaPor: string | null;
    createdAt: string;
  } | null;
  pie: {
    bpReference: number;
    bpReferencias: number[];
    animales: number;
    tiposPesaje: string[];
    pesoInicialKg: number;
    pesoActualKg: number;
    mermaRepesajeKg: number;
    repesajes: number;
    diferenciaVsNetoKg: number | null;
    corrales: string[];
  } | null;
  animales: ProcesoAnimal[];
  subproductos: {
    tipo: string;
    codigo: string;
    producto: string;
    unidad: string;
    categoria: string;
    unidades: number;
    kg: number;
    animales: number;
  }[];
  totales: {
    animales: number;
    sacrificados: number;
    conCanal: number;
    conPiel: number;
    pepKg: number;
    pecKg: number;
    pielKg: number;
    rendimiento: number | null;
    piezasCanal: number;
    piezasDespachadas: number;
    subproductosKg: number;
  };
}

export function useInformeProceso(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'proceso-general', 'listado', hasta, desde],
    queryFn: async () =>
      (
        await api.get<InformeProcesoRow[]>('/informes/proceso-general', { params: { hasta, desde } })
      ).data,
  });
}

export function useDetalleProceso(ordenId: string) {
  return useQuery({
    queryKey: ['informes', 'proceso-general', 'detalle', ordenId],
    queryFn: async () =>
      (await api.get<DetalleProceso>(`/informes/proceso-general/${ordenId}`)).data,
  });
}

export type EstadoOD = 'activo' | 'inactivo' | 'facturado';

export interface TrasladoProcesoRow {
  id: string;
  odNumber: number;
  fecha: string;
  status: EstadoOD;
  cliente: string;
  clienteNit: string | null;
  creadoPor: string;
  ordenesProduccion: number[];
  piezas: number;
  pesadasFrio: number;
  calienteKg: number;
  frioKg: number;
  mermaKg: number | null;
  mermaPct: number | null;
}

export interface PiezaTrasladoProceso {
  id: string;
  lote: string;
  fechaSacrificio: string;
  codigo: string | null;
  turno: number;
  genero: string | null;
  barcode: string;
  tipo: string;
  calienteKg: number;
  frioKg: number | null;
  mermaKg: number | null;
  mermaPct: number | null;
  observaciones: string | null;
  recibida: boolean;
}

export interface DetalleTrasladoProceso {
  id: string;
  odNumber: number;
  fecha: string;
  status: EstadoOD;
  cliente: string;
  clienteNit: string | null;
  creadoPor: string;
  piezas: PiezaTrasladoProceso[];
}

/** La clave incluye 'listado-paginado' para que el botón Actualizar de Informes la refresque. */
export function useTrasladosProceso(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'traslados-proceso', 'listado-paginado', hasta, desde],
    queryFn: async () =>
      (await api.get<TrasladoProcesoRow[]>('/informes/traslados-proceso', { params: { hasta, desde } })).data,
  });
}

export const obtenerDetalleTrasladoProceso = async (id: string) =>
  (await api.get<DetalleTrasladoProceso>(`/informes/traslados-proceso/${id}`)).data;

export function useDetalleTrasladoProceso(id: string) {
  return useQuery({
    queryKey: ['informes', 'traslados-proceso', 'detalle', id],
    queryFn: () => obtenerDetalleTrasladoProceso(id),
  });
}

export interface AcondicionamientoRow {
  id: string;
  ocNumber: number;
  otNumber: number;
  fecha: string;
  status: EstadoOD;
  proceso: string;
  cliente: string;
  clienteNit: string | null;
  creadoPor: string;
  salidaPiezas: number;
  salidaKg: number;
  entradaUnds: number;
  entradaKg: number;
  mermaKg: number;
  mermaPct: number | null;
}

export interface DetalleAcondicionamiento {
  id: string;
  ocNumber: number;
  otNumber: number;
  fecha: string;
  fechaTraslado: string;
  fechaSacrificio: string | null;
  status: EstadoOD;
  proceso: string;
  cliente: string;
  clienteNit: string | null;
  ref: string;
  creadoPor: string;
  operarios: string[];
  salida: { codigo: string; producto: string; piezas: number; kg: number }[];
  entrada: { codigo: string; producto: string; canastillas: number; unds: number; kg: number; rendimiento: number }[];
  totales: {
    salidaPiezas: number;
    salidaKg: number;
    entradaCanastillas: number;
    entradaUnds: number;
    entradaKg: number;
    mermaKg: number;
    mermaPct: number | null;
  };
}

/** La clave incluye 'listado-paginado' para que el botón Actualizar de Informes la refresque. */
export function useAcondicionamientos(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'acondicionamiento', 'listado-paginado', hasta, desde],
    queryFn: async () =>
      (await api.get<AcondicionamientoRow[]>('/informes/acondicionamiento', { params: { hasta, desde } })).data,
  });
}

export function useDetalleAcondicionamiento(id: string) {
  return useQuery({
    queryKey: ['informes', 'acondicionamiento', 'detalle', id],
    queryFn: async () => (await api.get<DetalleAcondicionamiento>(`/informes/acondicionamiento/${id}`)).data,
  });
}

export interface BodegaOrigenOt {
  bodega: string;
  cliente: string;
}

export interface TrasladoOtRow {
  id: string;
  otNumber: number;
  fecha: string;
  status: EstadoOD;
  cliente: string;
  clienteNit: string | null;
  creadoPor: string;
  ocNumbers: number[];
  bodegas: BodegaOrigenOt[];
  piezas: number;
  kg: number;
}

export interface DetalleTrasladoOt {
  id: string;
  otNumber: number;
  fecha: string;
  cerradaAt: string | null;
  status: EstadoOD;
  cliente: string;
  clienteNit: string | null;
  creadoPor: string;
  ocNumbers: number[];
  bodegas: BodegaOrigenOt[];
  operarios: string[];
  productos: { codigo: string; producto: string; piezas: number; kg: number }[];
  totales: { piezas: number; kg: number };
}

/** La clave incluye 'listado-paginado' para que el botón Actualizar de Informes la refresque. */
export function useTrasladosOt(hasta: string, desde?: string) {
  return useQuery({
    queryKey: ['informes', 'traslados-ot', 'listado-paginado', hasta, desde],
    queryFn: async () => (await api.get<TrasladoOtRow[]>('/informes/traslados-ot', { params: { hasta, desde } })).data,
  });
}

export function useDetalleTrasladoOt(id: string) {
  return useQuery({
    queryKey: ['informes', 'traslados-ot', 'detalle', id],
    queryFn: async () => (await api.get<DetalleTrasladoOt>(`/informes/traslados-ot/${id}`)).data,
  });
}
