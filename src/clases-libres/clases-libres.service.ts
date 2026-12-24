
import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import { ClasesLibresRepository } from './clases-libres.repository';

@Injectable()
export class ClasesLibresService {
  constructor(
    private readonly repository: ClasesLibresRepository,
  ) {}

  async obtenerDisponibles() {
    return this.repository.obtenerClasesLibresDisponibles();
  }

  async obtenerReservasAlumno(idAlumno: number) {
    this.validarId(idAlumno, 'alumno');

    return this.repository.obtenerReservasAlumno(idAlumno);
  }

  async reservar(
    idAlumno: number,
    idClase: number,
  ) {
    this.validarId(idAlumno, 'alumno');
    this.validarId(idClase, 'clase');

    return this.repository.reservarClase(
      idAlumno,
      idClase,
    );
  }

  private validarId(
    id: number,
    nombre: string,
  ) {
    if (
      !Number.isSafeInteger(id) ||
      id <= 0
    ) {
      throw new BadRequestException(
        `El ID de ${nombre} debe ser un entero positivo.`,
      );
    }
  }
}
