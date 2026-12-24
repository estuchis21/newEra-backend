import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { ClasesRepository } from './clases.repository/clases.repository';
import { DatabaseService } from '../database/database.service';
import { AdministracionService } from '../administracion/administracion.service';

interface ClaseLibreData {
  idGrupo: number;
  fecha: string;
  horaInicio: string;
  horaFin: string;
}

@Injectable()
export class ClasesService {
  constructor(
    private readonly clasesRepository: ClasesRepository,
    private readonly database: DatabaseService,
    private readonly administracionService: AdministracionService,
  ) {}

  private async verificarAdmin(idUsuario: number) {
    await this.administracionService.verificarAdministrador(
      idUsuario,
    );
  }

  private validarDatos(data: ClaseLibreData) {
    if (!Number.isInteger(data.idGrupo) || data.idGrupo <= 0) {
      throw new BadRequestException('Grupo inválido.');
    }

    if (!data.fecha || !data.horaInicio || !data.horaFin) {
      throw new BadRequestException(
        'Fecha y horarios son obligatorios.',
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.fecha)) {
      throw new BadRequestException('La fecha no es válida.');
    }

    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(data.horaInicio) ||
        !/^\d{2}:\d{2}(:\d{2})?$/.test(data.horaFin)) {
      throw new BadRequestException('El horario no es válido.');
    }

    if (data.horaInicio >= data.horaFin) {
      throw new BadRequestException(
        'La hora de inicio debe ser anterior a la finalización.',
      );
    }
  }

  async obtenerGruposActivos(idUsuario: number) {
    await this.verificarAdmin(idUsuario);

    return this.clasesRepository.obtenerGruposActivos();
  }

  async listarClasesLibresAdmin(idUsuario: number) {
    await this.verificarAdmin(idUsuario);

    return this.clasesRepository.listarClasesLibresAdmin();
  }

  async crearClaseLibre(
    idUsuario: number,
    data: ClaseLibreData,
  ) {
    await this.verificarAdmin(idUsuario);
    this.validarDatos(data);

    const grupo =
      await this.clasesRepository.obtenerGrupoActivoPorId(
        data.idGrupo,
      );

    if (!grupo) {
      throw new NotFoundException(
        'El grupo no existe o está inactivo.',
      );
    }

    const clase = await this.clasesRepository.crearClase(
      data.idGrupo,
      1,
      'Clase libre',
      data.fecha,
      data.horaInicio,
      data.horaFin,
    );

    return {
      success: true,
      mensaje: 'Clase libre creada correctamente.',
      clase,
    };
  }

  async actualizarClaseLibre(
    idUsuario: number,
    idClase: number,
    data: ClaseLibreData,
  ) {
    await this.verificarAdmin(idUsuario);
    this.validarDatos(data);

    const grupo =
      await this.clasesRepository.obtenerGrupoActivoPorId(
        data.idGrupo,
      );

    if (!grupo) {
      throw new NotFoundException(
        'El grupo no existe o está inactivo.',
      );
    }

    return this.database.transaction(async (client) => {
      const resultado =
        await this.clasesRepository.actualizarClaseLibreTransaccional(
          client,
          idClase,
          data,
        );

      return {
        success: true,
        mensaje: 'Clase libre actualizada correctamente.',
        clase: resultado,
      };
    });
  }

  async cancelarClaseLibre(
    idUsuario: number,
    idClase: number,
  ) {
    await this.verificarAdmin(idUsuario);

    return this.database.transaction(async (client) => {
      return this.clasesRepository.cancelarClaseLibreTransaccional(
        client,
        idClase,
      );
    });
  }
}