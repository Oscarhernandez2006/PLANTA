import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { OrdenDespachoStatus } from './orden-despacho-api';
import type { EstadoOrdenGestion, ResumenOrdenes } from './orden-traslado-api';

// Consecutivo de Orden de Inventario: OI + número (OI1).
export function formatOI(n: number) {
  return `OI${n}`;
}

interface OpResumen {
  id: string;
  opNumber: number;
  processDate: string;
  cliente: { id: string; nit: string | null; concepto: string };
}

export interface OrdenInventario {
  id: string;
  oiNumber: number;
  status: OrdenDespachoStatus;
  productionOrder: OpResumen;
  createdAt: string;
  closedAt: string | null;
  deletedAt: string | null;
  motivoAnulacion: string | null;
}

export interface OrdenInventarioGestion extends OrdenInventario {
  creadaPor: string;
  canastillas: number;
  punteadas: number;
}

export type EstadoCanastillaOI = 'punteada' | 'pendiente' | 'salio';

export interface ItemOrdenInventario {
  id: string;
  canastillaId: string;
  codigo: string;
  canastillaNumero: number;
  productoCodigo: string;
  productoNombre: string;
  tienda: string;
  unds: number;
  netoKg: number;
  punteadaAt: string | null;
  punteadaPor?: string | null;
  estado: EstadoCanastillaOI;
  /** Orden por la que salió del inventario después de crear la O.I. (DC o OT). */
  salida: string | null;
}

export interface OrdenInventarioDetalle extends OrdenInventario {
  creadaPor: string | null;
  cerradaPor: string | null;
  anuladaPor: string | null;
  items: ItemOrdenInventario[];
}

export interface OpConInventario extends OpResumen {
  canastillas: number;
  netoKg: number;
  oiAbierta: number | null;
}

const KEY = 'inventory-orders';

export function useOrdenInventarioNextNumber() {
  return useQuery({
    queryKey: [KEY, 'next-number'],
    queryFn: async () => (await api.get<{ next: number }>('/inventory-orders/next-number')).data,
  });
}

/** Órdenes de producción con canastillas en inventario. */
export function useOpsConInventario(search: string) {
  return useQuery({
    queryKey: [KEY, 'ordenes-produccion', search.trim()],
    queryFn: async () =>
      (
        await api.get<OpConInventario[]>('/inventory-orders/ordenes-produccion', {
          params: search.trim() ? { search: search.trim() } : {},
        })
      ).data,
    placeholderData: (prev) => prev,
  });
}

export function useCreateOrdenInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (productionOrderId: string) =>
      (await api.post<{ id: string; oiNumber: number }>('/inventory-orders', { productionOrderId })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export interface FiltrosOrdenesInventario {
  estado?: EstadoOrdenGestion;
  search?: string;
  desde?: string;
  hasta?: string;
  page: number;
}

export function useOrdenesInventario(f: FiltrosOrdenesInventario) {
  return useQuery({
    queryKey: [KEY, 'gestion', f],
    queryFn: async () =>
      (
        await api.get<{
          data: OrdenInventarioGestion[];
          resumen: ResumenOrdenes;
          pagination: { page: number; pageSize: number; total: number; totalPages: number };
        }>('/inventory-orders', {
          params: {
            page: f.page,
            pageSize: 50,
            ...(f.estado ? { estado: f.estado } : {}),
            ...(f.search?.trim() ? { search: f.search.trim() } : {}),
            ...(f.desde ? { desde: f.desde } : {}),
            ...(f.hasta ? { hasta: f.hasta } : {}),
          },
        })
      ).data,
    placeholderData: (prev) => prev,
    refetchInterval: 15000,
  });
}

export function useOrdenInventarioDetalle(id: string | null) {
  return useQuery({
    queryKey: [KEY, 'detalle', id],
    queryFn: async () => (await api.get<OrdenInventarioDetalle>(`/inventory-orders/${id}`)).data,
    enabled: !!id,
    refetchInterval: 10000,
  });
}

export function usePuntearCanastilla(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (codigo: string) =>
      (
        await api.post<{ item: ItemOrdenInventario; total: number; punteadas: number }>(
          `/inventory-orders/${id}/puntear`,
          { codigo },
        )
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useQuitarPunteo(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (itemId: string) => (await api.delete(`/inventory-orders/${id}/items/${itemId}/punteo`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useCerrarOrdenInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.patch<{ ok: boolean; faltantes: number }>(`/inventory-orders/${id}/cerrar`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useAnularOrdenInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: { id: string; pin: string; motivo: string }) =>
      (await api.patch(`/inventory-orders/${id}/anular`, input)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useReabrirOrdenInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, pin }: { id: string; pin: string }) =>
      (await api.patch(`/inventory-orders/${id}/reabrir`, { pin })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  });
}
