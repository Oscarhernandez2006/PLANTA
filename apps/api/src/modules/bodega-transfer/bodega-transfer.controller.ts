import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthContext } from '../../common/auth/auth-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CrearMovimientoBodegaDto } from './bodega-transfer.dto';
import { BodegaTransferService } from './bodega-transfer.service';

@UseGuards(JwtAuthGuard)
@Controller('traslados-bodega')
export class BodegaTransferController {
  constructor(private readonly service: BodegaTransferService) {}

  @Get('ops')
  ops(@CurrentUser() user: AuthContext) {
    return this.service.ops(user);
  }

  @Get('clientes/:clienteId/productos')
  productosCliente(@CurrentUser() user: AuthContext, @Param('clienteId', ParseUUIDPipe) clienteId: string) {
    return this.service.productosCliente(user, clienteId);
  }

  @Get('clientes/:clienteId/productos/:productId/etiquetas')
  etiquetasProducto(
    @CurrentUser() user: AuthContext,
    @Param('clienteId', ParseUUIDPipe) clienteId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query('bodegaId', ParseUUIDPipe) bodegaId: string,
  ) {
    return this.service.etiquetasProducto(user, clienteId, productId, bodegaId);
  }

  @Get()
  historial(@CurrentUser() user: AuthContext) {
    return this.service.historial(user);
  }

  @Post()
  mover(@CurrentUser() user: AuthContext, @Body() dto: CrearMovimientoBodegaDto) {
    return this.service.mover(user, dto);
  }
}
