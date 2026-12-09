
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

@Injectable()
export class AsistenciasRepository {
  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // ============================================================
  // CONSULTAR ASISTENCIAS DE UN ALUMNO
  // ============================================================

  async verAsistencias(idAlumno: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        a.id_asistencia,
        a.id_alumno,
        a.id_clase,
        a.estado,
        a.observaciones,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.id_grupo,
        tc.tipo AS tipo_clase,
        d.disciplina,
        g.nivel
      FROM asistencia a
      INNER JOIN clase c
        ON c.id_clase = a.id_clase
      INNER JOIN tipos_clase tc
        ON tc.id_tipo_clase = c.id_tipo_clase
      LEFT JOIN grupos g
        ON g.id_grupo = c.id_grupo
      LEFT JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      WHERE a.id_alumno = $1
      ORDER BY c.fecha DESC, c.hora_inicio DESC
      `,
      [idAlumno],
    );

    return result.rows;
  }

  // ============================================================
  // CONSULTAR ASISTENCIA DE UN ALUMNO EN UNA CLASE
  // ============================================================

  async verAsistenciaAlumnoClase(
    idAlumno: number,
    idClase: number,
  ) {
    const result = await this.databaseService.query(
      `
      SELECT
        a.id_asistencia,
        a.id_alumno,
        a.id_clase,
        a.estado,
        a.observaciones,
        c.fecha,
        c.hora_inicio,
        c.hora_fin
      FROM asistencia a
      INNER JOIN clase c
        ON c.id_clase = a.id_clase
      WHERE a.id_alumno = $1
        AND a.id_clase = $2
      LIMIT 1
      `,
      [idAlumno, idClase],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // BUSCAR ASISTENCIA
  // ============================================================

  async buscarAsistencia(
    idAlumno: number,
    idClase: number,
  ) {
    const result = await this.databaseService.query(
      `
      SELECT *
      FROM asistencia
      WHERE id_alumno = $1
        AND id_clase = $2
      LIMIT 1
      `,
      [idAlumno, idClase],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // REGISTRAR O ACTUALIZAR ASISTENCIA
  // ============================================================

  async registrarAsistencia(
    idAlumno: number,
    idClase: number,
    estado: string,
    observaciones = '',
  ) {
    if (!['presente', 'ausente'].includes(estado)) {
      throw new BadRequestException(
        'El estado debe ser presente o ausente.',
      );
    }

    try {
      const result = await this.databaseService.query(
        `
        INSERT INTO asistencia (
          id_alumno,
          id_clase,
          estado,
          observaciones
        )
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id_alumno, id_clase)
        DO UPDATE SET
          estado = EXCLUDED.estado,
          observaciones = EXCLUDED.observaciones
        RETURNING
          id_asistencia,
          id_alumno,
          id_clase,
          estado,
          observaciones
        `,
        [
          idAlumno,
          idClase,
          estado,
          observaciones || null,
        ],
      );

      return {
        success: true,
        mensaje: 'Asistencia registrada o actualizada correctamente.',
        ...result.rows[0],
      };
    } catch (error: any) {
      if (error?.code === '23503') {
        throw new NotFoundException(
          'El alumno o la clase indicada no existe.',
        );
      }

      throw error;
    }
  }

  // ============================================================
  // REGISTRAR ASISTENCIA CON RUTINA ANTERIOR
  // ============================================================

  async registrarAsistenciaConRutinaAnterior(
    idAlumno: number,
    idClase: number,
    estado: string,
    observaciones = '',
  ) {
    return this.registrarAsistencia(
      idAlumno,
      idClase,
      estado,
      observaciones,
    );
  }

  // ============================================================
  // ASISTENCIAS POR GRUPO Y PROFESOR
  // ============================================================

  async obtenerAsistenciasPorGrupoYProfesor(
    idGrupo: number,
    idProfesor: number,
  ) {
    const result = await this.databaseService.query(
      `
      SELECT
        a.id_asistencia,
        a.id_alumno,
        a.id_clase,
        a.estado,
        a.observaciones,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.id_grupo,
        tc.tipo AS tipo_clase,
        d.disciplina,
        g.nivel,
        u.nombre,
        u.apellido
      FROM asistencia a
      INNER JOIN clase c
        ON c.id_clase = a.id_clase
      INNER JOIN grupos g
        ON g.id_grupo = c.id_grupo
      INNER JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      INNER JOIN tipos_clase tc
        ON tc.id_tipo_clase = c.id_tipo_clase
      INNER JOIN alumnos al
        ON al.id_alumno = a.id_alumno
      INNER JOIN users u
        ON u.id_usuario = al.id_usuario
      WHERE c.id_grupo = $1
        AND g.id_profesor = $2
      ORDER BY
        c.fecha DESC,
        c.hora_inicio,
        u.apellido,
        u.nombre
      `,
      [idGrupo, idProfesor],
    );

    return result.rows;
  }

  // ============================================================
  // ASISTENCIAS DE TODOS LOS ALUMNOS DE UNA CLASE
  // ============================================================

  async obtenerAsistenciasPorClase(idClase: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        al.id_alumno,
        u.id_usuario,
        u.nombre,
        u.apellido,
        a.id_asistencia,
        a.id_clase,
        a.estado,
        a.observaciones,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        CASE
          WHEN a.id_asistencia IS NULL THEN FALSE
          ELSE TRUE
        END AS registrada
      FROM clase c
      INNER JOIN inscripciones i
        ON i.id_grupo = c.id_grupo
      INNER JOIN alumnos al
        ON al.id_alumno = i.id_alumno
      INNER JOIN users u
        ON u.id_usuario = al.id_usuario
      LEFT JOIN asistencia a
        ON a.id_alumno = al.id_alumno
        AND a.id_clase = c.id_clase
      WHERE c.id_clase = $1
        AND i.estado = 'Activa'
      ORDER BY u.apellido, u.nombre
      `,
      [idClase],
    );

    return result.rows;
  }

  // ============================================================
  // ELIMINAR ASISTENCIA
  // ============================================================

  async eliminarAsistencia(
    idAlumno: number,
    idClase: number,
  ) {
    const result = await this.databaseService.query(
      `
      DELETE FROM asistencia
      WHERE id_alumno = $1
        AND id_clase = $2
      RETURNING id_asistencia
      `,
      [idAlumno, idClase],
    );

    return {
      success: (result.rowCount ?? 0) > 0,
      mensaje:
        (result.rowCount ?? 0) > 0
          ? 'Asistencia eliminada correctamente.'
          : 'No se encontró la asistencia.',
    };
  }
}
