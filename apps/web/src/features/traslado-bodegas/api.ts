import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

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

export function useOpsEnBodega() {
  return useQuery({
    queryKey: ['traslados-bodega', 'ops'],
    queryFn: async () => (await api.get<OpEnBodega[]>('/traslados-bodega/ops')).data,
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
  productos: ProductoCliente[];
}

export interface EtiquetaProducto extends EtiquetaMovible {
  productionOrderId: string;
  opNumber: number;
}

export function useProductosCliente(clienteId: string | null) {
  return useQuery({
    queryKey: ['traslados-bodega', 'productos', clienteId],
    enabled: !!clienteId,
    queryFn: async () => (await api.get<ProductosCliente>(`/traslados-bodega/clientes/${clienteId}/productos`)).data,
  });
}

export function useEtiquetasProducto(clienteId: string, productId: string, bodegaId: string | null) {
  return useQuery({
    queryKey: ['traslados-bodega', 'etiquetas-producto', clienteId, productId, bodegaId],
    enabled: !!bodegaId,
    queryFn: async () =>
      (
        await api.get<EtiquetaProducto[]>(`/traslados-bodega/clientes/${clienteId}/productos/${productId}/etiquetas`, {
          params: { bodegaId },
        })
      ).data,
  });
}

export function useHistorialBodega(enabled: boolean) {
  return useQuery({
    queryKey: ['traslados-bodega', 'historial'],
    enabled,
    queryFn: async () => (await api.get<MovimientoBodega[]>('/traslados-bodega')).data,
  });
}

export function useMoverEtiquetas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      productionOrderId?: string;
      origenBodegaId: string;
      destinoBodegaId: string;
      etiquetaIds: string[];
      observaciones?: string;
    }) => (await api.post<ResultadoMovimiento>('/traslados-bodega', body)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['traslados-bodega'] });
      qc.invalidateQueries({ queryKey: ['inventarios'] });
    },
  });
}
