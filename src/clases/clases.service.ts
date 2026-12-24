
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

  private validarId(id: number, nombre: string) {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new BadRequestException(
        `${nombre} debe ser un entero positivo.`,
      );
    }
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

    if (
      !/^\d{2}:\d{2}(:\d{2})?$/.test(data.horaInicio) ||
      !/^\d{2}:\d{2}(:\d{2})?$/.test(data.horaFin)
    ) {
      throw new BadRequestException('El horario no es válido.');
    }

    if (data.horaInicio >= data.horaFin) {
      throw new BadRequestException(
        'La hora de inicio debe ser anterior a la finalización.',
      );
    }
  }

  private async obtenerAlumnoDelUsuario(idUsuario: number) {
    this.validarId(idUsuario, 'El ID del usuario');

    const alumno =
      await this.clasesRepository.obtenerIdAlumnoPorUsuario(
        idUsuario,
      );

    if (!alumno) {
      throw new NotFoundException(
        'No se encontró un alumno asociado al usuario autenticado.',
      );
    }

    return Number(alumno.id_alumno);
  }

  // ============================================================
  // ADMIN: GRUPOS
  // ============================================================

  async obtenerGruposActivos(idUsuario: number) {
    await this.verificarAdmin(idUsuario);

    return this.clasesRepository.obtenerGruposActivos();
  }

  // ============================================================
  // ADMIN: LISTAR CLASES LIBRES
  // ============================================================

  async listarClasesLibresAdmin(idUsuario: number) {
    await this.verificarAdmin(idUsuario);

    return this.clasesRepository.listarClasesLibresAdmin();
  }

  // ============================================================
  // ADMIN: CREAR CLASE LIBRE
  // ============================================================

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

  // ============================================================
  // ADMIN: ACTUALIZAR CLASE LIBRE
  // ============================================================

  async actualizarClaseLibre(
    idUsuario: number,
    idClase: number,
    data: ClaseLibreData,
  ) {
    await this.verificarAdmin(idUsuario);
    this.validarId(idClase, 'El ID de la clase');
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

  // ============================================================
  // ADMIN: CANCELAR CLASE LIBRE
  // ============================================================

  async cancelarClaseLibre(
    idUsuario: number,
    idClase: number,
  ) {
    await this.verificarAdmin(idUsuario);
    this.validarId(idClase, 'El ID de la clase');

    return this.database.transaction(async (client) => {
      return this.clasesRepository.cancelarClaseLibreTransaccional(
        client,
        idClase,
      );
    });
  }

  // ============================================================
  // ALUMNO: CLASES LIBRES DISPONIBLES
  // ============================================================

  async obtenerClasesLibresDisponibles(
    idUsuario: number,
    idAlumnoSolicitado: number,
  ) {
    this.validarId(
      idAlumnoSolicitado,
      'El ID del alumno',
    );

    const idAlumno =
      await this.obtenerAlumnoDelUsuario(idUsuario);

    if (idAlumno !== idAlumnoSolicitado) {
      throw new BadRequestException(
        'No podés consultar las clases de otro alumno.',
      );
    }

    return this.clasesRepository.listarClasesLibresDisponibles(
      idAlumno,
    );
  }

  // ============================================================
  // ALUMNO: RESERVAS DE CLASES LIBRES
  // ============================================================

  async obtenerReservasClasesLibres(
    idUsuario: number,
    idAlumnoSolicitado: number,
  ) {
    this.validarId(
      idAlumnoSolicitado,
      'El ID del alumno',
    );

    const idAlumno =
      await this.obtenerAlumnoDelUsuario(idUsuario);

    if (idAlumno !== idAlumnoSolicitado) {
      throw new BadRequestException(
        'No podés consultar las reservas de otro alumno.',
      );
    }

    return this.clasesRepository.listarReservasClasesLibres(
      idAlumno,
    );
  }

  // ============================================================
  // ALUMNO: RESERVAR CLASE LIBRE
  // ============================================================

  async reservarClaseLibre(
    idUsuario: number,
    idAlumnoSolicitado: number,
    idClase: number,
  ) {
    this.validarId(
      idAlumnoSolicitado,
      'El ID del alumno',
    );

    this.validarId(idClase, 'El ID de la clase');

    const idAlumno =
      await this.obtenerAlumnoDelUsuario(idUsuario);

    if (idAlumno !== idAlumnoSolicitado) {
      throw new BadRequestException(
        'No podés reservar clases para otro alumno.',
      );
    }

    return this.database.transaction(async (client) => {
      return this.clasesRepository.reservarClaseLibreTransaccional(
        client,
        idAlumno,
        idClase,
      );
    });
  }

  // ============================================================
  // ALUMNO: CANCELAR RESERVA Y RECUPERAR CRÉDITO
  // ============================================================

  async cancelarReservaClaseLibre(
    idUsuario: number,
    idReserva: number,
  ) {
    this.validarId(idReserva, 'El ID de la reserva');

    const idAlumno =
      await this.obtenerAlumnoDelUsuario(idUsuario);

    return this.database.transaction(async (client) => {
      return this.clasesRepository.cancelarReservaLibreTransaccional(
        client,
        idAlumno,
        idReserva,
      );
    });
  }
}
