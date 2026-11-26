import { Module } from '@nestjs/common';
import { LimiteRequisicoesGuard } from '../common/limite-requisicoes';
import { AdminDenunciasController, DenunciasController } from './denuncias.controller';
import { DenunciasService } from './denuncias.service';

@Module({
  controllers: [DenunciasController, AdminDenunciasController],
  providers: [DenunciasService, LimiteRequisicoesGuard],
  exports: [LimiteRequisicoesGuard],
})
export class DenunciasModule {}
