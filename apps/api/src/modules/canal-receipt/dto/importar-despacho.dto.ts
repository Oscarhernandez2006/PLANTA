import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Una fila (canal o media canal) del Excel del despacho externo. */
export class FilaDespachoExternoDto {
  @IsString()
  @IsNotEmpty({ message: 'Hay una fila sin barcode.' })
  @MaxLength(60)
  barcode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  orden?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  identificacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  producto?: string;

  @IsOptional()
  @IsDateString()
  fechaBeneficio?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive({ message: 'Hay una canal sin peso en el Excel.' })
  @Max(2000)
  pesoKg!: number;
}

export class ImportarDespachoExternoDto {
  @IsInt()
  @Min(1, { message: 'La cava debe estar entre 1 y 5.' })
  @Max(5, { message: 'La cava debe estar entre 1 y 5.' })
  cava!: number;

  @IsUUID()
  bodegaId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  numeroDespacho?: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[^\\/:*?"<>|]+$/, { message: 'Nombre de archivo no válido.' })
  @MaxLength(200)
  nombreArchivo!: string;

  @IsString()
  @Matches(BASE64, { message: 'La vista previa en PDF no es válida.' })
  pdfBase64!: string;

  @IsOptional()
  @IsString()
  @Matches(BASE64, { message: 'El Excel no es válido.' })
  excelBase64?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'El Excel no trae canales.' })
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => FilaDespachoExternoDto)
  filas!: FilaDespachoExternoDto[];
}
