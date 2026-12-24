
import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import type {
  ArgumentsHost,
  ExceptionFilter,
} from '@nestjs/common';

import type { Request, Response } from 'express';

interface PostgreSQLError extends Error {
  code?: string;
  detail?: string;
  constraint?: string;
  routine?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();

    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message =
      'Ocurrió un error inesperado. Intentá nuevamente más tarde.';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();

      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const data = exceptionResponse as {
          message?: string | string[];
          error?: string;
        };

        if (Array.isArray(data.message)) {
          message = data.message.join('. ');
        } else if (typeof data.message === 'string') {
          message = data.message;
        }

        error = data.error ?? exception.name;
      }
    } else {
      const pgError = exception as PostgreSQLError;

      const pgMessage =
        exception instanceof Error ? exception.message : '';

      // Errores de negocio lanzados desde PostgreSQL.
      if (
        pgError?.code === 'P0001' &&
        this.esMensajeDeNegocio(pgMessage)
      ) {
        statusCode = HttpStatus.BAD_REQUEST;
        message = pgMessage;
        error = 'Business Rule Error';
      } else {
        // El detalle técnico queda exclusivamente en los logs.
        this.logger.error(
          exception instanceof Error
            ? exception.stack
            : String(exception),
        );
      }
    }

    response.status(statusCode).json({
      statusCode,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private esMensajeDeNegocio(message: string): boolean {
    const mensajesInternos = [
      'duplicate key value',
      'violates foreign key constraint',
      'violates unique constraint',
      'syntax error',
      'permission denied',
      'does not exist',
      'connection refused',
      'password authentication failed',
      'invalid input syntax',
      'relation ',
      'column ',
    ];

    const normalized = message.toLowerCase();

    return (
      message.trim().length > 0 &&
      !mensajesInternos.some((item) =>
        normalized.includes(item),
      )
    );
  }
}
