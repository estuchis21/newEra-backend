
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../database/database.service';

@Injectable()
export class ClasesLibresRepository {
  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // Clases libres futuras con cupos disponibles.
  async obtenerDisponibles() {
    const result = await this.databaseService.query(
      `
      SELECT
        c.id_clase,
        c.id_grupo,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado,
        d.disciplina,
        g.nivel,
        g.cupo_max,
        COUNT(r.id_reserva)::integer AS reservas_activas,
        (
          g.cupo_max - COUNT(r.id_reserva)
        )::integer AS cupos_disponibles
      FROM public.clase c
      INNER JOIN public.grupos g
        ON g.id_grupo = c.id_grupo
      INNER JOIN public.disciplinas d
        ON d.id_disciplina = g.id_disciplina
      LEFT JOIN public.reserva r
        ON r.id_clase = c.id_clase
       AND r.estado = 'Activa'
      WHERE c.id_tipo_clase = 1
        AND c.estado = 'Pendiente'
        AND c.fecha >= CURRENT_DATE
        AND g.activo = TRUE
      GROUP BY
        c.id_clase,
        c.id_grupo,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        c.estado,
        d.disciplina,
        g.nivel,
        g.cupo_max
      HAVING COUNT(r.id_reserva) < g.cupo_max
      ORDER BY
        c.fecha ASC,
        c.hora_inicio ASC
      `,
    );

    return result.rows;
  }

  // Reservas del alumno.
  async obtenerReservasAlumno(idAlumno: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        r.id_reserva,
        r.id_alumno,
        r.id_clase,
        r.id_movimiento_credito,
        r.fecha_reserva,
        r.estado,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        d.disciplina,
        g.nivel
      FROM public.reserva r
      INNER JOIN public.clase c
        ON c.id_clase = r.id_clase
      INNER JOIN public.grupos g
        ON g.id_grupo = c.id_grupo
      INNER JOIN public.disciplinas d
        ON d.id_disciplina = g.id_disciplina
      WHERE r.id_alumno = $1
      ORDER BY
        c.fecha DESC,
        c.hora_inicio DESC
      `,
      [idAlumno],
    );

    return result.rows;
  }

  // Reservar una clase y descontar un crédito.
  async reservar(
    idAlumno: number,
    idClase: number,
  ) {
    return this.databaseService.transaction(async (client) => {
      // Serializa las reservas del mismo alumno.
      const alumnoResult = await client.query(
        `
        SELECT id_alumno
        FROM public.alumnos
        WHERE id_alumno = $1
        FOR UPDATE
        `,
        [idAlumno],
      );

      if (alumnoResult.rows.length === 0) {
        throw new NotFoundException(
          'El alumno no existe.',
        );
      }

      // Bloquea la clase para evitar sobrecupos.
      const claseResult = await client.query(
        `
        SELECT
          c.id_clase,
          c.id_grupo,
          c.fecha,
          c.hora_inicio,
          c.hora_fin,
          c.estado,
          c.id_tipo_clase,
          g.cupo_max,
          g.activo,
          d.disciplina
        FROM public.clase c
        INNER JOIN public.grupos g
          ON g.id_grupo = c.id_grupo
        INNER JOIN public.disciplinas d
          ON d.id_disciplina = g.id_disciplina
        WHERE c.id_clase = $1
        FOR UPDATE OF c
        `,
        [idClase],
      );

      const clase = claseResult.rows[0];

      if (!clase) {
        throw new NotFoundException(
          'La clase seleccionada no existe.',
        );
      }

      if (Number(clase.id_tipo_clase) !== 1) {
        throw new BadRequestException(
          'Solamente se pueden reservar clases libres.',
        );
      }

      if (!clase.activo) {
        throw new ConflictException(
          'El grupo de esta clase no está activo.',
        );
      }

      if (clase.estado !== 'Pendiente') {
        throw new ConflictException(
          'Esta clase ya no está disponible.',
        );
      }

      // Verifica que la clase todavía sea futura.
      const fechaResult = await client.query(
        `
        SELECT
          (
            ($1::date + $2::time) >
            CURRENT_TIMESTAMP
          ) AS es_futura
        `,
        [clase.fecha, clase.hora_inicio],
      );

      if (!fechaResult.rows[0]?.es_futura) {
        throw new ConflictException(
          'No se pueden reservar clases que ya comenzaron.',
        );
      }

      // Evita una segunda reserva activa.
      const duplicada = await client.query(
        `
        SELECT id_reserva
        FROM public.reserva
        WHERE id_alumno = $1
          AND id_clase = $2
          AND estado = 'Activa'
        LIMIT 1
        `,
        [idAlumno, idClase],
      );

      if (duplicada.rows.length > 0) {
        throw new ConflictException(
          'Ya tenés una reserva activa para esta clase.',
        );
      }

      // Verifica cupo.
      const reservasResult = await client.query(
        `
        SELECT COUNT(*)::integer AS cantidad
        FROM public.reserva
        WHERE id_clase = $1
          AND estado = 'Activa'
        `,
        [idClase],
      );

      const reservasActivas = Number(
        reservasResult.rows[0].cantidad,
      );

      if (reservasActivas >= Number(clase.cupo_max)) {
        throw new ConflictException(
          'La clase ya no tiene cupos disponibles.',
        );
      }

      // Calcula el saldo de créditos libres.
      const saldoResult = await client.query(
        `
        SELECT
          COALESCE(SUM(cantidad), 0)::integer AS saldo
        FROM public.movimiento_credito
        WHERE id_alumno = $1
          AND id_tipo_credito = 1
        `,
        [idAlumno],
      );

      const saldo = Number(saldoResult.rows[0].saldo);

      if (saldo <= 0) {
        throw new BadRequestException(
          'No tenés créditos libres disponibles.',
        );
      }

      // Registra el descuento de un crédito.
      const movimientoResult = await client.query(
        `
        INSERT INTO public.movimiento_credito (
          id_alumno,
          id_tipo_credito,
          cantidad,
          tipo,
          descripcion
        )
        VALUES (
          $1,
          1,
          -1,
          'RESERVA',
          $2
        )
        RETURNING id_movimiento
        `,
        [
          idAlumno,
          `Reserva de clase libre ${idClase}`,
        ],
      );

      const idMovimiento =
        movimientoResult.rows[0].id_movimiento;

      // Crea la reserva vinculada al movimiento.
      const reservaResult = await client.query(
        `
        INSERT INTO public.reserva (
          id_alumno,
          id_clase,
          id_movimiento_credito,
          fecha_reserva,
          estado
        )
        VALUES (
          $1,
          $2,
          $3,
          CURRENT_TIMESTAMP,
          'Activa'
        )
        RETURNING *
        `,
        [
          idAlumno,
          idClase,
          idMovimiento,
        ],
      );

      return {
        mensaje: 'Reserva realizada correctamente.',
        reserva: reservaResult.rows[0],
        idMovimiento,
        saldoRestante: saldo - 1,
      };
    });
  }
}
