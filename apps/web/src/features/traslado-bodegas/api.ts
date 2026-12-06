import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type TipoInventarioBodega = 'posta' | 'canales';

export interface OpEnBodega {
  productionOrderId: string;
  opNumber: number;
  processDate: string;
  status: string;
  clienteId: string;
  cliente: string;
  bodegaId: string;
  bodegaCode: number;
  bodega: string;
  etiquetas: number;
  netoKg: number;
}

export interface BodegaRef {
  id: string;
  code: number;
  nombre: string;
}

export interface EtiquetaMovible {
  id: string;
  codigo: string | null;
  pieza: number;
  netoKg: number;
  createdAt: string;
  productId: string;
  productCodigo: string;
  productNombre: string;
  tiendaCodigo: string | null;
  tienda: string;
  canastillaId: string | null;
  canastillaNumero: number | null;
  canastillaCodigo: string | null;
}

export interface MovimientoBodega {
  id: string;
  tbbNumber: number;
  createdAt: string;
  observaciones: string | null;
  cliente: string;
  origen: string;
  destino: string;
  usuario: string;
  etiquetas: number;
  netoKg: number;
}

export interface ResultadoMovimiento {
  id: string;
  tbbNumber: number;
  createdAt: string;
  etiquetas: number;
  netoKg: number;
  origen: string;
  destino: string;
}

export interface ItemMovimientoBodega {
  id: string;
  codigo: string | null;
  productCodigo: string;
  productNombre: string;
  tiendaCodigo: string | null;
  tienda: string | null;
  pieza: number;
  netoKg: number;
}

export interface DetalleMovimientoBodega extends MovimientoBodega {
  items: ItemMovimientoBodega[];
}

export function useOpsEnBodega(tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'ops', tipo],
    queryFn: async () => (await api.get<OpEnBodega[]>('/traslados-bodega/ops', { params: { tipo } })).data,
  });
}

export interface ProductoCliente {
  productId: string;
  codigo: string;
  nombre: string;
  piezas: number;
  kg: number;
  porBodega: { bodegaId: string; piezas: number; kg: number }[];
}

export interface ProductosCliente {
  bodegas: BodegaRef[];
  /** Bodegas activas de todos los clientes, posibles destinos de un traslado. */
  destinos: BodegaDestino[];
  productos: ProductoCliente[];
}

export interface BodegaDestino extends BodegaRef {
  clienteId: string;
  cliente: string;
}

export interface EtiquetaProducto extends EtiquetaMovible {
  bodegaId: string;
  productionOrderId: string;
  opNumber: number;
  fechaSacrificio: string | null;
  fechaProduccion: string;
  fechaVencimiento: string | null;
  ordenTipo?: 'beneficio' | 'recibo';
}

export function useEtiquetasCliente(clienteId: string, bodegaId?: string, enabled = true, tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'etiquetas-cliente', clienteId, bodegaId, tipo],
    enabled,
    queryFn: async () => (await api.get<EtiquetaProducto[]>(
      `/traslados-bodega/clientes/${clienteId}/etiquetas`, { params: { bodegaId, tipo } },
    )).data,
  });
}

export function useProductosCliente(clienteId: string | null, tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'productos', clienteId, tipo],
    enabled: !!clienteId,
    queryFn: async () => (await api.get<ProductosCliente>(`/traslados-bodega/clientes/${clienteId}/productos`, { params: { tipo } })).data,
  });
}

export function useEtiquetasProducto(clienteId: string, productId: string, bodegaId: string | null, tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'etiquetas-producto', clienteId, productId, bodegaId, tipo],
    enabled: !!bodegaId,
    queryFn: async () =>
      (
        await api.get<EtiquetaProducto[]>(`/traslados-bodega/clientes/${clienteId}/productos/${productId}/etiquetas`, {
          params: { bodegaId, tipo },
        })
      ).data,
  });
}

export function useHistorialBodega(enabled: boolean, tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'historial', tipo],
    enabled,
    queryFn: async () => (await api.get<MovimientoBodega[]>('/traslados-bodega', { params: { tipo } })).data,
  });
}

export function useDetalleMovimientoBodega(id: string, tipo: TipoInventarioBodega = 'posta') {
  return useQuery({
    queryKey: ['traslados-bodega', 'detalle', id, tipo],
    queryFn: async () => (await api.get<DetalleMovimientoBodega>(`/traslados-bodega/${id}`, { params: { tipo } })).data,
  });
}

export function useMoverEtiquetasLote(tipo: TipoInventarioBodega = 'posta') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (movimientos: { origenBodegaId: string; destinoBodegaId: string; etiquetaIds: string[] }[]) =>
      (await api.post<ResultadoMovimiento[]>('/traslados-bodega/lote', { movimientos, tipo })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['traslados-bodega'] });
      qc.invalidateQueries({ queryKey: ['inventarios'] });
    },
  });
}
