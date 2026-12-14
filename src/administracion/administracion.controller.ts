
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';

import { AdministracionService } from './administracion.service';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('administracion')
@UseGuards(JwtAuthGuard)
export class AdministracionController {

  constructor(
    private readonly administracionService:
      AdministracionService,
  ) {}

  // ============================================================
  // DASHBOARD
  // ============================================================

  @Get('dashboard/:idUsuario')
  dashboard(
    @Param('idUsuario', ParseIntPipe)
    idUsuario: number,
  ) {

    return this.administracionService.dashboard(
      idUsuario,
    );
  }

  // ============================================================
  // ALUMNOS
  // ============================================================

  @Get('alumnos/:idUsuario')
  alumnos(
    @Param('idUsuario', ParseIntPipe)
    idUsuario: number,

    @Query('buscar')
    buscar?: string,
  ) {

    return this.administracionService.alumnos(
      idUsuario,
      buscar,
    );
  }

  // ============================================================
  // GRUPOS
  // ============================================================

  @Get('grupos/:idUsuario')
  grupos(
    @Param('idUsuario', ParseIntPipe)
    idUsuario: number,
  ) {

    return this.administracionService.grupos(
      idUsuario,
    );
  }

  // ============================================================
  // CUOTAS PENDIENTES
  // ============================================================

  @Get('cuotas-pendientes/:idUsuario')
  cuotasPendientes(
    @Param('idUsuario', ParseIntPipe)
    idUsuario: number,
  ) {

    return this.administracionService.cuotasPendientes(
      idUsuario,
    );
  }

  // ============================================================
  // PAGOS RECIENTES
  // ============================================================

  @Get('pagos-recientes/:idUsuario')
  pagosRecientes(
    @Param('idUsuario', ParseIntPipe)
    idUsuario: number,
  ) {

    return this.administracionService.pagosRecientes(
      idUsuario,
    );
  }

  // ============================================================
  // OBTENER CONFIGURACIÓN DE CUOTAS
  // ============================================================

  @Get('cuotas/configuracion')
  obtenerConfiguracionCuotas(
    @CurrentUser()
    usuario: { id_usuario: number },
  ) {

    return this.administracionService
      .obtenerConfiguracionCuotas(
        usuario.id_usuario,
      );
  }

  // ============================================================
  // ACTUALIZAR PRECIO BASE
  // ============================================================

  @Put('cuotas/configuracion')
  actualizarPrecioBase(
    @Body()
    body: { precio_base: number },

    @CurrentUser()
    usuario: { id_usuario: number },
  ) {

    return this.administracionService.actualizarPrecioBase(
      usuario.id_usuario,
      Number(body.precio_base),
    );
  }

  // ============================================================
  // RECALCULAR CUOTA DE UN ALUMNO
  // ============================================================

  @Post('cuotas/:idAlumno/recalcular')
  recalcularCuotaAlumno(
    @Param('idAlumno', ParseIntPipe)
    idAlumno: number,

    @CurrentUser()
    usuario: { id_usuario: number },
  ) {

    return this.administracionService.recalcularCuotaAlumno(
      usuario.id_usuario,
      idAlumno,
    );
  }
}
