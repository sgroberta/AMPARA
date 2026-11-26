import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHmac, randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import { DatabaseService } from '../database/database.service';

export interface OpcoesLimite {
  nome: string;
  limite: number;
  janelaSegundos: number;
  mensagem: string;
}

const CHAVE_METADADO = 'ampara:limite-requisicoes';
export const LimiteRequisicoes = (opcoes: OpcoesLimite) => SetMetadata(CHAVE_METADADO, opcoes);

// Em serverless não existe memória compartilhada entre instâncias; por isso o contador fica no
// PostgreSQL. Só o HMAC do IP (com segredo do servidor) é gravado, por janela de tempo, e some depois.
const segredoPadrao = randomBytes(32).toString('hex');
const segredo = () => process.env.RATE_LIMIT_SECRET || process.env.ADMIN_TOKEN || segredoPadrao;

export function ipDoCliente(req: Request): string {
  if (process.env.VERCEL || process.env.TRUST_PROXY) {
    const real = req.headers['x-real-ip'];
    const xff = req.headers['x-forwarded-for'];
    const valor = (Array.isArray(real) ? real[0] : real) || (typeof xff === 'string' ? xff.split(',')[0] : undefined);
    if (valor) return valor.trim();
  }
  return req.socket?.remoteAddress || 'desconhecido';
}

@Injectable()
export class LimiteRequisicoesGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const opcoes = this.reflector.getAllAndOverride<OpcoesLimite | undefined>(CHAVE_METADADO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!opcoes) return true;

    const http = contexto.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const chave = createHmac('sha256', segredo()).update(ipDoCliente(req)).digest('hex').slice(0, 32);
    const agora = Math.floor(Date.now() / 1000);
    const janela = Math.floor(agora / opcoes.janelaSegundos);
    const fimDaJanela = (janela + 1) * opcoes.janelaSegundos;

    const r = await this.db.query<{ contagem: number }>(
      `INSERT INTO limite_requisicoes (nome, chave, janela, contagem, expira_em)
       VALUES ($1, $2, $3, 1, to_timestamp($4))
       ON CONFLICT (nome, chave, janela) DO UPDATE SET contagem = limite_requisicoes.contagem + 1
       RETURNING contagem`,
      [opcoes.nome, chave, janela, fimDaJanela + 3600],
    );

    // limpeza ocasional de janelas antigas
    if (Math.random() < 0.02) {
      this.db.query('DELETE FROM limite_requisicoes WHERE expira_em < now()').catch(() => undefined);
    }

    if (r.rows[0].contagem > opcoes.limite) {
      res.setHeader('Retry-After', String(Math.max(1, fimDaJanela - agora)));
      throw new HttpException(opcoes.mensagem, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
