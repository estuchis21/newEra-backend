import {
  Injectable,
  BadRequestException,
  NotFoundException,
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
  // GRUPOS ACTIVOS
  // ============================================================

  async obtenerGruposActivos() {
    const result = await this.databaseService.query(
      `
      SELECT
        g.id_grupo,
        g.id_disciplina,
        d.disciplina,
        g.nivel,
        g.cupo_max
      FROM grupos g
      INNER JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      WHERE g.activo = TRUE
      ORDER BY d.disciplina, g.nivel
      `,
    );

    return result.rows;
  }

  async obtenerGrupoActivoPorId(idGrupo: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        g.id_grupo,
        g.id_disciplina,
        d.disciplina,
        g.nivel,
        g.cupo_max
      FROM grupos g
      INNER JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina
      WHERE g.id_grupo = $1
        AND g.activo = TRUE
      LIMIT 1
      `,
      [idGrupo],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // LISTAR CLASES LIBRES
  // ============================================================

  async listarClasesLibresAdmin() {
    const result = await this.databaseService.query(
      `
      SELECT
        c.id_clase,
        c.id_grupo,
        c.id_tipo_clase,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado,
        g.nivel,
        g.cupo_max,
        d.disciplina,

        COUNT(r.id_reserva)::integer AS reservas

      FROM clase c

      INNER JOIN grupos g
        ON g.id_grupo = c.id_grupo

      INNER JOIN disciplinas d
        ON d.id_disciplina = g.id_disciplina

      LEFT JOIN reserva r
        ON r.id_clase = c.id_clase
        AND r.estado IN ('Reservada', 'Confirmada')

      WHERE c.id_tipo_clase = 1

      GROUP BY
        c.id_clase,
        c.id_grupo,
        c.id_tipo_clase,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado,
        g.nivel,
        g.cupo_max,
        d.disciplina

      ORDER BY c.fecha DESC, c.hora_inicio DESC
      `,
    );

    return result.rows;
  }

  // ============================================================
  // OBTENER CLASE POR ID
  // ============================================================

  async obtenerClasePorId(idClase: number) {
    const result = await this.databaseService.query(
      `
      SELECT *
      FROM clase
      WHERE id_clase = $1
      `,
      [idClase],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // ACTUALIZAR CLASE LIBRE CON BLOQUEO
  // ============================================================

  async actualizarClaseLibreTransaccional(
    client: any,
    idClase: number,
    data: {
      idGrupo: number;
      fecha: string;
      horaInicio: string;
      horaFin: string;
    },
  ) {
    const claseResult = await client.query(
      `
      SELECT *
      FROM clase
      WHERE id_clase = $1
      FOR UPDATE
      `,
      [idClase],
    );

    const clase = claseResult.rows[0];

    if (!clase) {
      throw new NotFoundException('La clase no existe.');
    }

    if (Number(clase.id_tipo_clase) !== 1) {
      throw new BadRequestException(
        'La clase indicada no es una clase libre.',
      );
    }

    if (
      clase.estado === 'Cancelada' ||
      clase.estado === 'Realizada'
    ) {
      throw new BadRequestException(
        'No se puede modificar una clase cancelada o realizada.',
      );
    }

    const reservasResult = await client.query(
      `
      SELECT COUNT(*)::integer AS cantidad
      FROM reserva
      WHERE id_clase = $1
        AND estado IN ('Reservada', 'Confirmada')
      `,
      [idClase],
    );

    const cantidadReservas = Number(
      reservasResult.rows[0]?.cantidad ?? 0,
    );

    if (cantidadReservas > 0) {
      throw new BadRequestException(
        'No se puede modificar una clase que tiene alumnos reservados. Cancelá la clase para devolver sus créditos y luego creá una nueva.',
      );
    }

    const result = await client.query(
      `
      UPDATE clase
      SET
        id_grupo = $2,
        fecha = $3::date,
        hora_inicio = $4::time,
        hora_fin = $5::time
      WHERE id_clase = $1
      RETURNING *
      `,
      [
        idClase,
        data.idGrupo,
        data.fecha,
        data.horaInicio,
        data.horaFin,
      ],
    );

    return result.rows[0];
  }

  // ============================================================
  // CANCELAR CLASE LIBRE Y DEVOLVER CRÉDITOS
  // ============================================================

  async cancelarClaseLibreTransaccional(
    client: any,
    idClase: number,
  ) {
    // ----------------------------------------------------------
    // 1. Bloquear la clase para impedir cancelaciones simultáneas.
    // ----------------------------------------------------------

    const claseResult = await client.query(
      `
      SELECT *
      FROM clase
      WHERE id_clase = $1
      FOR UPDATE
      `,
      [idClase],
    );

    const clase = claseResult.rows[0];

    if (!clase) {
      throw new NotFoundException('La clase no existe.');
    }

    if (Number(clase.id_tipo_clase) !== 1) {
      throw new BadRequestException(
        'La clase indicada no es una clase libre.',
      );
    }

    if (clase.estado === 'Realizada') {
      throw new BadRequestException(
        'No se puede cancelar una clase realizada.',
      );
    }

    if (clase.estado === 'Cancelada') {
      throw new BadRequestException(
        'La clase ya se encuentra cancelada.',
      );
    }

    // ----------------------------------------------------------
    // 2. Obtener las reservas activas y bloquearlas.
    // ----------------------------------------------------------

    const reservasResult = await client.query(
      `
      SELECT
        r.id_reserva,
        r.id_alumno,
        r.id_movimiento_credito,
        r.estado AS estado_reserva,

        mc.id_movimiento,
        mc.id_tipo_credito,
        mc.id_compra,
        mc.id_cuota,
        mc.cantidad,
        mc.tipo AS tipo_movimiento

      FROM reserva r

      LEFT JOIN movimiento_credito mc
        ON mc.id_movimiento = r.id_movimiento_credito

      WHERE r.id_clase = $1
        AND r.estado IN ('Reservada', 'Confirmada')

      ORDER BY r.id_reserva

      FOR UPDATE OF r
      `,
      [idClase],
    );

    let cantidadDevoluciones = 0;

    // ----------------------------------------------------------
    // 3. Devolver el crédito consumido por cada reserva.
    // ----------------------------------------------------------

    for (const reserva of reservasResult.rows) {
      if (
        !reserva.id_movimiento_credito ||
        !reserva.id_movimiento
      ) {
        throw new BadRequestException(
          `La reserva ${reserva.id_reserva} no tiene un movimiento de consumo asociado. No se realizó ninguna devolución.`,
        );
      }

      if (
        reserva.tipo_movimiento !== 'CONSUMO' ||
        Number(reserva.cantidad) >= 0
      ) {
        throw new BadRequestException(
          `El movimiento de la reserva ${reserva.id_reserva} no es un consumo válido.`,
        );
      }

      const cantidad = Math.abs(
        Number(reserva.cantidad),
      );

      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        throw new BadRequestException(
          `Cantidad de crédito inválida en la reserva ${reserva.id_reserva}.`,
        );
      }

      await client.query(
        `
        INSERT INTO movimiento_credito (
          id_alumno,
          id_tipo_credito,
          id_compra,
          cantidad,
          tipo,
          fecha,
          descripcion,
          id_cuota
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          'DEVOLUCION',
          CURRENT_TIMESTAMP,
          $5,
          $6
        )
        `,
        [
          reserva.id_alumno,
          reserva.id_tipo_credito,
          reserva.id_compra,
          cantidad,
          `Devolución por cancelación de clase ${idClase}, reserva ${reserva.id_reserva}`,
          reserva.id_cuota,
        ],
      );

      // --------------------------------------------------------
      // 4. Marcar la reserva como cancelada.
      // --------------------------------------------------------

      await client.query(
        `
        UPDATE reserva
        SET estado = 'Cancelada'
        WHERE id_reserva = $1
        `,
        [reserva.id_reserva],
      );

      cantidadDevoluciones++;
    }

    // ----------------------------------------------------------
    // 5. Cancelar la clase.
    // ----------------------------------------------------------

    const claseActualizada = await client.query(
      `
      UPDATE clase
      SET estado = 'Cancelada'
      WHERE id_clase = $1
      RETURNING *
      `,
      [idClase],
    );

    return {
      success: true,
      mensaje: 'Clase cancelada correctamente.',
      clase: claseActualizada.rows[0],
      reservas_canceladas: cantidadDevoluciones,
      creditos_devueltos: cantidadDevoluciones,
    };
  }

  // ============================================================
  // GENERAR CLASES SEMANALES AUTOMÁTICAMENTE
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
  // ACTUALIZAR CLASE GENERAL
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
  // CANCELAR CLASE GENERAL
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
      INNER JOIN clase c
        ON c.id_clase = r.id_clase
      INNER JOIN tipos_clase tc
        ON tc.id_tipo_clase = c.id_tipo_clase
      LEFT JOIN grupos g
        ON g.id_grupo = c.id_grupo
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
      INNER JOIN grupos g
        ON g.id_grupo = c.id_grupo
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