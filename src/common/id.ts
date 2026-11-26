import { NotFoundException } from '@nestjs/common';

/** Converte o :id da rota; id inválido vira 404 (não existe esse registro). */
export function idDaRota(valor: string, mensagem: string): number {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n < 1) throw new NotFoundException(mensagem);
  return n;
}
