import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { configurarApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  configurarApp(app);

  // Na Vercel o front (pasta public/) é servido pela CDN e o express.static é ignorado.
  // Localmente (npm run start:dev) o próprio Nest entrega o site.
  if (!process.env.VERCEL) {
    app.useStaticAssets(join(process.cwd(), 'public'), { index: 'index.html', dotfiles: 'ignore' });
  }

  const porta = Number(process.env.PORT) || 3000;
  await app.listen(porta);
  if (!process.env.VERCEL) {
    console.log(`AMPARA rodando em http://localhost:${porta}`);
    if (!process.env.ADMIN_TOKEN) console.log('Aviso: ADMIN_TOKEN não definido; rotas /api/admin ficam desativadas.');
  }
}

bootstrap();
