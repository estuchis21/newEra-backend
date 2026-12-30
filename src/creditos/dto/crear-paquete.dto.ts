
import { Type } from 'class-transformer';

import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

export class CrearPaqueteDto {
  @IsString()
  @MaxLength(100)
  nombre!: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  id_tipo_credito!: number;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  cantidad_creditos!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  precio!: number;

  @IsBoolean()
  activo: boolean = true;
}
