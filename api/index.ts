// Função da Vercel que roda a API inteira (NestJS).
// O vercel.json manda todo /api/... pra cá; o site (pasta public/) é servido pela CDN, sem passar aqui.
// Localmente continua sendo src/main.ts (npm run dev), que entrega o site e a API juntos.
import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, type NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/app.setup';

// O Nest sobe uma vez por instância da função e é reaproveitado nas próximas requisições.
let servidor: Promise<express.Express> | undefined;

async function criarServidor() {
  const app = express();
  const nest = await NestFactory.create<NestExpressApplication>(AppModule, new ExpressAdapter(app), {
    logger: ['error', 'warn', 'log'],
  });
  configurarApp(nest);
  await nest.init();
  return app;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  // Se subir falhar (ex.: banco fora do ar), a próxima requisição tenta de novo
  servidor ??= criarServidor().catch((erro) => {
    servidor = undefined;
    throw erro;
  });
  const app = await servidor;
  app(req as any, res as any);
}
