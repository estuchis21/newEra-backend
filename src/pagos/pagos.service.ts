
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { PagosRepository } from './pagos.repository/pagos.repository';
import { LiquidacionProfesorService } from '../liquidacion-profesor/liquidacion-profesor.service';
import { MercadopagoService } from '../integrations/mercadopago/mercadopago.service';
import { CuotasService } from '../cuotas/cuotas.service';

@Injectable()
export class PagosService {
  constructor(
    private readonly pagosRepository: PagosRepository,
    private readonly liquidacionProfesorService: LiquidacionProfesorService,
    private readonly mercadopagoService: MercadopagoService,
    private readonly cuotasService: CuotasService,
  ) {}

  // ============================================================
  // CREAR PREFERENCIA DE PAGO
  // ============================================================

  async crearPago(idCuota: number) {
    if (!Number.isSafeInteger(idCuota) || idCuota <= 0) {
      throw new BadRequestException(
        'ID de cuota inválido.',
      );
    }

    // 1. Obtener cuota inicial.
    const cuotaInicial =
      await this.pagosRepository.obtenerCuota(idCuota);

    if (!cuotaInicial) {
      throw new NotFoundException(
        'La cuota no existe.',
      );
    }

    // 2. Recalcular cuota antes de crear la preferencia.
    await this.cuotasService.recalcularCuotaAlumno(
      Number(cuotaInicial.id_alumno),
    );

    // 3. Consultar nuevamente el importe actualizado.
    const cuota =
      await this.pagosRepository.obtenerCuota(idCuota);

    if (!cuota) {
      throw new NotFoundException(
        'La cuota no existe.',
      );
    }

    // 4. Verificar estado.
    if (
      String(cuota.estado).trim().toLowerCase() === 'pagado'
    ) {
      throw new BadRequestException(
        'La cuota ya está pagada.',
      );
    }

    const monto = Number(cuota.monto);

    if (!Number.isFinite(monto) || monto <= 0) {
      throw new InternalServerErrorException(
        'La cuota tiene un importe inválido.',
      );
    }

    if (!cuota.email) {
      throw new BadRequestException(
        'El alumno no tiene email registrado.',
      );
    }

    // 5. Datos del alumno.
    const nombre =
      `${cuota.nombre ?? ''} ${cuota.apellido ?? ''}`.trim();

    const descripcion =
      `Pago de cuota #${idCuota}`;

    // 6. Crear preferencia con importe actualizado.
    const preference =
      await this.mercadopagoService.crearPreferencia(
        idCuota,
        monto,
        nombre,
        cuota.email.trim(),
        descripcion,
      );

    if (!preference?.id || !preference?.init_point) {
      throw new InternalServerErrorException(
        'Mercado Pago no devolvió una preferencia válida.',
      );
    }

    return {
      success: true,
      idCuota,
      monto,
      preferenceId: preference.id,
      init_point: preference.init_point,
    };
  }

  // ============================================================
  // PROCESAR NOTIFICACIÓN DE MERCADO PAGO
  // ============================================================

  async procesarWebhookMercadoPago(
    idMercadoPago: number,
  ) {
    if (
      !Number.isSafeInteger(idMercadoPago) ||
      idMercadoPago <= 0
    ) {
      return {
        success: false,
        procesado: false,
        mensaje: 'ID de pago inválido.',
      };
    }

    // 1. Consultar pago en Mercado Pago.
    const mp =
      await this.mercadopagoService.obtenerPago(
        idMercadoPago,
      );

    if (!mp) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Pago inexistente en Mercado Pago.',
      };
    }

    if (
      String(mp.status ?? '').toLowerCase() !== 'approved'
    ) {
      return {
        success: true,
        procesado: false,
        estado: mp.status ?? 'desconocido',
        mensaje: 'El pago todavía no está aprobado.',
      };
    }

    // 2. Identificar cuota.
    const externalReference =
      String(mp.external_reference ?? '');

    const match = /^cuota-(\d+)$/.exec(
      externalReference,
    );

    if (!match) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Referencia de cuota inválida.',
      };
    }

    const idCuota = Number(match[1]);

    if (
      !Number.isSafeInteger(idCuota) ||
      idCuota <= 0
    ) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Identificador de cuota inválido.',
      };
    }

    const cuota =
      await this.pagosRepository.obtenerCuota(idCuota);

    if (!cuota) {
      return {
        success: false,
        procesado: false,
        mensaje: 'No existe la cuota indicada.',
      };
    }

    // 3. Validar importe.
    const monto = Number(mp.transaction_amount);
    const montoCuota = Number(cuota.monto);

    if (
      !Number.isFinite(monto) ||
      monto <= 0 ||
      !Number.isFinite(montoCuota) ||
      montoCuota <= 0
    ) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Importe inválido.',
      };
    }

    if (Math.abs(monto - montoCuota) > 0.01) {
      return {
        success: false,
        procesado: false,
        mensaje:
          `El importe aprobado (${monto}) no coincide con la cuota (${montoCuota}).`,
      };
    }

    // 4. Validar moneda.
    if (
      mp.currency_id &&
      mp.currency_id !== 'ARS'
    ) {
      return {
        success: false,
        procesado: false,
        mensaje: 'La moneda del pago no es ARS.',
      };
    }

    // 5. Preparar información del pago.
    const metodoPago = String(
      mp.payment_method_id ??
      mp.payment_type_id ??
      'Mercado Pago',
    );

    const detalle = [
      `status=${mp.status}`,
      `currency=${mp.currency_id ?? 'no_informada'}`,
      `collector_id=${mp.collector_id ?? 'no_informado'}`,
      `payment_type=${mp.payment_type_id ?? 'no_informado'}`,
    ].join('; ');

    // 6. Registrar pago y acreditar créditos.
    const pago = await this.pagosRepository.registrarPago(
      idCuota,
      monto,
      metodoPago,
      idMercadoPago,
      detalle,
    );

    // 7. Generar liquidaciones.
    const cuotaPagada =
      String(pago.estado_cuota)
        .trim()
        .toLowerCase() === 'pagado';

    const liquidaciones = cuotaPagada
      ? await this.liquidacionProfesorService.generarPorCuota(
          idCuota,
        )
      : null;

    // 8. Respuesta.
    return {
      success: true,
      procesado: !pago.duplicado,
      duplicado: pago.duplicado,

      idCuota,
      idMercadoPago,
      monto,
      metodoPago,

      pago,

      creditos: {
        tipo: 'Coreográfico',
        idTipoCredito: 2,
        calculados: pago.creditos_calculados,
        acreditados: pago.creditos_acreditados,
        acreditacionNueva: pago.acreditacion_nueva,
      },

      liquidaciones,

      mensaje: pago.duplicado
        ? 'El pago ya estaba registrado. Se verificó la acreditación de créditos.'
        : 'Pago registrado correctamente.',
    };
  }
}
