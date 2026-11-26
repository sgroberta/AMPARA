import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { DenunciasModule } from './denuncias/denuncias.module';
import { EstatisticasModule } from './estatisticas/estatisticas.module';

@Module({ imports: [DatabaseModule, DenunciasModule, EstatisticasModule] })
export class AppModule {}
