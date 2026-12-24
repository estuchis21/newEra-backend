
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../database/database.service';

@Injectable()
export class ClasesLibresRepository {
  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // =====================================================
  // OBTENER CLASES LIBRES DISPONIBLES
  // =====================================================

  async obtenerClasesLibresDisponibles() {
    const resultado = await this.databaseService.query(
      `
      SELECT
        c.id_clase,
        c.id_grupo,
        g.id_disciplina,
        d.disciplina,
        g.nivel,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        g.cupo_max,

        COUNT(r.id_reserva)::INTEGER AS reservas_actuales,

        (
          g.cupo_max - COUNT(r.id_reserva)
        )::INTEGER AS cupos_disponibles

      FROM public.clase c

      INNER JOIN public.grupos g
        ON g.id_grupo = c.id_grupo

      INNER JOIN public.disciplinas d
        ON d.id_disciplina = g.id_disciplina

      LEFT JOIN public.reserva r
        ON r.id_clase = c.id_clase
        AND r.estado IN ('Reservada', 'Confirmada')

      WHERE
        c.id_tipo_clase = 1
        AND c.estado = 'Pendiente'
        AND g.activo = TRUE
        AND (
          c.fecha + c.hora_inicio
        ) > CURRENT_TIMESTAMP

      GROUP BY
        c.id_clase,
        c.id_grupo,
        g.id_disciplina,
        d.disciplina,
        g.nivel,
        c.fecha,
        c.hora_inicio,
        c.hora_fin,
        g.cupo_max

      HAVING
        COUNT(r.id_reserva) < g.cupo_max

      ORDER BY
        c.fecha ASC,
        c.hora_inicio ASC
      `,
    );

    return resultado.rows;
  }

  // =====================================================
  // OBTENER RESERVAS DE UN ALUMNO
  // =====================================================

  async obtenerReservasAlumno(idAlumno: number) {
    const resultado = await this.databaseService.query(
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

        g.id_grupo,
        g.nivel,

        d.disciplina

      FROM public.reserva r

      INNER JOIN public.clase c
        ON c.id_clase = r.id_clase

      LEFT JOIN public.grupos g
        ON g.id_grupo = c.id_grupo

      LEFT JOIN public.disciplinas d
        ON d.id_disciplina = g.id_disciplina

      WHERE r.id_alumno = $1

      ORDER BY
        r.fecha_reserva DESC
      `,
      [idAlumno],
    );

    return resultado.rows;
  }

  // =====================================================
  // RESERVAR UNA CLASE LIBRE
  // =====================================================

  async reservarClase(
    idAlumno: number,
    idClase: number,
  ) {
    return this.databaseService.transaction(
      async (client) => {

        // ===============================================
        // 1. VERIFICAR Y BLOQUEAR ALUMNO
        // ===============================================

        const alumno = await client.query(
          `
          SELECT id_alumno
          FROM public.alumnos
          WHERE id_alumno = $1
          FOR UPDATE
          `,
          [idAlumno],
        );

        if (alumno.rows.length === 0) {
          throw new NotFoundException(
            'No se encontró el alumno.',
          );
        }

        // ===============================================
        // 2. VERIFICAR Y BLOQUEAR CLASE
        // ===============================================

        const clase = await client.query(
          `
          SELECT
            c.id_clase,
            c.id_grupo,
            c.id_tipo_clase,
            c.fecha,
            c.hora_inicio,
            c.hora_fin,
            c.estado,
            g.cupo_max,
            g.activo AS grupo_activo

          FROM public.clase c

          INNER JOIN public.grupos g
            ON g.id_grupo = c.id_grupo

          WHERE c.id_clase = $1

          FOR UPDATE OF c
          `,
          [idClase],
        );

        if (clase.rows.length === 0) {
          throw new NotFoundException(
            'No se encontró la clase seleccionada.',
          );
        }

        const datosClase = clase.rows[0];

        // ===============================================
        // 3. VALIDAR TIPO DE CLASE
        // ===============================================

        if (Number(datosClase.id_tipo_clase) !== 1) {
          throw new BadRequestException(
            'La clase seleccionada no es una clase libre.',
          );
        }

        // ===============================================
        // 4. VALIDAR GRUPO ACTIVO
        // ===============================================

        if (datosClase.grupo_activo !== true) {
          throw new BadRequestException(
            'El grupo de esta clase no está activo.',
          );
        }

        // ===============================================
        // 5. VALIDAR ESTADO DE LA CLASE
        // ===============================================

        if (datosClase.estado !== 'Pendiente') {
          throw new ConflictException(
            'La clase ya no está disponible para reservar.',
          );
        }

        // ===============================================
        // 6. VALIDAR FECHA Y HORA
        // ===============================================

        const fechaClase = await client.query(
          `
          SELECT
            (
              $1::DATE + $2::TIME
            ) > CURRENT_TIMESTAMP AS futura
          `,
          [
            datosClase.fecha,
            datosClase.hora_inicio,
          ],
        );

        if (!fechaClase.rows[0].futura) {
          throw new BadRequestException(
            'No podés reservar una clase que ya comenzó.',
          );
        }

        // ===============================================
        // 7. VERIFICAR SI YA EXISTE UNA RESERVA
        // ===============================================

        const reservaExistente = await client.query(
          `
          SELECT id_reserva
          FROM public.reserva
          WHERE id_alumno = $1
            AND id_clase = $2
          `,
          [idAlumno, idClase],
        );

        if (reservaExistente.rows.length > 0) {
          throw new ConflictException(
            'Ya tenés una reserva registrada para esta clase.',
          );
        }

        // ===============================================
        // 8. VERIFICAR CUPO DISPONIBLE
        // ===============================================

        const reservas = await client.query(
          `
          SELECT COUNT(*)::INTEGER AS cantidad

          FROM public.reserva

          WHERE id_clase = $1
            AND estado IN ('Reservada', 'Confirmada')
          `,
          [idClase],
        );

        const cantidadReservas = Number(
          reservas.rows[0].cantidad,
        );

        const cupoMaximo = Number(
          datosClase.cupo_max,
        );

        if (cantidadReservas >= cupoMaximo) {
          throw new ConflictException(
            'La clase ya no tiene cupos disponibles.',
          );
        }

        // ===============================================
        // 9. CALCULAR SALDO DE CRÉDITOS LIBRES
        // ===============================================

        const saldo = await client.query(
          `
          SELECT
            COALESCE(SUM(cantidad), 0)::INTEGER AS saldo

          FROM public.movimiento_credito

          WHERE id_alumno = $1
            AND id_tipo_credito = 1
          `,
          [idAlumno],
        );

        const creditosDisponibles = Number(
          saldo.rows[0].saldo,
        );

        if (creditosDisponibles < 1) {
          throw new BadRequestException(
            'No tenés créditos disponibles para reservar.',
          );
        }

        // ===============================================
        // 10. REGISTRAR CONSUMO DE UN CRÉDITO
        // ===============================================

        const movimiento = await client.query(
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
            'CONSUMO',
            $2
          )
          RETURNING id_movimiento
          `,
          [
            idAlumno,
            `Reserva de clase libre ID ${idClase}`,
          ],
        );

        const idMovimiento =
          movimiento.rows[0].id_movimiento;

        // ===============================================
        // 11. REGISTRAR RESERVA
        // ===============================================

        const nuevaReserva = await client.query(
          `
          INSERT INTO public.reserva (
            id_alumno,
            id_clase,
            id_movimiento_credito,
            estado
          )
          VALUES (
            $1,
            $2,
            $3,
            'Reservada'
          )
          RETURNING
            id_reserva,
            id_alumno,
            id_clase,
            id_movimiento_credito,
            fecha_reserva,
            estado
          `,
          [
            idAlumno,
            idClase,
            idMovimiento,
          ],
        );

        // ===============================================
        // 12. DEVOLVER SALDO ACTUALIZADO
        // ===============================================

        const nuevoSaldo = await client.query(
          `
          SELECT
            COALESCE(SUM(cantidad), 0)::INTEGER AS saldo

          FROM public.movimiento_credito

          WHERE id_alumno = $1
            AND id_tipo_credito = 1
          `,
          [idAlumno],
        );

        return {
          mensaje: 'Clase libre reservada correctamente.',
          reserva: nuevaReserva.rows[0],
          saldoDisponible: Number(
            nuevoSaldo.rows[0].saldo,
          ),
        };
      },
    );
  }
}
