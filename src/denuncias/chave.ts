import { createHash, randomBytes } from 'crypto';

// 32 símbolos (sem 0/O/1/I) e 16 posições = 80 bits de aleatoriedade.
// Como 256 é múltiplo de 32, "byte & 31" não gera viés.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function gerarChave(): string {
  let s = '';
  for (const b of randomBytes(16)) s += ALFABETO[b & 31];
  return s; // 16 caracteres
}

export function formatarChave(s: string): string {
  return 'AMPA-' + s.match(/.{4}/g)!.join('-');
}

export function normalizarChave(entrada: unknown): string | null {
  let s = String(entrada ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.startsWith('AMPA') && s.length === 20) s = s.slice(4);
  return /^[A-HJ-NP-Z2-9]{16}$/.test(s) ? s : null;
}

export const hashChave = (s: string): string => createHash('sha256').update(s).digest('hex');
