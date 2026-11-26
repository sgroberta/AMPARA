import { BadRequestException, PayloadTooLargeException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, NextFunction, Request, Response } from 'express';
import { FiltroDeExcecoes } from './common/filtro-excecoes';
import { segurancaMiddleware } from './common/seguranca.middleware';

/** Lê JSON (até 20 KB) e traduz erros de leitura para o formato { erro } do resto da API. */
function leitorDeJson() {
  const ler = json({ limit: '20kb' });
  return (req: Request, res: Response, next: NextFunction) =>
    ler(req, res, (err?: any) => {
      if (!err) return next();
      next(
        err.type === 'entity.too.large'
          ? new PayloadTooLargeException('Requisição grande demais.')
          : new BadRequestException('JSON inválido.'),
      );
    });
}

/** Configuração comum à aplicação real (main.ts) e aos testes. */
export function configurarApp(app: NestExpressApplication) {
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  // sem logs de acesso de propósito: denúncia anônima não deve gravar IP
  app.use(segurancaMiddleware);
  app.use(leitorDeJson());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new FiltroDeExcecoes());
}
