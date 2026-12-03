import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthContext } from '../../common/auth/auth-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConsultaInventarioBodegaDto, CrearMovimientoBodegaDto, CrearMovimientosBodegaDto, TipoInventarioBodegaDto } from './bodega-transfer.dto';
import { BodegaTransferService } from './bodega-transfer.service';

@UseGuards(JwtAuthGuard)
@Controller('traslados-bodega')
export class BodegaTransferController {
  constructor(private readonly service: BodegaTransferService) {}

  @Get('ops')
  ops(@CurrentUser() user: AuthContext, @Query() query: TipoInventarioBodegaDto) {
    return this.service.ops(user, query.tipo);
  }

  @Get('clientes/:clienteId/productos')
  productosCliente(@CurrentUser() user: AuthContext, @Param('clienteId', ParseUUIDPipe) clienteId: string, @Query() query: TipoInventarioBodegaDto) {
    return this.service.productosCliente(user, clienteId, query.tipo);
  }

  @Get('clientes/:clienteId/productos/:productId/etiquetas')
  etiquetasProducto(
    @CurrentUser() user: AuthContext,
    @Param('clienteId', ParseUUIDPipe) clienteId: string,
    @Param('productId') productId: string,
    @Query() query: ConsultaInventarioBodegaDto,
  ) {
    if (query.tipo !== 'canales' && !isUUID(productId)) throw new BadRequestException('El producto debe ser un UUID válido.');
    return this.service.etiquetasProducto(user, clienteId, productId, query.bodegaId, query.tipo);
  }

  @Get('clientes/:clienteId/etiquetas')
  etiquetasCliente(
    @CurrentUser() user: AuthContext,
    @Param('clienteId', ParseUUIDPipe) clienteId: string,
    @Query() query: ConsultaInventarioBodegaDto,
  ) {
    return this.service.etiquetasProducto(user, clienteId, undefined, query.bodegaId, query.tipo);
  }

  @Get()
  historial(@CurrentUser() user: AuthContext, @Query() query: TipoInventarioBodegaDto) {
    return this.service.historial(user, query.tipo);
  }

  @Get(':id')
  detalle(@CurrentUser() user: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query() query: TipoInventarioBodegaDto) {
    return this.service.detalle(user, id, query.tipo);
  }

  @Post()
  mover(@CurrentUser() user: AuthContext, @Body() dto: CrearMovimientoBodegaDto) {
    return this.service.mover(user, dto);
  }

  @Post('lote')
  moverLote(@CurrentUser() user: AuthContext, @Body() dto: CrearMovimientosBodegaDto) {
    return this.service.moverLote(user, dto.movimientos, dto.tipo);
  }
}
