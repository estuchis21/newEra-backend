import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import databaseConfig from './database/database.config';
import { DatabaseModule } from './database/database.module';
import { AdministracionModule } from './administracion/administracion.module';
import { AlumnosModule } from './alumnos/alumnos.module';
import { AsistenciasModule } from './asistencias/asistencias.module';
import { BoletinesModule } from './boletines/boletines.module';
import { ClasesModule } from './clases/clases.module';
import { CuotasModule } from './cuotas/cuotas.module';
import { DisciplinasModule } from './disciplinas/disciplinas.module';
import { GruposModule } from './grupos/grupos.module';
import { HorariosModule } from './horarios/horarios.module';
import { InscripcionesModule } from './inscripciones/inscripciones.module';
import { PagosModule } from './pagos/pagos.module';
import { ProfesoresModule } from './profesores/profesores.module';
import { RetiroMenoresModule } from './retiro-menores/retiro-menores.module';
import { CreditosModule } from './creditos/creditos.module';

import { MercadopagoModule } from './integrations/mercadopago/mercadopago.module';
import { ClasesLibresModule } from './clases-libres/clases-libres.module';

    @Module({
    imports: [
        ConfigModule.forRoot({
        isGlobal: true,
        load: [databaseConfig],
        }),

        AlumnosModule,

        ScheduleModule.forRoot(),

        DatabaseModule,
        AdministracionModule,
        AlumnosModule,
        ProfesoresModule,
        DisciplinasModule,
        GruposModule,
        HorariosModule,
        InscripcionesModule,
        ClasesModule,
        AsistenciasModule,
        BoletinesModule,
        CuotasModule,
        PagosModule,
        RetiroMenoresModule,
        CreditosModule,
        MercadopagoModule,
        ClasesLibresModule,
    ],

    controllers: [
        AppController,
    ],

    providers: [
        AppService,
    ],
})
export class AppModule {}