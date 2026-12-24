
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
import { CreditosRepository } from '../creditos/creditos.repository';

@Injectable()
export class PagosService {
  constructor(
    private readonly pagosRepository: PagosRepository,
    private readonly liquidacionProfesorService: LiquidacionProfesorService,
    private readonly mercadopagoService: MercadopagoService,
    private readonly cuotasService: CuotasService,
    private readonly creditosRepository: CreditosRepository,
  ) {}

  // ============================================================
  // CREAR PREFERENCIA DE PAGO DE CUOTA
  // ============================================================

  async crearPago(idCuota: number) {
    if (!Number.isSafeInteger(idCuota) || idCuota <= 0) {
      throw new BadRequestException(
        'ID de cuota inválido.',
      );
    }

    const cuotaInicial =
      await this.pagosRepository.obtenerCuota(idCuota);

    if (!cuotaInicial) {
      throw new NotFoundException(
        'La cuota no existe.',
      );
    }

    await this.cuotasService.recalcularCuotaAlumno(
      Number(cuotaInicial.id_alumno),
    );

    const cuota =
      await this.pagosRepository.obtenerCuota(idCuota);

    if (!cuota) {
      throw new NotFoundException(
        'La cuota no existe.',
      );
    }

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

    const nombre =
      `${cuota.nombre ?? ''} ${cuota.apellido ?? ''}`.trim();

    const descripcion =
      `Pago de cuota #${idCuota}`;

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
  // PROCESAR WEBHOOK DE MERCADO PAGO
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

    const externalReference =
      String(mp.external_reference ?? '');

    // ========================================================
    // RAMA 1: COMPRA DE CRÉDITOS LIBRES
    // ========================================================

    const matchCredito =
      /^credito-(\d+)$/.exec(externalReference);

    if (matchCredito) {
      return this.procesarCompraCreditos(
        idMercadoPago,
        mp,
        Number(matchCredito[1]),
      );
    }

    // ========================================================
    // RAMA 2: PAGO DE CUOTA
    // ========================================================

    const matchCuota =
      /^cuota-(\d+)$/.exec(externalReference);

    if (!matchCuota) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Referencia de pago inválida.',
      };
    }

    const idCuota = Number(matchCuota[1]);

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

    const pago = await this.pagosRepository.registrarPago(
      idCuota,
      monto,
      metodoPago,
      idMercadoPago,
      detalle,
    );

    const cuotaPagada =
      String(pago.estado_cuota)
        .trim()
        .toLowerCase() === 'pagado';

    const liquidaciones = cuotaPagada
      ? await this.liquidacionProfesorService.generarPorCuota(
          idCuota,
        )
      : null;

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

  // ============================================================
  // PROCESAR COMPRA DE CRÉDITOS LIBRES
  // ============================================================

  private async procesarCompraCreditos(
    idMercadoPago: number,
    mp: any,
    idCompra: number,
  ) {
    if (
      !Number.isSafeInteger(idCompra) ||
      idCompra <= 0
    ) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Identificador de compra inválido.',
      };
    }

    const monto = Number(mp.transaction_amount);

    if (!Number.isFinite(monto) || monto <= 0) {
      return {
        success: false,
        procesado: false,
        mensaje: 'Importe del pago inválido.',
      };
    }

    const moneda = String(mp.currency_id ?? '');

    if (moneda !== 'ARS') {
      return {
        success: false,
        procesado: false,
        mensaje: 'La moneda del pago no es ARS.',
      };
    }

    const idPreferencia =
      String(mp.preference_id ?? '');

    if (!idPreferencia) {
      return {
        success: false,
        procesado: false,
        mensaje: 'El pago no informa una preferencia de Mercado Pago.',
      };
    }

    const resultado =
      await this.creditosRepository.acreditarCompraPagada(
        idCompra,
        idMercadoPago,
        monto,
        moneda,
        idPreferencia,
      );

    return {
      success: true,
      procesado: resultado.acreditado,
      duplicado: resultado.duplicado,

      idCompra,
      idAlumno: resultado.idAlumno,
      idMercadoPago,
      monto,

      creditos: {
        tipo: 'Libre',
        idTipoCredito: 1,
        cantidad: resultado.cantidadCreditos,
        acreditados: resultado.acreditado,
        idMovimiento: resultado.idMovimiento,
      },

      mensaje: resultado.duplicado
        ? 'La compra ya estaba acreditada.'
        : 'Compra de créditos libres acreditada correctamente.',
    };
  }
}
