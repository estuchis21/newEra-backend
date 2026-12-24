
import { Module } from '@nestjs/common';

import { ClasesLibresController } from './clases-libres.controller';
import { ClasesLibresService } from './clases-libres.service';
import { ClasesLibresRepository } from './clases-libres.repository';

import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [ClasesLibresController],
  providers: [
    ClasesLibresService,
    ClasesLibresRepository,
  ],
  exports: [ClasesLibresService],
})
export class ClasesLibresModule {}
