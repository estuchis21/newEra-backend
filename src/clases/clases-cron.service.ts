
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ClasesCronService {

  private readonly logger = new Logger(ClasesCronService.name);

  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // ============================================================
  // GENERAR CLASES SEMANALES
  //
  // Todos los días a las 00:05.
  // Genera las clases de los próximos 7 días.
  // Respeta el tipo de clase de cada horario.
  // ============================================================

  @Cron('5 0 * * *', {
    timeZone: 'America/Argentina/Buenos_Aires',
  })
  async generarClasesSemanales(): Promise<void> {

    this.logger.log(
      'Iniciando generación automática de clases...',
    );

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

        fechas AS (
          SELECT
            generate_series(
              f.fecha,
              f.fecha + 6,
              INTERVAL '1 day'
            )::date AS fecha
          FROM fecha_actual f
        ),

        clases_programadas AS (
          SELECT
            h.id_grupo,
            h.id_tipo_clase,
            f.fecha,
            h.hora_inicio,
            h.hora_fin
          FROM fechas f
          INNER JOIN horario_grupo h
            ON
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
          INNER JOIN grupos g
            ON g.id_grupo = h.id_grupo
          WHERE
            h.id_tipo_clase IN (2, 3)
            AND g.activo = TRUE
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
          WHERE NOT EXISTS (
            SELECT 1
            FROM clase c
            WHERE c.id_grupo = cp.id_grupo
              AND c.fecha = cp.fecha
              AND c.hora_inicio = cp.hora_inicio
          )
          RETURNING id_clase
        )

        SELECT
          COUNT(*)::integer AS cantidad_generada
        FROM clases_insertadas;
        `,
      );

      const cantidad =
        result.rows[0]?.cantidad_generada ?? 0;

      this.logger.log(
        `Generación finalizada. Clases creadas: ${cantidad}`,
      );

    } catch (error) {

      this.logger.error(
        'Error al generar las clases.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ============================================================
  // FINALIZAR CLASES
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
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
