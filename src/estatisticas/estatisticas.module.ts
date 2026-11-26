import { Module } from '@nestjs/common';
import { LimiteRequisicoesGuard } from '../common/limite-requisicoes';
import { AdminEstatisticasController, EstatisticasController } from './estatisticas.controller';
import { EstatisticasService } from './estatisticas.service';

@Module({
  controllers: [EstatisticasController, AdminEstatisticasController],
  providers: [EstatisticasService, LimiteRequisicoesGuard],
})
export class EstatisticasModule {}
