import { Body, Controller, Delete, Get, Header, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../common/admin.guard';
import { idDaRota } from '../common/id';
import { LimiteRequisicoes, LimiteRequisicoesGuard } from '../common/limite-requisicoes';
import { AtualizarEstatisticaDto, CriarEstatisticaDto } from './dto';
import { EstatisticasService } from './estatisticas.service';

/** Pública: alimenta o gráfico da página Estatística (somente dados publicados pelo Admin). */
@Controller('api/estatisticas')
export class EstatisticasController {
  constructor(@Inject(EstatisticasService) private readonly estatisticas: EstatisticasService) {}

  @Get()
  // a CDN da Vercel guarda por 60 s, então uma alteração do Admin aparece em até 1 minuto
  @Header('Cache-Control', 'public, max-age=0, s-maxage=60')
  publicas() {
    return this.estatisticas.publicas();
  }
}

/** Curadoria: somente o Admin (Authorization: Bearer <ADMIN_TOKEN>) cria, edita, publica e remove. */
@Controller('api/admin/estatisticas')
@UseGuards(LimiteRequisicoesGuard, AdminGuard)
@LimiteRequisicoes({
  nome: 'admin',
  limite: 300,
  janelaSegundos: 15 * 60,
  mensagem: 'Muitas requisições. Aguarde alguns minutos.',
})
export class AdminEstatisticasController {
  constructor(@Inject(EstatisticasService) private readonly estatisticas: EstatisticasService) {}

  @Get()
  listar() {
    return this.estatisticas.listarTodas();
  }

  @Post()
  criar(@Body() dto: CriarEstatisticaDto) {
    return this.estatisticas.criar(dto);
  }

  @Patch(':id')
  atualizar(@Param('id') id: string, @Body() dto: AtualizarEstatisticaDto) {
    return this.estatisticas.atualizar(idDaRota(id, 'Dado não encontrado.'), dto);
  }

  @Delete(':id')
  remover(@Param('id') id: string) {
    return this.estatisticas.remover(idDaRota(id, 'Dado não encontrado.'));
  }
}
