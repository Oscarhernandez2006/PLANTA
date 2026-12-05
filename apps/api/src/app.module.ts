import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { ClientModule } from './modules/client/client.module';
import { ClienteModule } from './modules/cliente/cliente.module';
import { ConductorModule } from './modules/conductor/conductor.module';
import { PermisosModule } from './modules/permisos/permisos.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { DispatchOrderModule } from './modules/dispatch-order/dispatch-order.module';
import { TransferOrderModule } from './modules/transfer-order/transfer-order.module';
import { InventoryOrderModule } from './modules/inventory-order/inventory-order.module';
import { ConditioningOrderModule } from './modules/conditioning-order/conditioning-order.module';
import { CanalDispatchOrderModule } from './modules/canal-dispatch-order/canal-dispatch-order.module';
import { GuiaTransporteModule } from './modules/guia-transporte/guia-transporte.module';
import { PickingModule } from './modules/picking/picking.module';
import { ProductionOrderModule } from './modules/production-order/production-order.module';
import { GoodsReceiptModule } from './modules/goods-receipt/goods-receipt.module';
import { PesoCamionModule } from './modules/peso-camion/peso-camion.module';
import { PesoEnPieModule } from './modules/peso-en-pie/peso-en-pie.module';
import { SacrificioModule } from './modules/sacrificio/sacrificio.module';
import { OrdenBeneficioModule } from './modules/orden-beneficio/orden-beneficio.module';
import { PielesModule } from './modules/pieles/pieles.module';
import { CanalCalienteModule } from './modules/canal-caliente/canal-caliente.module';
import { CanalReceiptModule } from './modules/canal-receipt/canal-receipt.module';
import { PostaReceiptModule } from './modules/posta-receipt/posta-receipt.module';
import { ProductModule } from './modules/product/product.module';
import { ProcedenciaModule } from './modules/procedencia/procedencia.module';
import { ProveedorModule } from './modules/proveedor/proveedor.module';
import { SubproductosModule } from './modules/subproductos/subproductos.module';
import { SupplierModule } from './modules/supplier/supplier.module';
import { InventariosModule } from './modules/inventarios/inventarios.module';
import { BodegaTransferModule } from './modules/bodega-transfer/bodega-transfer.module';
import { ConservacionModule } from './modules/conservacion/conservacion.module';
import { InformesModule } from './modules/informes/informes.module';
import { HistoricoSacrificioModule } from './modules/historico-sacrificio/historico-sacrificio.module';
import { TalleresModule } from './modules/talleres/talleres.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    PrismaModule,
    AuthModule,
    PermisosModule,
    UsuariosModule,
    ClientModule,
    ClienteModule,
    ConductorModule,
    DispatchOrderModule,
    TransferOrderModule,
    InventoryOrderModule,
    ConditioningOrderModule,
    CanalDispatchOrderModule,
    GuiaTransporteModule,
    PickingModule,
    ProductionOrderModule,
    GoodsReceiptModule,
    PesoCamionModule,
    PesoEnPieModule,
    SacrificioModule,
    OrdenBeneficioModule,
    PielesModule,
    CanalCalienteModule,
    CanalReceiptModule,
    PostaReceiptModule,
    ProductModule,
    ProcedenciaModule,
    ProveedorModule,
    SubproductosModule,
    SupplierModule,
    InventariosModule,
    BodegaTransferModule,
    ConservacionModule,
    InformesModule,
    HistoricoSacrificioModule,
    TalleresModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
