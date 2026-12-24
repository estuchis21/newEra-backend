
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import {
  IsInt,
  IsPositive,
} from 'class-validator';

import { Type } from 'class-transformer';

import { ClasesLibresService } from './clases-libres.service';

class ReservarClaseDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  idClase!: number;
}

@Controller('clases-libres')
export class ClasesLibresController {
  constructor(
    private readonly service: ClasesLibresService,
  ) {}

  // GET /clases-libres/disponibles
  @Get('disponibles')
  obtenerDisponibles() {
    return this.service.obtenerDisponibles();
  }

  // GET /clases-libres/alumno/2/reservas
  @Get('alumno/:idAlumno/reservas')
  obtenerReservasAlumno(
    @Param('idAlumno', ParseIntPipe)
    idAlumno: number,
  ) {
    return this.service.obtenerReservasAlumno(
      idAlumno,
    );
  }

  // POST /clases-libres/alumno/2/reservar
  // Body: { "idClase": 444 }
  @Post('alumno/:idAlumno/reservar')
  @HttpCode(HttpStatus.OK)
  reservar(
    @Param('idAlumno', ParseIntPipe)
    idAlumno: number,

    @Body()
    dto: ReservarClaseDto,
  ) {
    return this.service.reservar(
      idAlumno,
      Number(dto.idClase),
    );
  }
}
