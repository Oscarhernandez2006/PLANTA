import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';

export type TipoInventarioBodega = 'posta' | 'canales';

export class TipoInventarioBodegaDto {
  @IsOptional()
  @IsIn(['posta', 'canales'])
  tipo?: TipoInventarioBodega = 'posta';
}

export class ConsultaInventarioBodegaDto extends TipoInventarioBodegaDto {
  @IsOptional()
  @IsUUID()
  bodegaId?: string;
}

export class CrearMovimientoBodegaDto extends TipoInventarioBodegaDto {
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

export class CrearMovimientosBodegaDto extends TipoInventarioBodegaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CrearMovimientoBodegaDto)
  movimientos!: CrearMovimientoBodegaDto[];
}
