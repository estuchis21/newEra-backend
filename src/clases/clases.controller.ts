
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { ClasesService } from './clases.service';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';

interface UsuarioAutenticado {
  id_usuario: number;
}

interface ClaseLibreDto {
  idGrupo: number;
  fecha: string;
  horaInicio: string;
  horaFin: string;
}

interface ReservarClaseLibreDto {
  idClase: number;
}

@Controller('clases')
@UseGuards(JwtAuthGuard)
export class ClasesController {
  constructor(
    private readonly clasesService: ClasesService,
  ) {}

  // ============================================================
  // ADMIN: GRUPOS ACTIVOS
  // ============================================================

  @Get('admin/grupos')
  obtenerGruposActivos(
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.obtenerGruposActivos(
      usuario.id_usuario,
    );
  }

  // ============================================================
  // ADMIN: LISTAR CLASES LIBRES
  // ============================================================

  @Get('admin/libres')
  listarClasesLibres(
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.listarClasesLibresAdmin(
      usuario.id_usuario,
    );
  }

  // ============================================================
  // ADMIN: CREAR CLASE LIBRE
  // ============================================================

  @Post('admin/libres')
  crearClaseLibre(
    @Body() body: ClaseLibreDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.crearClaseLibre(
      usuario.id_usuario,
      {
        idGrupo: Number(body.idGrupo),
        fecha: body.fecha,
        horaInicio: body.horaInicio,
        horaFin: body.horaFin,
      },
    );
  }

  // ============================================================
  // ADMIN: ACTUALIZAR CLASE LIBRE
  // ============================================================

  @Patch('admin/libres/:id')
  actualizarClaseLibre(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ClaseLibreDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.actualizarClaseLibre(
      usuario.id_usuario,
      id,
      {
        idGrupo: Number(body.idGrupo),
        fecha: body.fecha,
        horaInicio: body.horaInicio,
        horaFin: body.horaFin,
      },
    );
  }

  // ============================================================
  // ADMIN: CANCELAR CLASE LIBRE
  // ============================================================

  @Patch('admin/libres/:id/cancelar')
  cancelarClaseLibre(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.cancelarClaseLibre(
      usuario.id_usuario,
      id,
    );
  }

  // ============================================================
  // ALUMNO: CLASES LIBRES DISPONIBLES
  // ============================================================

  @Get('alumno/:idAlumno/libres')
  obtenerClasesLibresDisponibles(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.obtenerClasesLibresDisponibles(
      usuario.id_usuario,
      idAlumno,
    );
  }

  // ============================================================
  // ALUMNO: RESERVAS DE CLASES LIBRES
  // ============================================================

  @Get('alumno/:idAlumno/reservas-libres')
  obtenerReservasClasesLibres(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.obtenerReservasClasesLibres(
      usuario.id_usuario,
      idAlumno,
    );
  }

  // ============================================================
  // ALUMNO: RESERVAR CLASE LIBRE
  // ============================================================

  @Post('alumno/:idAlumno/reservar-libre')
  reservarClaseLibre(
    @Param('idAlumno', ParseIntPipe) idAlumno: number,
    @Body() body: ReservarClaseLibreDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.reservarClaseLibre(
      usuario.id_usuario,
      idAlumno,
      Number(body.idClase),
    );
  }

  // ============================================================
  // ALUMNO: CANCELAR RESERVA
  // ============================================================

  @Patch('reservas-libres/:idReserva/cancelar')
  cancelarReservaClaseLibre(
    @Param('idReserva', ParseIntPipe) idReserva: number,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.cancelarReservaClaseLibre(
      usuario.id_usuario,
      idReserva,
    );
  }
}
