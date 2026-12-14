
import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ClasesRepository {
  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // ============================================================
  // CREAR CLASE INDIVIDUAL
  // ============================================================

  async crearClase(
    idGrupo: number | null,
    idTipoClase: number,
    _nombre: string,
    fecha: string,
    horaInicio: string,
    horaFin: string,
  ) {
    const result = await this.databaseService.query(
      `
      INSERT INTO clase (
        id_grupo,
        id_tipo_clase,
        fecha,
        hora_inicio,
        hora_fin,
        estado
      )
      VALUES ($1, $2, $3::date, $4::time, $5::time, 'Pendiente')
      RETURNING *
      `,
      [idGrupo, idTipoClase, fecha, horaInicio, horaFin],
    );

    return result.rows[0];
  }

  // ============================================================
  // GENERAR CLASES SEMANALES AUTOMÁTICAMENTE
  //
  // Genera las clases de los próximos 7 días.
  // Utiliza los días y horarios configurados en horario_grupo.
  // No duplica clases existentes.
  // ============================================================

  async generarClasesSemanales(
    idGrupo: number,
    desde: string,
    hasta: string,
    idTipoClase: number,
  ) {
    if (!idGrupo || idGrupo <= 0) {
      throw new BadRequestException('Grupo inválido.');
    }

    if (!desde || !hasta || desde > hasta) {
      throw new BadRequestException(
        'El rango de fechas es inválido.',
      );
    }

    if (![2, 3].includes(idTipoClase)) {
      throw new BadRequestException(
        'El tipo de clase debe ser 2 (Coreográfica) o 3 (Grupo).',
      );
    }

    const result = await this.databaseService.query(
      `
      WITH fechas AS (
        SELECT
          generate_series(
            $2::date,
            $3::date,
            INTERVAL '1 day'
          )::date AS fecha
      ),

      clases_programadas AS (
        SELECT
          $1::integer AS id_grupo,
          $4::integer AS id_tipo_clase,
          f.fecha,
          h.hora_inicio,
          h.hora_fin
        FROM fechas f
        INNER JOIN horario_grupo h
          ON h.id_grupo = $1
        WHERE
          CASE EXTRACT(ISODOW FROM f.fecha)::integer
            WHEN 1 THEN 'lunes'
            WHEN 2 THEN 'martes'
            WHEN 3 THEN 'miercoles'
            WHEN 4 THEN 'jueves'
            WHEN 5 THEN 'viernes'
            WHEN 6 THEN 'sabado'
            WHEN 7 THEN 'domingo'
          END =
          REPLACE(
            REPLACE(
              LOWER(TRIM(h.dia_semana)),
              'é',
              'e'
            ),
            'á',
            'a'
          )
      )

      INSERT INTO clase (
        id_grupo,
        id_tipo_clase,
        fecha,
        hora_inicio,
        hora_fin,
        estado
      )
      SELECT
        cp.id_grupo,
        cp.id_tipo_clase,
        cp.fecha,
        cp.hora_inicio,
        cp.hora_fin,
        'Pendiente'
      FROM clases_programadas cp
      WHERE NOT EXISTS (
        SELECT 1
        FROM clase c
        WHERE c.id_grupo = cp.id_grupo
          AND c.fecha = cp.fecha
          AND c.hora_inicio = cp.hora_inicio
      )
      RETURNING *
      `,
      [idGrupo, desde, hasta, idTipoClase],
    );

    return {
      success: true,
      mensaje: 'Generación de clases completada.',
      grupo: idGrupo,
      desde,
      hasta,
      cantidad_generada: result.rowCount ?? 0,
      clases: result.rows,
    };
  }

  // ============================================================
  // ACTUALIZAR CLASE
  // ============================================================

  async actualizarClase(
    idClase: number,
    idGrupo: number | null,
    idTipoClase: number,
    _nombre: string,
    fecha: string,
    horaInicio: string,
    horaFin: string,
  ) {
    const result = await this.databaseService.query(
      `
      UPDATE clase
      SET
        id_grupo = $2,
        id_tipo_clase = $3,
        fecha = $4::date,
        hora_inicio = $5::time,
        hora_fin = $6::time
      WHERE id_clase = $1
      RETURNING *
      `,
      [idClase, idGrupo, idTipoClase, fecha, horaInicio, horaFin],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // CANCELAR CLASE
  // ============================================================

  async cancelarClase(idClase: number) {
    const result = await this.databaseService.query(
      `
      UPDATE clase
      SET estado = 'Cancelada'
      WHERE id_clase = $1
      RETURNING *
      `,
      [idClase],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // SESIONES POR ALUMNO
  // ============================================================

  async sesionesPorAlumno(
    idAlumno: number,
    desde: string | null = null,
    hasta: string | null = null,
  ) {
    const result = await this.databaseService.query(
      `
      SELECT
        c.id_clase,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado AS estado_clase,
        tc.tipo AS tipo_clase,
        c.id_grupo,
        d.disciplina,
        g.nivel,
        r.estado AS estado_reserva
      FROM reserva r
      INNER JOIN clase c ON c.id_clase = r.id_clase
      INNER JOIN tipos_clase tc
        ON tc.id_tipo_clase = c.id_tipo_clase
      LEFT JOIN grupos g ON g.id_grupo = c.id_grupo
      LEFT JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      WHERE r.id_alumno = $1
        AND ($2::date IS NULL OR c.fecha >= $2::date)
        AND ($3::date IS NULL OR c.fecha <= $3::date)
      ORDER BY c.fecha DESC, c.hora_inicio DESC
      `,
      [idAlumno, desde, hasta],
    );

    return result.rows;
  }

  // ============================================================
  // CLASES POR PROFESOR
  // ============================================================

  async clasesPorProfesor(
    idProfesor: number,
    fecha: string | null = null,
  ) {
    const result = await this.databaseService.query(
      `
      SELECT
        c.id_clase,
        c.id_grupo,
        c.id_tipo_clase,
        tc.tipo AS tipo_clase,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado,
        g.nivel,
        d.disciplina
      FROM clase c
      INNER JOIN grupos g ON g.id_grupo = c.id_grupo
      INNER JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      INNER JOIN tipos_clase tc
        ON tc.id_tipo_clase = c.id_tipo_clase
      WHERE g.id_profesor = $1
        AND ($2::date IS NULL OR c.fecha = $2::date)
      ORDER BY c.fecha, c.hora_inicio
      `,
      [idProfesor, fecha],
    );

    return result.rows;
  }
}
