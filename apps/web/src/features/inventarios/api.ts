import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { CanalTipo } from '../canal-caliente/api';

export type Semaforo = 'verde' | 'amarillo' | 'rojo' | 'desconocido';
// Debe coincidir EXACTO con los valores que guarda Canal Caliente/Traslado
// en CanalPieza.cava (apps/web/src/features/canal-caliente/api.ts),
// o esta pestaña nunca mostraría las canales ubicadas ahí.
export const CAVAS = [
  'CAVA 1',
  'CAVA 2',
  'CAVA 3',
  'CAVA 4',
  'CAVA 5',
  'SALA DE OREO',
  'CAVA DESPACHO',
];
export const CAVAS_SUBPRODUCTO = ['1', '2', '3'];

export interface CavaAnimalRow {
  piezaId: string;
  eventoId: string;
  reference: number;
  cliente: string;
  date: string;
  canalAnimalTipo: string | null;
  canalTipo: CanalTipo | null;
  sequence: number;
  turno: number | null;
  pieza: 'canal' | 'cizq' | 'cder';
  bodega: string | null;
  destino: string | null;
  observaciones: string | null;
  pesoKg: number;
  /** Orden de despacho activa (y de producción) en la que ya está la pieza; null = libre en cava. */
  enOrden: { odNumber: number; opNumbers: number[] } | null;
  /** Orden de despacho de canales (DC) activa en la que está; sale del inventario al cerrarla. */
  enDespacho: { dcNumber: number; tipo: 'caliente' | 'frio' } | null;
  /** Canal recibida de terceros (Recibo de Canales); null = canal de beneficio propio. */
  recibo: CanalRecibida | null;
}

export interface CanalRecibida {
  receiptNumber: number;
  codigo: number;
  guia: string | null;
  lote: string | null;
  identificacion: string | null;
  /** Barcode del despacho externo con que llegó; es el que se pistolea. */
  barcodeExterno: string | null;
  producto: string | null;
}

export type CavaSubproductoCategoria =
  | 'retoma'
  | 'viscera_blanca'
  | 'viscera_roja'
  | 'cabeza_patas';

export interface CavaSubproductoRow {
  itemId: string;
  tipo: string;
  codigo: string;
  label: string;
  unidad: 'unidad' | 'kg';
  categoria: CavaSubproductoCategoria;
  cantidad: number | null;
  pesoKg: number | null;
  reference: number;
  cliente: string;
  date: string;
  registradoAt: string | null;
}

export function useCava(cava: string) {
  return useQuery({
    queryKey: ['inventarios', 'cava', cava],
    queryFn: async () =>
      (await api.get<CavaAnimalRow[]>(`/inventarios/cavas/${cava}`)).data,
    refetchInterval: 5000,
  });
}

export interface ResumenInventario {
  generadoAt: string;
  umbrales: { diasCanal: number; diasVence: number };
  canales: { unds: number; kg: number; disponibles: number; enOrden: number; enDespacho: number; sinCava: number };
  productos: { unds: number; kg: number; refrigeradoKg: number; congeladoKg: number; vencidos: number };
  subproductos: { unds: number; kg: number };
  ordenesAbiertas: { od: number; dc: number };
  cavas: {
    cava: string;
    tipo: 'canal' | 'subproducto';
    unds: number;
    kg: number;
    disponibles: number;
    enOrden: number;
    enDespacho: number;
    clientes: number;
    masAntiguaDias: number | null;
  }[];
  clientes: {
    cliente: string;
    canales: number;
    canalesKg: number;
    productos: number;
    productosKg: number;
    subproductos: number;
    subproductosKg: number;
    semaforo: Semaforo | null;
  }[];
  alertas: {
    canalesAntiguas: {
      piezaId: string;
      origen: 'beneficio' | 'recibo';
      cava: string;
      cliente: string;
      reference: number;
      sequence: number;
      pieza: 'canal' | 'cizq' | 'cder';
      canalAnimalTipo: string | null;
      pesoKg: number;
      dias: number;
    }[];
    productosPorVencer: {
      codigo: string;
      producto: string;
      cliente: string;
      bodegaId?: string | null;
      bodega: string;
      vence: string;
      dias: number;
      unds: number;
      kg: number;
    }[];
  };
}

export type DestinoProducto = Pick<
  ResumenInventario['alertas']['productosPorVencer'][number],
  'cliente' | 'bodegaId' | 'bodega' | 'codigo' | 'vence'
>;

export function useResumenInventario() {
  return useQuery({
    queryKey: ['inventarios', 'resumen'],
    queryFn: async () => (await api.get<ResumenInventario>('/inventarios/resumen')).data,
    refetchInterval: 30_000,
  });
}

export interface BodegaResumen {
  id: string;
  code: number;
  nombre: string;
  clienteId: string;
  clienteNit: string | null;
  cliente: string;
  canales: number;
  canalesKg: number;
  /** Canales de órdenes DC (frío/caliente) ya cerradas: siguen visibles como despachadas. */
  canalesDespachadas: number;
  /** Canales de OD a proceso cerradas en Canal Fría: siguen visibles como procesadas. */
  canalesProcesadas: number;
  productos: number;
  productosKg: number;
  /** Productos de órdenes DC ya cerradas: se ven en el histórico. */
  productosDespachados: number;
  enOrden: number;
  subproductos: number;
}

export interface BodegaDetalle {
  id: string;
  code: number;
  nombre: string;
  clienteNit: string | null;
  cliente: string;
  canales: {
    id: string;
    bodega: string;
    reference: number;
    date: string;
    sequence: number;
    turno: number | null;
    canalTipo: CanalTipo | null;
    canalAnimalTipo: string | null;
    pieza: 'canal' | 'cizq' | 'cder';
    cava: string | null;
    destino: string | null;
    observaciones: string | null;
    pesoKg: number;
    semaforo: Semaforo;
    /** Momento en que la canal entró a cava (pesaje o cierre del recibo). */
    ingresoAt: string;
    pesoFrioKg: number | null;
    /** OD a proceso: activa = sigue en cava; `cerrada` = ya salió a desposte (procesada). */
    enOrden: {
      odNumber: number;
      opNumbers: number[];
      cerrada: boolean;
      cerradaAt: string | null;
    } | null;
    /** Orden DC: activa = sigue en cava; `cerrada` = ya salió de planta (despachada). */
    enDespacho: {
      dcNumber: number;
      tipo: 'caliente' | 'frio';
      cerrada: boolean;
      cerradaAt: string | null;
    } | null;
    recibo: CanalRecibida | null;
  }[];
  productos: {
    id: string;
    bodega: string;
    codigo: string | null;
    pieza: number;
    unidades: number;
    productoCodigo: string;
    productoNombre: string;
    tiendaCodigo: string;
    tienda: string;
    canastilla: number | null;
    netoKg: number;
    conservacion: string;
    sobrante: boolean;
    fechaEmpaque: string;
    fechaVencimiento: string | null;
    semaforo: Semaforo;
    opNumber: number | null;
    desposteCerradoAt: string | null;
    /** Producto etiquetado en Rotulado Acondicionamiento (lote OC) y la OT de donde salió. */
    ocNumber: number | null;
    origenOt: number | null;
    trasladoOt: number | null;
    /** OC cerrada en la que esta pieza se transformó en otro producto. */
    transformadoOc: number | null;
    /** Orden DC (posta) en la que va; activa = sigue en planta. */
    despachoDc: number | null;
    /** DC cerrada: el producto ya salió de planta (solo se muestra con "Ver histórico"). */
    despachoCerrado: boolean;
    despachoCerradoAt: string | null;
    /** Producto recibido en posta (orden RP); null = rotulado en planta. */
    rpNumber: number | null;
    lote: string | null;
    etiquetadoPor: string;
  }[];
  /** Subproductos en cava de las órdenes de beneficio cuyas canales quedaron en esta bodega. */
  subproductos: {
    id: string;
    tipo: string;
    codigo: string;
    label: string;
    unidad: 'unidad' | 'kg';
    categoria: CavaSubproductoCategoria;
    cantidad: number | null;
    pesoKg: number | null;
    cava: string | null;
    reference: number;
    date: string;
    registradoAt: string | null;
  }[];
}

export function useBodegasInventario() {
  return useQuery({
    queryKey: ['inventarios', 'bodegas'],
    queryFn: async () => (await api.get<BodegaResumen[]>('/inventarios/bodegas')).data,
    refetchInterval: 10000,
  });
}

export function useBodegaInventario(id: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'bodegas', id],
    queryFn: async () => (await api.get<BodegaDetalle>(`/inventarios/bodegas/${id}`)).data,
    enabled: !!id,
    refetchInterval: 10000,
  });
}

/** Detalle de varias bodegas (todas las de un cliente) con la misma caché que `useBodegaInventario`. */
export function useBodegasDetalle(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ['inventarios', 'bodegas', id],
      queryFn: async () => (await api.get<BodegaDetalle>(`/inventarios/bodegas/${id}`)).data,
      refetchInterval: 10000,
    })),
  });
}

export function useCavaSubproducto(cava: string) {
  return useQuery({
    queryKey: ['inventarios', 'cava-subproducto', cava],
    queryFn: async () =>
      (
        await api.get<CavaSubproductoRow[]>(
          `/inventarios/cavas-subproducto/${cava}`,
        )
      ).data,
    refetchInterval: 5000,
  });
}

export type EstadoTrazabilidad =
  | 'disponible'
  | 'en_proceso'
  | 'procesada'
  | 'en_despacho'
  | 'despachada'
  | 'sin_cava';

export interface TrazabilidadCanal {
  piezaId: string;
  pieza: 'canal' | 'cizq' | 'cder';
  turno: number | null;
  canalTipo: CanalTipo | null;
  estado: EstadoTrazabilidad;
  cavaActual: string | null;
  guias: string[];
  guia: {
    guia: string | null;
    bcReference: number;
    referenciaLote: string | null;
    date: string;
    proveedor: string | null;
    procedencia: string | null;
    cliente: string | null;
    placa: string | null;
    conductor: string | null;
    cantidad: number | null;
    entradaKg: number | null;
    salidaKg: number | null;
    netoKg: number | null;
    promedioKg: number | null;
    observaciones: string | null;
    registradaPor: string | null;
    createdAt: string;
  } | null;
  pie: {
    bpReference: number;
    reference: number;
    corral: string | null;
    tipoAnimal: string | null;
    tipoPesaje: string;
    pesoInicialKg: number | null;
    pesoActualKg: number | null;
    repesajes: {
      ronda: number;
      pesoAnteriorKg: number;
      pesoNuevoKg: number;
      mermaKg: number;
      at: string;
      operario: string | null;
    }[];
    observaciones: string | null;
    pesadoAt: string;
    operario: string | null;
  } | null;
  ordenBeneficio: {
    reference: number;
    date: string;
    cliente: string;
    animalCount: number;
    status: string;
    observaciones: string | null;
    subproductoDestino: string;
    creadaPor: string | null;
    createdAt: string;
  };
  sacrificio: { sequence: number; at: string; operario: string | null };
  piel: {
    kg: number | null;
    at: string | null;
    operario: string | null;
    ediciones: { pesoAnteriorKg: number; pesoNuevoKg: number; at: string; por: string | null }[];
  } | null;
  canal: {
    tipoAnimal: string | null;
    canalTipo: CanalTipo | null;
    conCola: boolean | null;
    expendio: string | null;
    pesoKg: number;
    weighedAt: string;
    operario: string | null;
    bodega: string | null;
    destino: string | null;
    observaciones: string | null;
    ediciones: {
      pesoAnteriorKg: number;
      pesoNuevoKg: number;
      destinoAnterior: string | null;
      destinoNuevo: string | null;
      piezaAnterior?: string | null;
      piezaNueva?: string | null;
      tipoAnterior?: string | null;
      tipoNuevo?: string | null;
      observacionesAnterior?: string | null;
      observacionesNueva?: string | null;
      at: string;
      por: string | null;
    }[];
    piezasAnimal: {
      id: string;
      pieza: 'canal' | 'cizq' | 'cder';
      pesoKg: number;
      turno: number | null;
      actual: boolean;
    }[];
  };
  traslados: {
    cavaOrigen: string | null;
    cavaDestino: string;
    motivo: string;
    at: string;
    operario: string | null;
  }[];
  subproductos: {
    tipo: string;
    label: string;
    codigo: string;
    categoria: CavaSubproductoCategoria;
    unidad: 'unidad' | 'kg';
    cantidad: number | null;
    pesoKg: number | null;
    cava: string | null;
    at: string | null;
    operario: string | null;
  }[];
  despachoProceso: {
    odNumber: number;
    status: string;
    cliente: string;
    processDate: string;
    cavaOrigen: string;
    pesoCalienteKg: number;
    despachoKg: number | null;
    pistoleadaAt: string;
    operario: string | null;
    cerradaAt: string | null;
    ordenesProduccion: {
      opNumber: number;
      status: string;
      processDate: string;
      etiquetas: number;
    }[];
    canalesOrden: number;
    kgCalienteOrden: number;
    kgFrioOrden: number;
    asignacionPorCanal: boolean;
    productos: ProductoResumen[];
    productosCanal: ProductoResumen[];
    etiquetas: {
      id: string;
      codigo: string | null;
      pieza: number;
      productoCodigo: string;
      productoNombre: string;
      netoKg: number;
      tienda: string;
      opNumber: number;
      dcNumber: number | null;
      dcCerrada: boolean;
      otNumber: number | null;
      deEstaCanal: boolean;
      piezaEnCanal: number | null;
    }[];
    transformaciones: {
      otNumber: number;
      otProcessDate: string;
      ocNumber: number;
      proceso: string;
      cerrada: boolean;
      processDate: string;
      entradas: ProductoResumen[];
      entradasCanal: ProductoResumen[];
      deEstaCanal: boolean;
      otrasEntradasKg: number;
      productos: ProductoResumen[];
      etiquetas: {
        id: string;
        codigo: string;
        pieza: number;
        productoCodigo: string;
        productoNombre: string;
        netoKg: number;
        dcNumber: number | null;
        dcCerrada: boolean;
      }[];
    }[];
    despachos: {
      dcNumber: number;
      cliente: string;
      processDate: string;
      cerrada: boolean;
      cerradaAt: string | null;
      productos: ProductoResumen[];
      items: {
        codigo: string;
        productoCodigo: string;
        productoNombre: string;
        unds: number;
        netoKg: number;
        origen: 'desposte' | 'acondicionamiento';
        deEstaCanal: boolean;
        at: string;
        operario: string;
      }[];
    }[];
  } | null;
  despachoCanal: {
    dcNumber: number;
    tipo: 'caliente' | 'frio' | 'posta';
    status: string;
    cliente: string;
    processDate: string;
    cavaOrigen: string;
    pesoCalienteKg: number;
    despachoKg: number | null;
    pistoleadaAt: string;
    operario: string | null;
    cerradaAt: string | null;
    clienteNit: string | null;
    registrationDate: string;
    creadaAt: string;
    creadaPor: string | null;
    canalesOrden: number;
    kgCalienteOrden: number;
    kgDespachoOrden: number;
  } | null;
}

export function useTrazabilidadCanal(piezaId: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'trazabilidad', piezaId],
    queryFn: async () =>
      (await api.get<TrazabilidadCanal>(`/inventarios/canales/${piezaId}/trazabilidad`)).data,
    enabled: !!piezaId,
    // Al recorrer el lote se mantiene la canal anterior mientras carga la siguiente.
    placeholderData: keepPreviousData,
  });
}

interface TrazabilidadReciboBase {
  orden: {
    receiptNumber: number;
    registrationDate: string;
    processDate: string;
    status: string;
    createdAt: string;
    creadaPor: string | null;
    cerradaAt: string | null;
    cerradaPor: string | null;
    cliente: { nit: string | null; concepto: string };
  };
  bodega: { nombre: string; cliente: string } | null;
  enInventario: boolean;
  /** Orden por la que salió (OD a proceso, DC caliente/frío o DC posta). */
  salida: {
    tipo: 'proceso' | 'caliente' | 'frio' | 'posta';
    orden: string;
    cerrada: boolean;
    cerradaAt: string | null;
    despachoKg: number | null;
    at: string | null;
    por: string | null;
  } | null;
  reimpresiones: { at: string; estacion: string | null; usuario: string | null }[];
}

export interface TrazabilidadReciboCanal extends TrazabilidadReciboBase {
  item: {
    id: string;
    codigo: number;
    cava: string;
    pesoKg: number;
    guia: string | null;
    lote: string | null;
    identificacion: string | null;
    barcodeExterno: string | null;
    producto: string | null;
    fechaBeneficio: string | null;
    bodegaAsignada: string | null;
    createdAt: string;
    registradoPor: string | null;
  };
  /** Despacho externo (Excel) con el que llegó la canal; su PDF se abre aparte. */
  documento: {
    id: string;
    numeroDespacho: string | null;
    nombreArchivo: string;
    canales: number;
    pesoKg: number;
    cargadoAt: string;
    cargadoPor: string | null;
  } | null;
}

export interface TrazabilidadReciboPosta extends TrazabilidadReciboBase {
  item: {
    id: string;
    codigo: number;
    producto: { codigo: string; nombre: string; categoria: string | null };
    taraKg: number;
    brutoKg: number;
    netoKg: number;
    piezas: number;
    empaques: number;
    lote: string | null;
    conservacion: string | null;
    fechaSacrificio: string | null;
    fechaVencimiento: string | null;
    createdAt: string;
    registradoPor: string | null;
  };
}

export function useTrazabilidadReciboCanal(id: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'trazabilidad-recibo-canal', id],
    queryFn: async () =>
      (await api.get<TrazabilidadReciboCanal>(`/inventarios/recibos-canal/${id}/trazabilidad`)).data,
    enabled: !!id,
  });
}

export function useTrazabilidadReciboPosta(id: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'trazabilidad-recibo-posta', id],
    queryFn: async () =>
      (await api.get<TrazabilidadReciboPosta>(`/inventarios/recibos-posta/${id}/trazabilidad`)).data,
    enabled: !!id,
  });
}

export interface ProductoResumen {
  codigo: string;
  nombre: string;
  piezas: number;
  kg: number;
}

export interface TrazabilidadDespacho {
  dcId: string;
  dcNumber: number;
  /** Remisión por tienda con la que salió (null = remisión única de la orden). */
  remisionPickingId: string | null;
  /** DC3-GM1 o DC3-GM1-T01; null si la orden no está cerrada. */
  remisionCodigo: string | null;
  tiendaRemision: string | null;
  tipo: string;
  cerrada: boolean;
  processDate: string;
  cerradaAt: string | null;
  creadaPor: string;
  codigo: string;
  comoCanastilla: boolean;
  brutoKg: number;
  taraKg: number;
  netoKg: number;
  at: string;
  operario: string;
  arrume: {
    pesoBrutoKg: number;
    taraCanastillaKg: number;
    taraEstibaKg: number;
    at: string;
    terminadoAt: string | null;
    operario: string;
  } | null;
  preorden: {
    ocNumero: string | null;
    tienda: string | null;
    status: string;
    creadaPor: string;
    creadaAt: string;
    asignadoA: string | null;
    terminadoAt: string | null;
    terminadoPor: string | null;
    codigo: string;
    alistadoPor: string;
    alistadoAt: string;
  } | null;
  cliente: { razonSocial: string; nit: string | null };
  destino: {
    puntoEnvio: boolean;
    razonSocial: string;
    nit: string | null;
    telefono: string | null;
    direccion: string | null;
    municipio: string | null;
    departamento: string | null;
  };
  guia: {
    numero: number;
    fecha: string | null;
    tipoVehiculo: string | null;
    placa: string | null;
    conductor: string | null;
    cedula: string | null;
    observacion: string | null;
  } | null;
}

export interface TrazabilidadEtiqueta {
  historial: { id: string; accion: string; at: string; operario: string | null }[];
  tipo: 'desposte' | 'acondicionamiento';
  origenes: {
    etiquetaId: string;
    etiquetaCodigo: string | null;
    piezaId: string;
    eventoId: string;
    posicion: number;
    piezaEnCanal: number;
    piezasPorCanal: number;
    totalCanales: number;
  }[];
  origenesSinCanal: number;
  etiqueta: {
    id: string;
    codigo: string | null;
    productoCodigo: string;
    productoNombre: string;
    pieza: number;
    netoKg: number;
    brutoKg: number;
    taraKg: number;
    tienda: string;
    empaque: string;
    conservacion: string;
    temperatura: string;
    fechaSacrificio: string;
    fechaEmpaque: string;
    fechaVencimiento: string | null;
    ref: string | null;
    estacion: string | null;
    diseno: number;
    sobrante: boolean;
    anulada: boolean;
    anuladaAt: string | null;
    anuladaPor: string | null;
    canastilla: { numero: number; codigo: string | null; netoKg: number | null } | null;
    operario: string;
    createdAt: string;
  };
  traslado: {
    otNumber: number;
    netoKg: number;
    at: string;
    operario: string;
    transformadoOc: number | null;
  } | null;
  despacho: TrazabilidadDespacho | null;
  acondicionamiento: {
    ocNumber: number;
    proceso: string;
    processDate: string;
    status: string;
    creadaPor: string;
    otNumber: number;
    otProcessDate: string;
    entradas: {
      codigo: string;
      productoCodigo: string;
      productoNombre: string;
      unds: number;
      netoKg: number;
      opNumber: number | null;
    }[];
  } | null;
  ordenesProduccion: {
    opNumber: number;
    processDate: string;
    status: string;
    creadaPor: string;
    odNumber: number;
    odProcessDate: string;
    canales: {
      piezaId: string;
      reference: number;
      obDate: string;
      cliente: string;
      sequence: number;
      turno: number | null;
      canalTipo: TrazabilidadCanal['canalTipo'];
      canalAnimalTipo: string | null;
      pieza: TrazabilidadCanal['pieza'];
      pesoCalienteKg: number;
      pesoFrioKg: number | null;
      proveedor: string | null;
      procedencia: string | null;
      eventoId: string;
      guias: string[];
      conCola: boolean | null;
      expendio: string | null;
      piezasAnimal: { id: string; pieza: TrazabilidadCanal['pieza']; pesoKg: number; turno: number | null }[];
    }[];
  }[];
}

export function useTrazabilidadEtiqueta(id: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'trazabilidad-etiqueta', id],
    queryFn: async () =>
      (await api.get<TrazabilidadEtiqueta>(`/inventarios/etiquetas/${id}/trazabilidad`)).data,
    enabled: !!id,
  });
}

/** Elimina (anula) la etiqueta del inventario con el PIN de un supervisor; su trazabilidad se conserva. */
export function useEliminarEtiqueta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, pin }: { id: string; pin: string }) =>
      (await api.delete(`/inventarios/etiquetas/${id}`, { data: { pin } })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventarios'] }),
  });
}

/** Elimina una canastilla con todos sus paquetes/piezas (PIN de supervisor); su trazabilidad se conserva. */
export function useEliminarCanastilla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ codigo, pin }: { codigo: string; pin: string }) =>
      (await api.delete<{ ok: true; eliminadas: number }>(`/inventarios/etiquetas/canastilla/${encodeURIComponent(codigo)}`, { data: { pin } })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventarios'] }),
  });
}

export interface EtiquetaPorCodigo {
  tipo: 'pieza' | 'acondicionamiento' | 'canastilla';
  codigo: string;
  canastilla?: { numero: number; opNumber: number | null; ocNumber: number | null; productoCodigo: string; productoNombre: string };
  piezas: {
    id: string;
    codigo: string | null;
    pieza: number;
    netoKg: number;
    productoCodigo: string;
    productoNombre: string;
    eliminada: boolean;
    eliminadaPor: string | null;
  }[];
}

/** Busca una etiqueta (pieza, acondicionamiento o canastilla) por el código de barras/QR escaneado. */
export function useBuscarEtiqueta(codigo: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'buscar-etiqueta', codigo],
    queryFn: async () =>
      (await api.get<EtiquetaPorCodigo>('/inventarios/etiquetas/buscar', { params: { codigo } })).data,
    enabled: !!codigo,
    retry: false,
  });
}

export interface EtiquetaEliminada {
  id: string;
  codigo: string | null;
  pieza: number;
  netoKg: number;
  productoCodigo: string;
  productoNombre: string;
  bodega: string | null;
  eliminadaAt: string;
  eliminadaPor: string | null;
}

export function useEtiquetasEliminadas(clienteId: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'etiquetas-eliminadas', clienteId],
    queryFn: async () =>
      (await api.get<EtiquetaEliminada[]>(`/inventarios/clientes/${clienteId}/etiquetas-eliminadas`)).data,
    enabled: !!clienteId,
  });
}
