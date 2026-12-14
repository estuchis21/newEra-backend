
import {
  Injectable,
  Logger,
} from '@nestjs/common';

import {
  Cron,
} from '@nestjs/schedule';

import { DatabaseService } from '../database/database.service';

@Injectable()
export class ClasesCronService {

  private readonly logger = new Logger(
    ClasesCronService.name,
  );

  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // ============================================================
  // GENERAR CLASES DEL DÍA AUTOMÁTICAMENTE
  //
  // Se ejecuta cada minuto.
  // Crea las clases correspondientes al día actual.
  // Respeta los horarios y tipos configurados.
  // No genera duplicados.
  // ============================================================

  @Cron('* * * * *', {
    timeZone: 'America/Argentina/Buenos_Aires',
  })
  async generarClasesDelDia(): Promise<void> {

    try {

      const result = await this.databaseService.query(
        `
        WITH fecha_actual AS (
          SELECT
            (
              CURRENT_TIMESTAMP AT TIME ZONE
              'America/Argentina/Buenos_Aires'
            )::date AS fecha
        ),

        clases_programadas AS (
          SELECT
            h.id_grupo,
            h.id_tipo_clase,
            f.fecha,
            h.hora_inicio,
            h.hora_fin
          FROM horario_grupo h
          CROSS JOIN fecha_actual f

          INNER JOIN grupos g
            ON g.id_grupo = h.id_grupo

          WHERE
            g.activo = TRUE

            AND h.id_tipo_clase IN (2, 3)

            AND CASE
              EXTRACT(ISODOW FROM f.fecha)::integer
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
        ),

        clases_insertadas AS (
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

          ON CONFLICT (
            id_grupo,
            fecha,
            hora_inicio
          )
          WHERE id_grupo IS NOT NULL
          DO NOTHING

          RETURNING id_clase
        )

        SELECT
          COUNT(*)::integer AS cantidad_generada
        FROM clases_insertadas;
        `,
      );

      const cantidad =
        Number(result.rows[0]?.cantidad_generada ?? 0);

      if (cantidad > 0) {

        this.logger.log(
          `Se generaron ${cantidad} clases automáticamente.`,
        );

      }

    } catch (error) {

      this.logger.error(
        'Error al generar las clases del día.',
        error instanceof Error
          ? error.stack
          : String(error),
      );

    }
  }

  // ============================================================
  // FINALIZAR CLASES AUTOMÁTICAMENTE
  //
  // Se ejecuta cada minuto.
  // Las clases pasan a Realizada cuando termina su horario.
  // ============================================================

  @Cron('* * * * *', {
    timeZone: 'America/Argentina/Buenos_Aires',
  })
  async finalizarClases(): Promise<void> {

    try {

      await this.databaseService.query(
        'CALL finalizar_clases()',
      );

    } catch (error) {

      this.logger.error(
        'Error al finalizar las clases.',
        error instanceof Error
          ? error.stack
          : String(error),
      );

    }
  }
}
