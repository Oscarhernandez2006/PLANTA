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
