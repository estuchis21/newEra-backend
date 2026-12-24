import { Module } from '@nestjs/common';

import { ClasesController } from './clases.controller';
import { ClasesService } from './clases.service';

import { ClasesRepository } from './clases.repository/clases.repository';
import { ClasesCronService } from './clases-cron.service';

import { DatabaseModule } from '../database/database.module';
import { AdministracionModule } from '../administracion/administracion.module';

@Module({
  imports: [
    DatabaseModule,
    AdministracionModule,
  ],
  controllers: [
    ClasesController,
  ],
  providers: [
    ClasesService,
    ClasesRepository,
    ClasesCronService,
  ],
  exports: [
    ClasesService,
    ClasesRepository,
  ],
})
export class ClasesModule {}