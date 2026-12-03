import { Module } from '@nestjs/common';
import { BodegaTransferController } from './bodega-transfer.controller';
import { BodegaTransferService } from './bodega-transfer.service';

@Module({
  controllers: [BodegaTransferController],
  providers: [BodegaTransferService],
})
export class BodegaTransferModule {}
