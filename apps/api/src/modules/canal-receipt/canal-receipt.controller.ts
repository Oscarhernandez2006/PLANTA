import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthContext } from '../../common/auth/auth-context';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateCanalReceiptDto } from './dto/create-canal-receipt.dto';
import {
  CerrarReciboDto,
  CreateCanalReceiptItemDto,
  PinSupervisorDto,
  ReimpresionReciboDto,
} from './dto/create-canal-receipt-item.dto';
import { QueryCanalReceiptDto } from './dto/query-canal-receipt.dto';
import { ImportarDespachoExternoDto } from './dto/importar-despacho.dto';
import { CanalReceiptService } from './canal-receipt.service';
import { RequiereAccion } from '../../common/auth/acciones';

@UseGuards(JwtAuthGuard)
@Controller('canal-receipts')
export class CanalReceiptController {
  constructor(private readonly service: CanalReceiptService) {}

  @Get('next-number')
  nextNumber(@CurrentUser() user: AuthContext) {
    return this.service.nextNumber(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthContext,
    @Body() dto: CreateCanalReceiptDto,
  ) {
    return this.service.create(user, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthContext,
    @Query() query: QueryCanalReceiptDto,
  ) {
    return this.service.findAll(user, query);
  }

  @RequiereAccion('/recibo-de-canales', 'eliminar')
  @Delete('items/:itemId')
  deleteItem(
    @CurrentUser() user: AuthContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: PinSupervisorDto,
  ) {
    return this.service.deleteItem(user, itemId, dto.pin);
  }

  @Post('items/:itemId/reimpresion')
  reimpresion(
    @CurrentUser() user: AuthContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: ReimpresionReciboDto,
  ) {
    return this.service.registrarReimpresion(user, itemId, dto.estacion);
  }

  @Get(':id/destino')
  destino(@CurrentUser() user: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.destino(user, id);
  }

  @Get('documentos/:docId/pdf')
  async documentoPdf(@CurrentUser() user: AuthContext, @Param('docId', ParseUUIDPipe) docId: string) {
    const d = await this.service.documentoPdf(user, docId);
    return new StreamableFile(d.pdf, { type: 'application/pdf', disposition: `inline; filename="${d.nombre}"` });
  }

  @RequiereAccion('/recibo-de-canales', 'eliminar')
  @Delete('documentos/:docId')
  eliminarDocumento(
    @CurrentUser() user: AuthContext,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Body() dto: PinSupervisorDto,
  ) {
    return this.service.eliminarDocumento(user, docId, dto.pin);
  }

  @Get(':id/documentos')
  documentos(@CurrentUser() user: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.documentos(user, id);
  }

  @Post(':id/despacho-externo')
  importarDespacho(
    @CurrentUser() user: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportarDespachoExternoDto,
  ) {
    return this.service.importarDespacho(user, id, dto);
  }

  @RequiereAccion('/recibo-de-canales', 'cerrar')
  @Patch(':id/cerrar')
  cerrar(
    @CurrentUser() user: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CerrarReciboDto,
  ) {
    return this.service.cerrar(user, id, dto.pin, dto.bodegaId);
  }

  @Get(':id/items')
  items(
    @CurrentUser() user: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.items(user, id);
  }

  @Post(':id/items')
  addItem(
    @CurrentUser() user: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCanalReceiptItemDto,
  ) {
    return this.service.addItem(user, id, dto);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.findOne(user, id);
  }
}
