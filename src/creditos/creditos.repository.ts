
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { CrearPaqueteDto } from './dto/crear-paquete.dto';
import { ActualizarPaqueteDto } from './dto/actualizar-paquete.dto';

import { DatabaseService } from '../database/database.service';

@Injectable()
export class CreditosRepository {
  constructor(
    private readonly databaseService: DatabaseService,
  ) {}

  async paquetesLibres() {
    const result = await this.databaseService.query(
      `
      SELECT
        id_paquete,
        id_tipo_credito,
        nombre,
        cantidad_creditos,
        precio,
        ROUND(
          precio / NULLIF(cantidad_creditos, 0),
          2
        ) AS precio_por_clase
      FROM public.paquetes_creditos
      WHERE id_tipo_credito = 1
        AND activo = TRUE
      ORDER BY cantidad_creditos ASC
      `,
    );

    return result.rows;
  }

  async saldoPorAlumno(idAlumno: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        tc.id_tipo_credito,
        tc.nombre AS tipo_credito,
        COALESCE(SUM(mc.cantidad), 0)::integer
          AS creditos_disponibles
      FROM public.tipos_credito tc
      LEFT JOIN public.movimiento_credito mc
        ON mc.id_tipo_credito = tc.id_tipo_credito
       AND mc.id_alumno = $1
      WHERE tc.activo = TRUE
      GROUP BY
        tc.id_tipo_credito,
        tc.nombre
      ORDER BY tc.id_tipo_credito
      `,
      [idAlumno],
    );

    return result.rows;
  }

  async existeAlumno(idAlumno: number) {
    const result = await this.databaseService.query(
      `
      SELECT id_alumno
      FROM public.alumnos
      WHERE id_alumno = $1
      `,
      [idAlumno],
    );

    return result.rows.length > 0;
  }

  async obtenerDatosAlumno(idAlumno: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        a.id_alumno,
        u.email,
        u.nombre,
        u.apellido
      FROM public.alumnos a
      INNER JOIN public.users u
        ON u.id_usuario = a.id_usuario
      WHERE a.id_alumno = $1
      LIMIT 1
      `,
      [idAlumno],
    );

    return result.rows[0] ?? null;
  }

  async existePaqueteLibre(idPaquete: number) {
    const result = await this.databaseService.query(
      `
      SELECT
        id_paquete,
        id_tipo_credito,
        nombre,
        cantidad_creditos,
        precio
      FROM public.paquetes_creditos
      WHERE id_paquete = $1
        AND id_tipo_credito = 1
        AND activo = TRUE
      `,
      [idPaquete],
    );

    return result.rows[0] ?? null;
  }

  async registrarCompraPendiente(
    idAlumno: number,
    idPaquete: number,
  ) {
    const result = await this.databaseService.query(
      `
      INSERT INTO public.compra_creditos (
        id_alumno,
        id_paquete,
        cantidad_creditos,
        precio_pagado,
        estado
      )
      SELECT
        $1,
        p.id_paquete,
        p.cantidad_creditos,
        p.precio,
        'Pendiente'
      FROM public.paquetes_creditos p
      WHERE p.id_paquete = $2
        AND p.id_tipo_credito = 1
        AND p.activo = TRUE
      RETURNING
        id_compra,
        id_alumno,
        id_paquete,
        cantidad_creditos,
        precio_pagado,
        estado
      `,
      [idAlumno, idPaquete],
    );

    return result.rows[0] ?? null;
  }

  async guardarPreferencia(
    idCompra: number,
    idPreferencia: string,
  ) {
    const result = await this.databaseService.query(
      `
      UPDATE public.compra_creditos
      SET id_preferencia_mp = $2
      WHERE id_compra = $1
        AND estado = 'Pendiente'
      RETURNING
        id_compra,
        id_preferencia_mp
      `,
      [idCompra, idPreferencia],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException(
        'No se encontró una compra pendiente para guardar la preferencia.',
      );
    }

    return result.rows[0];
  }



async obtenerTodosLosPaquetes() {
  const result = await this.databaseService.query(
    `
    SELECT
      pc.id_paquete,
      pc.id_tipo_credito,
      tc.nombre AS tipo_credito,
      pc.nombre,
      pc.cantidad_creditos,
      pc.precio,
      ROUND(
        pc.precio / NULLIF(pc.cantidad_creditos, 0),
        2
      ) AS precio_por_clase,
      pc.activo
    FROM public.paquetes_creditos pc
    INNER JOIN public.tipos_credito tc
      ON tc.id_tipo_credito = pc.id_tipo_credito
    ORDER BY
      pc.id_tipo_credito ASC,
      pc.cantidad_creditos ASC,
      pc.id_paquete ASC
    `,
  );

  return result.rows;
}

async obtenerPaquetePorId(idPaquete: number) {
  const result = await this.databaseService.query(
    `
    SELECT
      pc.id_paquete,
      pc.id_tipo_credito,
      tc.nombre AS tipo_credito,
      pc.nombre,
      pc.cantidad_creditos,
      pc.precio,
      ROUND(
        pc.precio / NULLIF(pc.cantidad_creditos, 0),
        2
      ) AS precio_por_clase,
      pc.activo
    FROM public.paquetes_creditos pc
    INNER JOIN public.tipos_credito tc
      ON tc.id_tipo_credito = pc.id_tipo_credito
    WHERE pc.id_paquete = $1
    LIMIT 1
    `,
    [idPaquete],
  );

  return result.rows[0] ?? null;
}

async crearPaquete(datos: CrearPaqueteDto) {
  const tipo = await this.databaseService.query(
    `
    SELECT id_tipo_credito
    FROM public.tipos_credito
    WHERE id_tipo_credito = $1
      AND activo = TRUE
    `,
    [datos.id_tipo_credito],
  );

  if (tipo.rows.length === 0) {
    throw new BadRequestException(
      'El tipo de crédito seleccionado no existe o está inactivo.',
    );
  }

  const result = await this.databaseService.query(
    `
    INSERT INTO public.paquetes_creditos (
      id_tipo_credito,
      nombre,
      cantidad_creditos,
      precio,
      activo
    )
    VALUES ($1, $2, $3, $4, $5)
    RETURNING
      id_paquete,
      id_tipo_credito,
      nombre,
      cantidad_creditos,
      precio,
      activo
    `,
    [
      datos.id_tipo_credito,
      datos.nombre.trim(),
      datos.cantidad_creditos,
      datos.precio,
      datos.activo ?? true,
    ],
  );

  return result.rows[0];
}

async actualizarPaquete(
  idPaquete: number,
  datos: ActualizarPaqueteDto,
) {
  return this.databaseService.transaction(async (client) => {
    const existente = await client.query(
      `
      SELECT id_paquete, id_tipo_credito
      FROM public.paquetes_creditos
      WHERE id_paquete = $1
      FOR UPDATE
      `,
      [idPaquete],
    );

    if (existente.rows.length === 0) {
      return null;
    }

    const paqueteActual = existente.rows[0];

    if (
      datos.id_tipo_credito !== undefined &&
      Number(datos.id_tipo_credito) !==
        Number(paqueteActual.id_tipo_credito)
    ) {
      const compras = await client.query(
        `
        SELECT 1
        FROM public.compra_creditos
        WHERE id_paquete = $1
        LIMIT 1
        `,
        [idPaquete],
      );

      if (compras.rows.length > 0) {
        throw new ConflictException(
          'No se puede cambiar el tipo de crédito de un paquete que ya tiene compras.',
        );
      }
    }

    if (datos.id_tipo_credito !== undefined) {
      const tipo = await client.query(
        `
        SELECT id_tipo_credito
        FROM public.tipos_credito
        WHERE id_tipo_credito = $1
          AND activo = TRUE
        `,
        [datos.id_tipo_credito],
      );

      if (tipo.rows.length === 0) {
        throw new BadRequestException(
          'El tipo de crédito seleccionado no existe o está inactivo.',
        );
      }
    }

    const result = await client.query(
      `
      UPDATE public.paquetes_creditos
      SET
        nombre = COALESCE($2, nombre),
        id_tipo_credito = COALESCE($3, id_tipo_credito),
        cantidad_creditos = COALESCE($4, cantidad_creditos),
        precio = COALESCE($5, precio),
        activo = COALESCE($6, activo)
      WHERE id_paquete = $1
      RETURNING
        id_paquete,
        id_tipo_credito,
        nombre,
        cantidad_creditos,
        precio,
        activo
      `,
      [
        idPaquete,
        datos.nombre?.trim() ?? null,
        datos.id_tipo_credito ?? null,
        datos.cantidad_creditos ?? null,
        datos.precio ?? null,
        datos.activo ?? null,
      ],
    );

    return result.rows[0] ?? null;
  });
}


  async acreditarCompraPagada(
    idCompra: number,
    idMercadoPago: number,
    montoPagado: number,
    moneda: string,
  ) {
    return this.databaseService.transaction(async (client) => {
      const compraResult = await client.query(
        `
        SELECT
          cc.id_compra,
          cc.id_alumno,
          cc.id_paquete,
          cc.cantidad_creditos,
          cc.precio_pagado,
          cc.estado,
          cc.id_pago_mp,
          pc.id_tipo_credito
        FROM public.compra_creditos cc
        INNER JOIN public.paquetes_creditos pc
          ON pc.id_paquete = cc.id_paquete
        WHERE cc.id_compra = $1
        FOR UPDATE OF cc
        `,
        [idCompra],
      );

      const compra = compraResult.rows[0];

      if (!compra) {
        throw new NotFoundException(
          'La compra de créditos no existe.',
        );
      }

      if (Number(compra.id_tipo_credito) !== 1) {
        throw new BadRequestException(
          'La compra no corresponde a créditos libres.',
        );
      }

      if (moneda !== 'ARS') {
        throw new BadRequestException(
          'La moneda del pago no es ARS.',
        );
      }

      const montoEsperado = Number(compra.precio_pagado);

      if (
        !Number.isFinite(montoPagado) ||
        !Number.isFinite(montoEsperado) ||
        Math.abs(montoPagado - montoEsperado) > 0.01
      ) {
        throw new BadRequestException(
          'El importe aprobado no coincide con el importe de la compra.',
        );
      }

      const idPago = String(idMercadoPago);

      // Evitar acreditar dos veces una misma compra.
      if (compra.estado === 'Pagado') {
        if (compra.id_pago_mp !== idPago) {
          throw new ConflictException(
            'La compra ya fue asociada a otro pago.',
          );
        }

        const movimientoExistente = await client.query(
          `
          SELECT id_movimiento
          FROM public.movimiento_credito
          WHERE id_compra = $1
            AND tipo = 'COMPRA'
          LIMIT 1
          `,
          [idCompra],
        );

        if (movimientoExistente.rows.length === 0) {
          throw new ConflictException(
            'La compra figura pagada, pero no tiene movimiento de créditos.',
          );
        }

        return {
          acreditado: false,
          duplicado: true,
          idCompra,
          idAlumno: compra.id_alumno,
          cantidadCreditos: compra.cantidad_creditos,
          idMovimiento:
            movimientoExistente.rows[0].id_movimiento,
        };
      }

      if (compra.estado !== 'Pendiente') {
        throw new ConflictException(
          'La compra no está pendiente de pago.',
        );
      }

      if (
        compra.id_pago_mp &&
        compra.id_pago_mp !== idPago
      ) {
        throw new ConflictException(
          'La compra ya tiene asociado otro pago.',
        );
      }

      const actualizacion = await client.query(
        `
        UPDATE public.compra_creditos
        SET
          estado = 'Pagado',
          id_pago_mp = $2
        WHERE id_compra = $1
          AND estado = 'Pendiente'
          AND (
            id_pago_mp IS NULL
            OR id_pago_mp = $2
          )
        RETURNING id_compra
        `,
        [idCompra, idPago],
      );

      if (actualizacion.rows.length === 0) {
        throw new ConflictException(
          'No se pudo actualizar el estado de la compra.',
        );
      }

      const movimiento = await client.query(
        `
        INSERT INTO public.movimiento_credito (
          id_alumno,
          id_tipo_credito,
          id_compra,
          cantidad,
          tipo,
          descripcion
        )
        VALUES ($1, 1, $2, $3, 'COMPRA', $4)
        RETURNING id_movimiento
        `,
        [
          compra.id_alumno,
          idCompra,
          compra.cantidad_creditos,
          `Compra de ${compra.cantidad_creditos} créditos libres`,
        ],
      );

      return {
        acreditado: true,
        duplicado: false,
        idCompra,
        idAlumno: compra.id_alumno,
        cantidadCreditos: compra.cantidad_creditos,
        idMovimiento: movimiento.rows[0].id_movimiento,
      };
    });
  }

  async obtenerCompras(idAlumno: number) {
    return this.databaseService.query(
      `
      SELECT
        cc.id_compra,
        cc.id_paquete,
        cc.cantidad_creditos,
        cc.precio_pagado,
        cc.fecha_compra,
        cc.estado,
        pc.nombre AS nombre_paquete
      FROM public.compra_creditos cc
      LEFT JOIN public.paquetes_creditos pc
        ON pc.id_paquete = cc.id_paquete
      WHERE cc.id_alumno = $1
      ORDER BY cc.fecha_compra DESC
      `,
      [idAlumno],
    );
  }
}
