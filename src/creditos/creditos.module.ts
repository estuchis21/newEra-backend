
import { Module } from '@nestjs/common';

import { CreditosController } from './creditos.controller';
import { CreditosService } from './creditos.service';
import { CreditosRepository } from './creditos.repository';

import { MercadopagoModule } from '../integrations/mercadopago/mercadopago.module';

@Module({
  imports: [
    MercadopagoModule,
  ],
  controllers: [
    CreditosController,
  ],
  providers: [
    CreditosService,
    CreditosRepository,
  ],
  exports: [
    CreditosService,
    CreditosRepository,
  ],
})
export class CreditosModule {}
