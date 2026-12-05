import {
  createBrowserRouter,
  createHashRouter,
  Navigate,
  RouterProvider,
} from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { KeyboardProvider } from './components/keyboard/keyboard-context';
import { OnScreenKeyboard } from './components/keyboard/OnScreenKeyboard';
import { AuthProvider, useAuth } from './features/auth/auth-context';
import { LoginPage } from './features/auth/LoginPage';
import { WelcomeScreen } from './features/auth/WelcomeScreen';
import { DeviceProvider } from './features/device/device-context';
import { ParametrosEstacionPage } from './features/configuracion/ParametrosEstacionPage';
import { PermisosPage } from './features/configuracion/PermisosPage';
import { UsuariosPage } from './features/configuracion/UsuariosPage';
import { CanalFriaPage } from './features/canal-fria/CanalFriaPage';
import { CanalReciboPage } from './features/canal-recibo/CanalReciboPage';
import { PostaReciboPage } from './features/recibo-posta/PostaReciboPage';
import { CanalCalientePage } from './features/canal-caliente/CanalCalientePage';
import { InventariosPage } from './features/inventarios/InventariosPage';
import { EtiquetasPage } from './features/etiquetas/EtiquetasPage';
import { PesoEnCamionPage } from './features/peso-en-camion/PesoEnCamionPage';
import { PesoEnPiePage } from './features/peso-en-pie/PesoEnPiePage';
import { ReciboCanalesPage } from './features/recibo-canales/ReciboCanalesPage';
import { ReciboEnPostaPage } from './features/recibo-en-posta/ReciboEnPostaPage';
import { RotuladoDespostePage } from './features/rotulado/RotuladoDespostePage';
import { RotuladoAcondicionamientoPage } from './features/rotulado/RotuladoAcondicionamientoPage';
import { SacrificioPage } from './features/sacrificio/SacrificioPage';
import { PielesPage } from './features/pieles/PielesPage';
import { ProximamentePage } from './pages/ProximamentePage';
import { OrdenBeneficioPage } from './features/registrar/OrdenBeneficioPage';
import { OrdenDespachoPage } from './features/registrar/OrdenDespachoPage';
import { DespachoCanalesPage } from './features/registrar/DespachoCanalesPage';
import { DespachoLogisticaPage } from './features/logistica/DespachoLogisticaPage';
import { GuiasTransportePage } from './features/guias-transporte/GuiasTransportePage';
import { OrdenTrasladoPage } from './features/registrar/OrdenTrasladoPage';
import { OrdenInventarioPage } from './features/registrar/OrdenInventarioPage';
import { OrdenAcondicionamientoPage } from './features/registrar/OrdenAcondicionamientoPage';
import { TrasladoPage } from './features/traslado/TrasladoPage';
import { OrdenProduccionPage } from './features/registrar/OrdenProduccionPage';
import { ProductosPage } from './features/products/ProductosPage';
import { ClientesPage } from './features/clientes/ClientesPage';
import { ConservacionPage } from './features/conservacion/ConservacionPage';
import { TrasladoBodegasPage } from './features/traslado-bodegas/TrasladoBodegasPage';
import { GeneralProductosPage } from './features/general-productos/GeneralProductosPage';
import { InformesPage } from './features/informes/InformesPage';
import { TallerDespostePage } from './features/talleres/TallerDespostePage';
import { TallerAcondicionamientoPage } from './features/talleres/TallerAcondicionamientoPage';
import { PreciosPage } from './features/talleres/PreciosPage';
import { ResultadosPage } from './features/talleres/ResultadosPage';
import { HistorialTalleresPage } from './features/talleres/HistorialTalleresPage';
import { TarifasPage } from './features/talleres/TarifasPage';
import { CostoGanadoPage } from './features/talleres/CostoGanadoPage';
import { HistoricoSacrificioPage } from './features/historico-sacrificio/HistoricoSacrificioPage';
import { BeneficioHistoricoPage } from './features/historico-sacrificio/BeneficioHistoricoPage';
import { RetomasHistoricoPage } from './features/historico-sacrificio/RetomasHistoricoPage';
import { ConsolidadoHistoricoPage } from './features/historico-sacrificio/ConsolidadoHistoricoPage';
import { ConsolidadoRetomasPage } from './features/historico-sacrificio/ConsolidadoRetomasPage';
import { TarifasHistoricoPage } from './features/historico-sacrificio/TarifasHistoricoPage';
import { DatosHistoricoPage } from './features/historico-sacrificio/DatosHistoricoPage';
import { DashboardHistoricoPage } from './features/historico-sacrificio/DashboardHistoricoPage';
import { historicoSacrificioItems } from './components/layout/nav-config';
import { DashboardPage } from './pages/DashboardPage';
import { GoodsReceiptsPage } from './features/goods-receipts/GoodsReceiptsPage';

// La app de escritorio empaquetada carga index.html desde file://, donde las
// rutas del navegador no funcionan; ahí se usa enrutado por hash (#/ruta).
const createRouter =
  window.location.protocol === 'file:' ? createHashRouter : createBrowserRouter;

const router = createRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'canal-fria', element: <CanalFriaPage /> },
      { path: 'recibo-canal', element: <CanalReciboPage /> },
      { path: 'recibo-posta', element: <PostaReciboPage /> },
      { path: 'canal-caliente', element: <CanalCalientePage /> },
      { path: 'inventarios', element: <InventariosPage /> },
      { path: 'etiquetas', element: <EtiquetasPage /> },
      { path: 'peso-en-camion', element: <PesoEnCamionPage /> },
      { path: 'peso-en-pie', element: <PesoEnPiePage /> },
      { path: 'recibo-de-canales', element: <ReciboCanalesPage /> },
      { path: 'recibo-en-posta', element: <ReciboEnPostaPage /> },
      {
        path: 'rotulado-desposte',
        element: <RotuladoDespostePage />,
      },
      {
        path: 'rotulado-acondicionamiento',
        element: <RotuladoAcondicionamientoPage />,
      },
      { path: 'sacrificio', element: <SacrificioPage /> },
      { path: 'pieles', element: <PielesPage /> },
      { path: 'subproductos', element: <ProximamentePage modulo="Subproductos" /> },
      { path: 'orden-beneficio', element: <OrdenBeneficioPage /> },
      { path: 'orden-despacho', element: <OrdenDespachoPage /> },
      { path: 'despacho-canales', element: <DespachoCanalesPage /> },
      { path: 'despacho-caliente', element: <DespachoLogisticaPage key="caliente" tipo="caliente" /> },
      { path: 'despacho-frio', element: <DespachoLogisticaPage key="frio" tipo="frio" /> },
      { path: 'despacho-posta', element: <DespachoLogisticaPage key="posta" tipo="posta" /> },
      { path: 'guias-transporte', element: <GuiasTransportePage /> },
      { path: 'orden-traslado', element: <OrdenTrasladoPage /> },
      { path: 'orden-inventario', element: <OrdenInventarioPage /> },
      { path: 'traslado', element: <TrasladoPage /> },
      { path: 'orden-produccion', element: <OrdenProduccionPage /> },
      { path: 'orden-acondicionamiento', element: <OrdenAcondicionamientoPage /> },
      { path: 'productos', element: <ProductosPage /> },
      { path: 'clientes', element: <ClientesPage /> },
      { path: 'conservacion', element: <ConservacionPage /> },
      { path: 'traslado-bodegas', element: <TrasladoBodegasPage /> },
      { path: 'general-productos', element: <GeneralProductosPage /> },
      { path: 'piezas-desposte', element: <Navigate to="/conservacion" replace /> },
      { path: 'informes', element: <Navigate to="/informes/beneficio" replace /> },
      { path: 'informes/beneficio', element: <InformesPage key="beneficio" grupo="beneficio" /> },
      { path: 'informes/desposte', element: <InformesPage key="desposte" grupo="desposte" /> },
      { path: 'informes/logistica', element: <InformesPage key="logistica" grupo="logistica" /> },
      { path: 'talleres/desposte', element: <TallerDespostePage /> },
      { path: 'talleres/acondicionamiento', element: <TallerAcondicionamientoPage /> },
      { path: 'talleres/precios', element: <PreciosPage /> },
      { path: 'talleres/resultados', element: <ResultadosPage /> },
      { path: 'talleres/historial', element: <HistorialTalleresPage /> },
      { path: 'talleres/tarifas', element: <TarifasPage /> },
      { path: 'talleres/costo-ganado', element: <CostoGanadoPage /> },
      ...historicoSacrificioItems.map((item) => ({
        path: item.to.slice(1),
        element:
          item.to === '/historico-sacrificio/dashboard' ? (
            <DashboardHistoricoPage />
          ) : item.to === '/historico-sacrificio/beneficio' ? (
            <BeneficioHistoricoPage />
          ) : item.to === '/historico-sacrificio/retomas' ? (
            <RetomasHistoricoPage />
          ) : item.to === '/historico-sacrificio/consolidados' ? (
            <ConsolidadoHistoricoPage />
          ) : item.to === '/historico-sacrificio/consolidados-retomas' ? (
            <ConsolidadoRetomasPage />
          ) : item.to === '/historico-sacrificio/tarifa' ? (
            <TarifasHistoricoPage />
          ) : item.to === '/historico-sacrificio/datos' ? (
            <DatosHistoricoPage />
          ) : (
            <HistoricoSacrificioPage key={item.to} titulo={item.label} icon={item.icon} />
          ),
      })),
      { path: 'ingresos', element: <GoodsReceiptsPage /> },
      { path: 'configuracion/parametros-estacion', element: <ParametrosEstacionPage /> },
      { path: 'configuracion/permisos', element: <PermisosPage /> },
      { path: 'configuracion/usuarios', element: <UsuariosPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

function Splash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <LoaderCircle className="size-8 animate-spin text-muted-foreground" />
    </div>
  );
}

function Gate() {
  const { user, loading, showWelcome, dismissWelcome } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <LoginPage />;
  if (showWelcome) return <WelcomeScreen onDone={dismissWelcome} />;
  return <RouterProvider router={router} />;
}

export function App() {
  return (
    <DeviceProvider>
      <AuthProvider>
        <KeyboardProvider>
          <Gate />
          <OnScreenKeyboard />
        </KeyboardProvider>
      </AuthProvider>
    </DeviceProvider>
  );
}
