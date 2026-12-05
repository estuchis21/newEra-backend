
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../../database/database.service';

export interface CuotaParaPago {
  id_cuota: number;
  monto: number | string;
  estado: string;
  email: string | null;
  nombre: string | null;
  apellido: string | null;
}

@Injectable()
export class PagosRepository {
  private readonly ID_TIPO_CREDITO_CUOTA = 2;
  private readonly VALOR_POR_CREDITO = 2500;

  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  // ============================================================
  // OBTENER CUOTA
  // ============================================================

  async obtenerCuota(
    idCuota: number,
  ): Promise<CuotaParaPago | null> {
    const result = await this.databaseService.query(
      `
      SELECT
        c.id_cuota,
        c.monto,
        c.estado,
        u.email,
        u.nombre,
        u.apellido
      FROM public.cuota c
      INNER JOIN public.alumnos a
        ON a.id_alumno = c.id_alumno
      INNER JOIN public.users u
        ON u.id_usuario = a.id_usuario
      WHERE c.id_cuota = $1
      LIMIT 1;
      `,
      [idCuota],
    );

    return result.rows[0] ?? null;
  }

  // ============================================================
  // VERIFICAR SI EXISTE UN PAGO DE MERCADO PAGO
  // ============================================================

  async existePagoMercadoPago(
    idMercadoPago: number | string,
  ): Promise<boolean> {
    const result = await this.databaseService.query(
      `
      SELECT EXISTS (
        SELECT 1
        FROM public.pago
        WHERE id_mercado_pago = $1::bigint
      ) AS existe;
      `,
      [String(idMercadoPago)],
    );

    return result.rows[0]?.existe === true;
  }

  // ============================================================
  // REGISTRAR PAGO Y ACREDITAR CRÉDITOS
  // ============================================================

  async registrarPago(
    idCuota: number,
    monto: number,
    metodoPago: string,
    idMercadoPago: number | string,
    detalle: string | null,
  ) {
    return this.databaseService.transaction(async (client) => {
      // 1. Obtener y bloquear la cuota para evitar modificaciones simultáneas.
      const cuotaResult = await client.query(
        `
        SELECT
          c.id_cuota,
          c.id_alumno,
          c.monto,
          c.estado
        FROM public.cuota c
        WHERE c.id_cuota = $1
        FOR UPDATE;
        `,
        [idCuota],
      );

      if (!cuotaResult.rows.length) {
        throw new NotFoundException(
          `No se encontró la cuota ${idCuota}.`,
        );
      }

      const cuota = cuotaResult.rows[0];

      const idAlumno = Number(cuota.id_alumno);
      const montoCuota = Number(cuota.monto);

      if (!Number.isFinite(montoCuota) || montoCuota <= 0) {
        throw new BadRequestException(
          'El importe de la cuota no es válido.',
        );
      }

      if (Math.abs(Number(monto) - montoCuota) > 0.01) {
        throw new BadRequestException(
          'El importe recibido no coincide con el importe actual de la cuota.',
        );
      }

      // 2. Validar que el tipo de crédito Coreográfico esté activo.
      const tipoCreditoResult = await client.query(
        `
        SELECT id_tipo_credito
        FROM public.tipos_credito
        WHERE id_tipo_credito = 2
          AND activo = TRUE
        FOR SHARE;
        `,
      );

      if (!tipoCreditoResult.rows.length) {
        throw new BadRequestException(
          'El tipo de crédito Coreográfico no existe o está inactivo.',
        );
      }

      // 3. Registrar el pago de Mercado Pago.
      // Si Mercado Pago envía nuevamente el mismo webhook,
      // no se inserta un segundo pago.
      const pagoInsertado = await client.query(
        `
        INSERT INTO public.pago (
          id_cuota,
          monto,
          fecha_pago,
          estado,
          id_mercado_pago,
          metodo_pago,
          detalle
        )
        VALUES (
          $1,
          $2,
          CURRENT_TIMESTAMP,
          'Aprobado',
          $3::bigint,
          $4,
          $5
        )
        ON CONFLICT (id_mercado_pago)
          WHERE id_mercado_pago IS NOT NULL
        DO NOTHING
        RETURNING
          id_pago,
          id_cuota,
          monto;
        `,
        [
          idCuota,
          monto,
          String(idMercadoPago),
          metodoPago,
          detalle,
        ],
      );

      let pago: any;
      let nuevoPago = false;
      let duplicado = false;

      if (pagoInsertado.rows.length > 0) {
        pago = pagoInsertado.rows[0];
        nuevoPago = true;
      } else {
        // 4. El pago ya existe: recuperar el registro original.
        const pagoExistenteResult = await client.query(
          `
          SELECT
            id_pago,
            id_cuota,
            monto
          FROM public.pago
          WHERE id_mercado_pago = $1::bigint
          LIMIT 1;
          `,
          [String(idMercadoPago)],
        );

        if (!pagoExistenteResult.rows.length) {
          throw new BadRequestException(
            'No se pudo registrar ni recuperar el pago de Mercado Pago.',
          );
        }

        pago = pagoExistenteResult.rows[0];
        duplicado = true;

        if (Number(pago.id_cuota) !== idCuota) {
          throw new BadRequestException(
            'El pago de Mercado Pago ya está asociado a otra cuota.',
          );
        }
      }

      // 5. Calcular cuánto se pagó realmente por la cuota.
      const totalPagadoResult = await client.query(
        `
        SELECT
          COALESCE(SUM(p.monto), 0) AS total_pagado
        FROM public.pago p
        WHERE p.id_cuota = $1
          AND LOWER(TRIM(COALESCE(p.estado, '')))
            IN ('aprobado', 'approved');
        `,
        [idCuota],
      );

      const totalPagado = Number(
        totalPagadoResult.rows[0]?.total_pagado ?? 0,
      );

      const saldoPendiente = Math.max(
        0,
        Number((montoCuota - totalPagado).toFixed(2)),
      );

      // 6. Determinar el estado actualizado de la cuota.
      let estadoCuota: string;

      if (totalPagado >= montoCuota) {
        estadoCuota = 'Pagado';
      } else if (totalPagado > 0) {
        estadoCuota = 'Parcial';
      } else {
        estadoCuota = 'Pendiente';
      }

      await client.query(
        `
        UPDATE public.cuota
        SET estado = $2
        WHERE id_cuota = $1;
        `,
        [idCuota, estadoCuota],
      );

      // 7. Calcular y acreditar créditos solamente si la cuota está pagada.
      const VALOR_POR_CREDITO = 2500;
      const ID_TIPO_CREDITO_CUOTA = 2;

      let creditosCalculados = 0;
      let creditosAcreditados = 0;
      let acreditacionNueva = false;

      if (estadoCuota === 'Pagado') {
        // Se calcula sobre el importe final de la cuota mensual.
        creditosCalculados = Math.floor(
          montoCuota / VALOR_POR_CREDITO,
        );

        if (creditosCalculados > 0) {
          // 8. Intentar acreditar los créditos.
          // El índice único sobre id_cuota impide duplicaciones.
          const movimientoInsertado = await client.query(
            `
            INSERT INTO public.movimiento_credito (
              id_alumno,
              id_tipo_credito,
              id_compra,
              id_cuota,
              cantidad,
              tipo,
              fecha,
              descripcion
            )
            VALUES (
              $1,
              $2,
              NULL,
              $3,
              $4,
              'COMPRA',
              CURRENT_TIMESTAMP,
              $5
            )
            ON CONFLICT (id_cuota)
              WHERE id_cuota IS NOT NULL
            DO NOTHING
            RETURNING cantidad;
            `,
            [
              idAlumno,
              ID_TIPO_CREDITO_CUOTA,
              idCuota,
              creditosCalculados,
              `Créditos Coreográficos otorgados por pago de cuota mensual #${idCuota}`,
            ],
          );

          if (movimientoInsertado.rows.length > 0) {
            // Se acreditaron créditos nuevos.
            creditosAcreditados = Number(
              movimientoInsertado.rows[0].cantidad,
            );

            acreditacionNueva = true;
          } else {
            // 9. Ya existía un movimiento para esta cuota.
            // Recuperarlo evita acreditar créditos nuevamente.
            const movimientoExistente = await client.query(
              `
              SELECT
                id_tipo_credito,
                cantidad
              FROM public.movimiento_credito
              WHERE id_cuota = $1
              LIMIT 1;
              `,
              [idCuota],
            );

            if (!movimientoExistente.rows.length) {
              throw new BadRequestException(
                'No se pudo verificar la acreditación de créditos de la cuota.',
              );
            }

            const movimiento = movimientoExistente.rows[0];

            if (
              Number(movimiento.id_tipo_credito) !==
              ID_TIPO_CREDITO_CUOTA
            ) {
              throw new BadRequestException(
                'La cuota ya tiene un movimiento asociado con un tipo de crédito diferente.',
              );
            }

            creditosAcreditados = Number(movimiento.cantidad);
            acreditacionNueva = false;
          }
        }
      }

      // 10. Devolver el resultado completo.
      return {
        id_pago: Number(pago.id_pago),
        id_cuota: idCuota,
        id_alumno: idAlumno,
        monto: Number(pago.monto),

        estado_cuota: estadoCuota,
        total_pagado: totalPagado,
        saldo_pendiente: saldoPendiente,

        nuevo_pago: nuevoPago,
        duplicado,

        cuota_pagada: estadoCuota === 'Pagado',

        creditos_calculados: creditosCalculados,
        creditos_acreditados: creditosAcreditados,
        acreditacion_nueva: acreditacionNueva,
      };
    });
  }
}
