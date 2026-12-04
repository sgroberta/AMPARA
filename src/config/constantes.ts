export const TIPOS = [
  'Agressão verbal ou humilhação',
  'Procedimento sem consentimento',
  'Falta de informação',
  'Negativa de acompanhante',
  'Negativa de atendimento ou alívio da dor',
  'Outro',
] as const;

export const SERVICOS = ['Público (SUS)', 'Privado', 'Convênio / plano de saúde'] as const;

export const MOMENTOS = ['Pré-natal', 'Parto', 'Pós-parto', 'Aborto / perda gestacional'] as const;

/** Categorias de cor/raça do IBGE; o campo é de autodeclaração e opcional. */
export const CORES_RACAS = ['Preta', 'Parda', 'Indígena', 'Branca', 'Amarela'] as const;

export const STATUS = ['recebida', 'em_analise', 'encaminhada', 'concluida'] as const;
export type StatusDenuncia = (typeof STATUS)[number];

export const MAX_ARQUIVOS = 5;

/**
 * Funções da Vercel aceitam corpo de requisição de até 4,5 MB. Como o formulário envia
 * texto + arquivos na mesma requisição, o limite padrão (soma dos arquivos) é 4 MB.
 * Pode ser alterado com UPLOAD_MAX_TOTAL_MB (ex.: 10 em hospedagem sem esse limite).
 */
export function limiteTotalBytes(): number {
  const mb = Number(process.env.UPLOAD_MAX_TOTAL_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 4) * 1024 * 1024;
}

export const TIPOS_ARQUIVO: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
};
