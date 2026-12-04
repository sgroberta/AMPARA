import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Req, StreamableFile, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { AdminGuard } from '../common/admin.guard';
import { idDaRota } from '../common/id';
import { LimiteRequisicoes, LimiteRequisicoesGuard } from '../common/limite-requisicoes';
import { ArquivoEnviado } from './arquivos';
import { DenunciasService } from './denuncias.service';
import { AtualizarStatusDto } from './dto';
import { UploadArquivosInterceptor } from './upload.interceptor';

/** Rotas públicas: o front chama POST /api/denuncias e GET /api/denuncias/:protocolo. */
@Controller('api/denuncias')
export class DenunciasController {
  constructor(@Inject(DenunciasService) private readonly denuncias: DenunciasService) {}

  @Post()
  @UseGuards(LimiteRequisicoesGuard)
  @LimiteRequisicoes({
    nome: 'envio',
    limite: 10,
    janelaSegundos: 60 * 60,
    mensagem: 'Muitas denúncias enviadas deste dispositivo. Tente novamente mais tarde.',
  })
  @UseInterceptors(UploadArquivosInterceptor)
  criar(@Body() corpo: Record<string, unknown>, @Req() req: Request) {
    return this.denuncias.criar(corpo, ((req as any).files as ArquivoEnviado[]) ?? []);
  }

  @Get(':chave')
  @UseGuards(LimiteRequisicoesGuard)
  @LimiteRequisicoes({
    nome: 'consulta',
    limite: 30,
    janelaSegundos: 15 * 60,
    mensagem: 'Muitas consultas. Aguarde alguns minutos.',
  })
  consultar(@Param('chave') chave: string) {
    return this.denuncias.consultar(chave);
  }
}

/** Rotas de administração (Authorization: Bearer <ADMIN_TOKEN>). */
@Controller('api/admin')
@UseGuards(LimiteRequisicoesGuard, AdminGuard)
@LimiteRequisicoes({
  nome: 'admin',
  limite: 300,
  janelaSegundos: 15 * 60,
  mensagem: 'Muitas requisições. Aguarde alguns minutos.',
})
export class AdminDenunciasController {
  constructor(@Inject(DenunciasService) private readonly denuncias: DenunciasService) {}

  @Get('denuncias')
  listar() {
    return this.denuncias.listarAdmin();
  }

  @Patch('denuncias/:id')
  atualizarStatus(@Param('id') id: string, @Body() dto: AtualizarStatusDto) {
    return this.denuncias.atualizarStatus(idDaRota(id, 'Denúncia não encontrada.'), dto.status);
  }

  @Delete('denuncias/:id')
  remover(@Param('id') id: string) {
    return this.denuncias.remover(idDaRota(id, 'Denúncia não encontrada.'));
  }

  @Get('evidencias/:id')
  async baixarEvidencia(@Param('id') id: string) {
    const e = await this.denuncias.evidencia(idDaRota(id, 'Arquivo não encontrado.'));
    return new StreamableFile(e.conteudo, { type: e.mime, disposition: 'attachment' });
  }
}
