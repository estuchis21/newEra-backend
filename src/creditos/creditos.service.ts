
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';

import { ConflictException } from '@nestjs/common';

import { CrearPaqueteDto } from './dto/crear-paquete.dto';
import { ActualizarPaqueteDto } from './dto/actualizar-paquete.dto';

import { CreditosRepository } from './creditos.repository';
import { MercadopagoService } from '../integrations/mercadopago/mercadopago.service';

@Injectable()
export class CreditosService {
  constructor(
    private readonly creditosRepository: CreditosRepository,
    private readonly mercadopagoService: MercadopagoService,
  ) {}

  async obtenerPaquetesLibres() {
    try {
      const paquetes =
        await this.creditosRepository.paquetesLibres();

      return { paquetes };
    } catch {
      throw new InternalServerErrorException(
        'No se pudieron obtener los paquetes de clases libres.',
      );
    }
  }

  async obtenerSaldo(idAlumno: number) {
    if (!Number.isSafeInteger(idAlumno) || idAlumno <= 0) {
      throw new BadRequestException(
        'El ID del alumno debe ser un entero positivo.',
      );
    }

    try {
      const existe =
        await this.creditosRepository.existeAlumno(idAlumno);

      if (!existe) {
        throw new NotFoundException(
          `No existe el alumno ${idAlumno}.`,
        );
      }

      const creditos =
        await this.creditosRepository.saldoPorAlumno(idAlumno);

      return {
        idAlumno,
        creditos,
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'No se pudo consultar el saldo de créditos.',
      );
    }
  }


async obtenerTodosLosPaquetes() {
  try {
    const paquetes =
      await this.creditosRepository.obtenerTodosLosPaquetes();

    return { paquetes };
  } catch {
    throw new InternalServerErrorException(
      'No se pudieron obtener los paquetes de créditos.',
    );
  }
}

async obtenerPaquetePorId(idPaquete: number) {
  if (!Number.isSafeInteger(idPaquete) || idPaquete <= 0) {
    throw new BadRequestException(
      'El ID del paquete debe ser un entero positivo.',
    );
  }

  try {
    const paquete =
      await this.creditosRepository.obtenerPaquetePorId(idPaquete);

    if (!paquete) {
      throw new NotFoundException(
        'El paquete seleccionado no existe.',
      );
    }

    return { paquete };
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw error;
    }

    throw new InternalServerErrorException(
      'No se pudo obtener el paquete.',
    );
  }
}

async crearPaquete(datos: CrearPaqueteDto) {
  try {
    const paquete =
      await this.creditosRepository.crearPaquete(datos);

    return {
      success: true,
      mensaje: 'Paquete creado correctamente.',
      paquete,
    };
  } catch (error) {
    if (
      error instanceof BadRequestException ||
      error instanceof ConflictException
    ) {
      throw error;
    }

    throw new InternalServerErrorException(
      'No se pudo crear el paquete de créditos.',
    );
  }
}

async actualizarPaquete(
  idPaquete: number,
  datos: ActualizarPaqueteDto,
) {
  if (!Number.isSafeInteger(idPaquete) || idPaquete <= 0) {
    throw new BadRequestException(
      'El ID del paquete debe ser un entero positivo.',
    );
  }

  if (Object.keys(datos).length === 0) {
    throw new BadRequestException(
      'Debés proporcionar al menos un campo para modificar.',
    );
  }

  try {
    const paquete =
      await this.creditosRepository.actualizarPaquete(
        idPaquete,
        datos,
      );

    if (!paquete) {
      throw new NotFoundException(
        'El paquete seleccionado no existe.',
      );
    }

    return {
      success: true,
      mensaje: 'Paquete actualizado correctamente.',
      paquete,
    };
  } catch (error) {
    if (
      error instanceof NotFoundException ||
      error instanceof BadRequestException ||
      error instanceof ConflictException
    ) {
      throw error;
    }

    throw new InternalServerErrorException(
      'No se pudo actualizar el paquete de créditos.',
    );
  }
}

  async obtenerCompras(idAlumno: number) {
    return this.creditosRepository.obtenerCompras(idAlumno);
  }

  async comprarPaquete(
    idAlumno: number,
    idPaquete: number,
  ) {
    if (
      !Number.isSafeInteger(idAlumno) ||
      idAlumno <= 0 ||
      !Number.isSafeInteger(idPaquete) ||
      idPaquete <= 0
    ) {
      throw new BadRequestException(
        'El ID del alumno y el del paquete deben ser enteros positivos.',
      );
    }

    try {
      const alumno =
        await this.creditosRepository.obtenerDatosAlumno(idAlumno);

      if (!alumno) {
        throw new NotFoundException(
          'No existe el alumno o no tiene un usuario asociado.',
        );
      }

      if (!alumno.email?.trim()) {
        throw new BadRequestException(
          'El alumno no tiene un email registrado.',
        );
      }

      const paquete =
        await this.creditosRepository.existePaqueteLibre(idPaquete);

      if (!paquete) {
        throw new NotFoundException(
          'El paquete seleccionado no existe o no está disponible.',
        );
      }

      const compra =
        await this.creditosRepository.registrarCompraPendiente(
          idAlumno,
          idPaquete,
        );

      if (!compra) {
        throw new NotFoundException(
          'No se pudo registrar la compra seleccionada.',
        );
      }

      const nombre =
        `${alumno.nombre ?? ''} ${alumno.apellido ?? ''}`.trim();

      const preference =
        await this.mercadopagoService.crearPreferenciaCreditos(
          Number(compra.id_compra),
          Number(compra.cantidad_creditos),
          Number(compra.precio_pagado),
          nombre,
          alumno.email.trim(),
        );

      if (!preference?.id || !preference?.init_point) {
        throw new InternalServerErrorException(
          'Mercado Pago no devolvió una preferencia válida.',
        );
      }

      await this.creditosRepository.guardarPreferencia(
        Number(compra.id_compra),
        String(preference.id),
      );

      return {
        success: true,
        mensaje: 'Compra registrada. Redirigiendo a Mercado Pago.',
        compra: {
          idCompra: compra.id_compra,
          idAlumno: compra.id_alumno,
          idPaquete: compra.id_paquete,
          cantidadCreditos: compra.cantidad_creditos,
          precio: compra.precio_pagado,
          estado: compra.estado,
        },
        preferenceId: preference.id,
        init_point: preference.init_point,
        sandbox_init_point: preference.sandbox_init_point,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      throw new InternalServerErrorException(
        'No se pudo iniciar la compra de créditos.',
      );
    }
  }
}
