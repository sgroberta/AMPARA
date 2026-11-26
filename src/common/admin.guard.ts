import { CanActivate, ExecutionContext, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

/** Rotas /api/admin exigem `Authorization: Bearer <ADMIN_TOKEN>`. Sem ADMIN_TOKEN, ficam desativadas. */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const esperado = process.env.ADMIN_TOKEN || '';
    if (!esperado) throw new NotFoundException('Não encontrado.');

    const req = contexto.switchToHttp().getRequest<Request>();
    const enviado = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');

    // compara os hashes (tamanho fixo) para não vazar o comprimento do token
    const a = createHash('sha256').update(enviado).digest();
    const b = createHash('sha256').update(esperado).digest();
    if (!timingSafeEqual(a, b)) throw new UnauthorizedException('Não autorizado.');
    return true;
  }
}
