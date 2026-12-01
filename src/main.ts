import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { configurarApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  configurarApp(app);

    // O próprio Nest entrega o site (pasta public/), aqui e na Vercel: no deploy, a Vercel não
  // estava servindo a public/ pela CDN e as páginas davam 404. O caminho parte deste arquivo
  // (src/ ou dist/) pra funcionar igual nos dois lugares.
  app.useStaticAssets(join(__dirname, '..', 'public'), { index: 'index.html', dotfiles: 'ignore' });

  const porta = Number(process.env.PORT) || 3000;
  await app.listen(porta);
  if (!process.env.VERCEL) {
    console.log(`AMPARA rodando em http://localhost:${porta}`);
    if (!process.env.ADMIN_TOKEN) console.log('Aviso: ADMIN_TOKEN não definido; rotas /api/admin ficam desativadas.');
  }
}

bootstrap();
