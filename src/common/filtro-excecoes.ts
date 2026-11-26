import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Todas as respostas de erro saem como { erro: "mensagem" }, o formato que o front já espera
 * (denuncia.js lê `json.erro`).
 */
@Catch()
export class FiltroDeExcecoes implements ExceptionFilter {
  private readonly log = new Logger('Erro');

  catch(excecao: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let erro = 'Erro interno.';

    if (excecao instanceof HttpException) {
      status = excecao.getStatus();
      const corpo = excecao.getResponse() as any;
      const msg = typeof corpo === 'string' ? corpo : corpo?.message ?? excecao.message;
      erro = Array.isArray(msg) ? msg.join(' ') : String(msg);
      if (status === 404 && /^Cannot (GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)/.test(erro)) {
        erro = 'Rota não encontrada.';
      }
    } else if (excecao?.type === 'entity.parse.failed') {
      status = 400;
      erro = 'JSON inválido.';
    } else if (excecao?.type === 'entity.too.large') {
      status = 413;
      erro = 'Requisição grande demais.';
    } else if (typeof excecao?.status === 'number' && excecao.status >= 400 && excecao.status < 500) {
      status = excecao.status;
      erro = 'Requisição inválida.';
    } else {
      this.log.error(excecao?.stack || String(excecao));
    }

    if (!res.headersSent) res.status(status).json({ erro });
  }
}
