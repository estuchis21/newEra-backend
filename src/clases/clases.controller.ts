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

@Controller('clases')
@UseGuards(JwtAuthGuard)
export class ClasesController {
  constructor(
    private readonly clasesService: ClasesService,
  ) {}

  @Get('admin/grupos')
  obtenerGruposActivos(
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.obtenerGruposActivos(
      usuario.id_usuario,
    );
  }

  @Get('admin/libres')
  listarClasesLibres(
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.clasesService.listarClasesLibresAdmin(
      usuario.id_usuario,
    );
  }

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
}