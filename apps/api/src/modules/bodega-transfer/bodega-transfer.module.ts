import { Module } from '@nestjs/common';
import { BodegaTransferController } from './bodega-transfer.controller';
import { BodegaTransferService } from './bodega-transfer.service';
import { CanalesBodegaService } from './canales-bodega.service';

@Module({
  controllers: [BodegaTransferController],
  providers: [BodegaTransferService, CanalesBodegaService],
})
export class BodegaTransferModule {}
