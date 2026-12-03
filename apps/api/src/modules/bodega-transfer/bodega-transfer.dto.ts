import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CrearMovimientoBodegaDto {
  @IsOptional()
  @IsUUID()
  productionOrderId?: string;

  @IsUUID()
  origenBodegaId!: string;

  @IsUUID()
  destinoBodegaId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Selecciona al menos una etiqueta.' })
  @ArrayMaxSize(5000)
  @IsUUID('all', { each: true })
  etiquetaIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observaciones?: string;
}
