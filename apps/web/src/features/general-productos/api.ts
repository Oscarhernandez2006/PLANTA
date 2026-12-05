import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface ExistenciaCliente {
  clienteId: string;
  nit: string | null;
  cliente: string;
  unidades: number;
  kg: number;
}

export interface GeneralProductos {
  generadoAt: string;
  clientes: ExistenciaCliente[];
  totalUnidades: number;
  totalKg: number;
}

export interface ExistenciaProducto {
  codigo: string;
  producto: string;
  unidades: number;
  kg: number;
  bodegas: string[];
}

export interface GeneralProductosCliente {
  generadoAt: string;
  clienteId: string;
  nit: string | null;
  cliente: string;
  productos: ExistenciaProducto[];
  totalUnidades: number;
  totalKg: number;
}

export function useGeneralProductos() {
  return useQuery({
    queryKey: ['inventarios', 'general-productos'],
    queryFn: async () => (await api.get<GeneralProductos>('/inventarios/general-productos')).data,
    refetchInterval: 30000,
  });
}

export function useGeneralProductosCliente(clienteId: string | null) {
  return useQuery({
    queryKey: ['inventarios', 'general-productos', clienteId],
    queryFn: async () => (await api.get<GeneralProductosCliente>(`/inventarios/general-productos/${clienteId}`)).data,
    enabled: !!clienteId,
    refetchInterval: 30000,
  });
}

export interface ExistenciaOrden {
  orden: string;
  unidades: number;
  kg: number;
  fechaSacrificio: string | null;
  fechaProduccion: string | null;
  fechaVencimiento: string | null;
}

export interface GeneralProductosProducto {
  generadoAt: string;
  clienteId: string;
  nit: string | null;
  cliente: string;
  codigo: string;
  producto: string;
  ordenes: ExistenciaOrden[];
  totalUnidades: number;
  totalKg: number;
}

export function useGeneralProductosProducto(clienteId: string, codigo: string) {
  return useQuery({
    queryKey: ['inventarios', 'general-productos', clienteId, codigo],
    queryFn: async () =>
      (
        await api.get<GeneralProductosProducto>(
          `/inventarios/general-productos/${clienteId}/productos/${encodeURIComponent(codigo)}`,
        )
      ).data,
    refetchInterval: 30000,
  });
}