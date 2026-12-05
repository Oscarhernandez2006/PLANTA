import { Warehouse, FileBarChart, Package, Snowflake, Users, Factory, ArrowLeftRight, Truck, PackageCheck, Container, ThermometerSun, ThermometerSnowflake, Beef, SlidersHorizontal, ShieldCheck, UserCog, LayoutDashboard, History, RotateCcw, Layers, Repeat2, BadgeDollarSign, Database, ChartColumnBig, ChartNoAxesCombined, Tags, Calculator, HandCoins, TrendingUp, ScrollText, ArrowRightLeft, ScanBarcode, Boxes, ClipboardCheck } from 'lucide-react';
import { CanalFriaIcon } from '@/components/icons/CanalFriaIcon';
import { CanalReciboIcon } from '@/components/icons/CanalReciboIcon';
import { PostaReciboIcon } from '@/components/icons/PostaReciboIcon';
import { CanalCalienteIcon } from '@/components/icons/CanalCalienteIcon';
import { PesoEnCamionIcon } from '@/components/icons/PesoEnCamionIcon';
import { PesoEnPieIcon } from '@/components/icons/PesoEnPieIcon';
import { ReciboCanalesIcon } from '@/components/icons/ReciboCanalesIcon';
import { SacrificioIcon } from '@/components/icons/SacrificioIcon';
import { PielesIcon } from '@/components/icons/PielesIcon';
import { SubproductosIcon } from '@/components/icons/SubproductosIcon';
import { OrdenBeneficioIcon } from '@/components/icons/OrdenBeneficioIcon';
import { OrdenDespachoFrioIcon } from '@/components/icons/OrdenDespachoFrioIcon';
import { RotuladoDesposteIcon } from '@/components/icons/RotuladoDesposteIcon';
import { RotuladoAcondicionamientoIcon } from '@/components/icons/RotuladoAcondicionamientoIcon';

export type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Módulo en pruebas: se muestra en el menú pero no se puede abrir. */
  proximamente?: boolean;
};

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Submódulos de Histórico Sacrificio (también generan sus rutas en App.tsx). */
export const historicoSacrificioItems: NavItem[] = [
  { to: '/historico-sacrificio/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/historico-sacrificio/beneficio', label: 'Beneficio', icon: History },
  { to: '/historico-sacrificio/retomas', label: 'Retomas', icon: RotateCcw },
  { to: '/historico-sacrificio/consolidados', label: 'Consolidados', icon: Layers },
  { to: '/historico-sacrificio/consolidados-retomas', label: 'Consolidados Retomas', icon: Repeat2 },
  { to: '/historico-sacrificio/tarifa', label: 'Tarifa', icon: BadgeDollarSign },
  { to: '/historico-sacrificio/datos', label: 'Datos', icon: Database },
];

/**
 * Módulos del menú lateral, por grupo. La ruta (`to`) es también la clave del
 * permiso de cada módulo (Configuración → Permisos).
 */
export const navGroups: NavGroup[] = [
  {
    title: 'Recibo de Materia Prima',
    items: [
      { to: '/peso-en-camion', label: 'Peso En Camión', icon: PesoEnCamionIcon },
      { to: '/peso-en-pie', label: 'Peso En Pie', icon: PesoEnPieIcon },
      { to: '/recibo-de-canales', label: 'Recibo de Canales', icon: ReciboCanalesIcon },
      { to: '/recibo-en-posta', label: 'Recibo en Posta', icon: PostaReciboIcon },
    ],
  },
  {
    title: 'Beneficio',
    items: [
      { to: '/sacrificio', label: 'Sacrificio', icon: SacrificioIcon },
      { to: '/pieles', label: 'Pieles', icon: PielesIcon },
      { to: '/subproductos', label: 'Subproductos', icon: SubproductosIcon, proximamente: true },
      { to: '/canal-caliente', label: 'Canal Caliente', icon: CanalCalienteIcon },
      { to: '/informes/beneficio', label: 'Informe Beneficio', icon: FileBarChart },
    ],
  },
  {
    title: 'Desposte',
    items: [
      { to: '/rotulado-desposte', label: 'Desposte Etiquetado', icon: RotuladoDesposteIcon },
      { to: '/rotulado-acondicionamiento', label: 'Etiquetado Acondicionamiento', icon: RotuladoAcondicionamientoIcon },
      { to: '/etiquetas', label: 'Etiquetas', icon: ScanBarcode },
      { to: '/informes/desposte', label: 'Informe Desposte', icon: FileBarChart },
    ],
  },
  {
    title: 'Gestión de inventarios',
    items: [
      { to: '/inventarios', label: 'Inventarios', icon: Warehouse },
      { to: '/productos', label: 'Productos', icon: Package },
      { to: '/conservacion', label: 'Conservación', icon: Snowflake },
      { to: '/traslado-bodegas', label: 'Traslado entre bodegas', icon: ArrowRightLeft },
      { to: '/general-productos', label: 'General productos', icon: Boxes },
    ],
  },
  {
    title: 'Logística',
    items: [
      { to: '/canal-fria', label: 'Canal Fría', icon: CanalFriaIcon },
      { to: '/traslado', label: 'Traslado', icon: Truck },
      { to: '/despacho-caliente', label: 'Despacho Caliente', icon: ThermometerSun },
      { to: '/despacho-frio', label: 'Despacho Frío', icon: ThermometerSnowflake },
      { to: '/despacho-posta', label: 'Despacho Posta', icon: Beef },
      { to: '/guias-transporte', label: 'Guías de transporte', icon: ScrollText },
      { to: '/informes/logistica', label: 'Informes Logística', icon: FileBarChart },
    ],
  },
  {
    title: 'Gestor de órdenes',
    items: [
      { to: '/orden-beneficio', label: 'Orden de Beneficio', icon: OrdenBeneficioIcon },
      { to: '/orden-despacho', label: 'Orden de Despacho a Proceso', icon: OrdenDespachoFrioIcon },
      { to: '/despacho-canales', label: 'Órdenes de Despacho', icon: Container },
      { to: '/orden-traslado', label: 'Orden de Traslado', icon: ArrowLeftRight },
      { to: '/orden-produccion', label: 'Órdenes de Producción', icon: Factory },
      { to: '/orden-acondicionamiento', label: 'Órdenes de Acondicionamiento', icon: PackageCheck },
      { to: '/orden-inventario', label: 'Órdenes de Inventario', icon: ClipboardCheck },
      { to: '/recibo-canal', label: 'Orden recibo de canales', icon: CanalReciboIcon },
      { to: '/recibo-posta', label: 'Orden recibo en posta', icon: PostaReciboIcon },
    ],
  },
  {
    title: 'Clientes',
    items: [{ to: '/clientes', label: 'Clientes', icon: Users }],
  },
  {
    title: 'Talleres desposte',
    items: [
      { to: '/talleres/desposte', label: 'Taller de Desposte', icon: ChartColumnBig },
      { to: '/talleres/acondicionamiento', label: 'Taller de Acondicionamiento', icon: ChartNoAxesCombined },
      { to: '/talleres/resultados', label: 'Resultados', icon: TrendingUp },
      { to: '/talleres/precios', label: 'Productos y precios', icon: Tags },
      { to: '/talleres/tarifas', label: 'Tarifas de proceso', icon: Calculator },
      { to: '/talleres/costo-ganado', label: 'Costo de ganado', icon: HandCoins },
      { to: '/talleres/historial', label: 'Historial de talleres', icon: ScrollText },
    ],
  },
  {
    title: 'Histórico Sacrificio',
    items: historicoSacrificioItems,
  },
  {
    title: 'Configuración',
    items: [
      { to: '/configuracion/parametros-estacion', label: 'Parámetros estación', icon: SlidersHorizontal },
      { to: '/configuracion/usuarios', label: 'Usuarios', icon: UserCog },
      { to: '/configuracion/permisos', label: 'Permisos', icon: ShieldCheck },
    ],
  },
];
