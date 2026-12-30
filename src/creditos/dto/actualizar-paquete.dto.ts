
import { Type } from 'class-transformer';

import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

export class ActualizarPaqueteDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nombre?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  id_tipo_credito?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  cantidad_creditos?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  precio?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
