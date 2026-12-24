
import { Module } from '@nestjs/common';

import { PagosController } from './pagos.controller';
import { PagosService } from './pagos.service';
import { PagosRepository } from './pagos.repository/pagos.repository';

import { MercadopagoModule } from '../integrations/mercadopago/mercadopago.module';
import { MercadopagoController } from '../integrations/mercadopago/mercadopago.controller';
import { LiquidacionProfesorModule } from '../liquidacion-profesor/liquidacion-profesor.module';
import { CuotasModule } from '../cuotas/cuotas.module';
import { CreditosModule } from '../creditos/creditos.module';

@Module({
  imports: [
    MercadopagoModule,
    LiquidacionProfesorModule,
    CuotasModule,
    CreditosModule,
  ],
  controllers: [
    PagosController,
    MercadopagoController,
  ],
  providers: [
    PagosService,
    PagosRepository,
  ],
  exports: [
    PagosService,
  ],
})
export class PagosModule {}
