
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';

import { CreditosService } from './creditos.service';

import { Type } from 'class-transformer';
import { IsInt, IsPositive } from 'class-validator';

class ComprarPaqueteDto {
  @Type(() => Number)
  @IsInt({ message: 'El ID del paquete debe ser un número entero.' })
  @IsPositive({ message: 'El ID del paquete debe ser mayor que cero.' })
  idPaquete!: number;
}

@Controller('creditos')
export class CreditosController {
  constructor(
    private readonly creditosService: CreditosService,
  ) {}


  @Get('alumno/:idAlumno/compras')
  obtenerCompras(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
  ) {
    return this.creditosService.obtenerCompras(idAlumno);
  }
  @Get('paquetes-libres')
  obtenerPaquetesLibres() {
    return this.creditosService.obtenerPaquetesLibres();
  }

  @Get('alumno/:idAlumno/saldo')
  obtenerSaldo(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
  ) {
    return this.creditosService.obtenerSaldo(idAlumno);
  }

  @Post('alumno/:idAlumno/comprar')
  @HttpCode(HttpStatus.OK)
  comprarPaquete(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
    @Body() dto: ComprarPaqueteDto,
  ) {
    const idPaquete = Number(dto?.idPaquete);

    if (!Number.isSafeInteger(idPaquete) || idPaquete <= 0) {
      throw new BadRequestException(
        'El ID del paquete es inválido.',
      );
    }

    return this.creditosService.comprarPaquete(
      idAlumno,
      idPaquete,
    );
  }
}
