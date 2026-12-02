import { IsNumber, IsOptional, IsPositive, IsString, Max, MaxLength } from 'class-validator';

export class EditarPiezaDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9999)
  pesoKg?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  destino?: string;
}
