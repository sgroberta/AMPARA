import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CORES_RACAS, limiteTotalBytes, MOMENTOS, SERVICOS, StatusDenuncia, TIPOS } from '../config/constantes';
import { DatabaseService } from '../database/database.service';
import { ArquivoEnviado, conteudoConfere } from './arquivos';
import { formatarChave, gerarChave, hashChave, normalizarChave } from './chave';

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hojeISO = () => new Date().toISOString().slice(0, 10);

function dataValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

@Injectable()
export class DenunciasService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  // ---------- cria uma denúncia e devolve a chave única (protocolo)
  async criar(corpo: Record<string, unknown> = {}, arquivos: ArquivoEnviado[] = []) {
    const descricao = texto(corpo.descricao, 5000);
    const local = texto(corpo.local, 200);
    const data = texto(corpo.data, 10);
    const servico = texto(corpo.servico, 60);
    const momento = texto(corpo.momento, 60);
    const corRaca = texto(corpo.cor_raca, 20);
    const tipos = [...new Set([].concat((corpo.tipos as any) ?? []).map((t) => texto(t, 80)).filter(Boolean))];

    if (data) {
      if (!dataValida(data)) throw new BadRequestException('Data inválida.');
      if (data > hojeISO()) throw new BadRequestException('A data da ocorrência não pode ser futura.');
    }
    if (servico && !(SERVICOS as readonly string[]).includes(servico)) throw new BadRequestException('Tipo de serviço inválido.');
    if (momento && !(MOMENTOS as readonly string[]).includes(momento)) throw new BadRequestException('Momento do atendimento inválido.');
    if (corRaca && !(CORES_RACAS as readonly string[]).includes(corRaca)) throw new BadRequestException('Cor/raça inválida.');
    if (tipos.some((t) => !(TIPOS as readonly string[]).includes(t))) throw new BadRequestException('Tipo de violência inválido.');

    if (arquivos.some((f) => !conteudoConfere(f.buffer, f.mimetype))) {
      throw new BadRequestException('Um dos arquivos não corresponde ao tipo informado.');
    }
    const max = limiteTotalBytes();
    if (arquivos.reduce((soma, f) => soma + f.size, 0) > max) {
      throw new BadRequestException(`Os arquivos somam mais de ${Math.round(max / 1024 / 1024)} MB. Envie menos arquivos ou arquivos menores.`);
    }

    // todos os campos são opcionais, mas uma denúncia totalmente vazia não faz sentido
    if (!descricao && !local && !data && !servico && !momento && !tipos.length && !arquivos.length) {
      throw new BadRequestException('Preencha ao menos um campo para enviar a denúncia.');
    }

    const hoje = hojeISO();
    const chave = await this.db.transacao(async (c) => {
      // a chave é aleatória; se (quase impossível) colidir, sorteia outra
      for (let tentativa = 0; tentativa < 5; tentativa++) {
        const candidata = gerarChave();
        const r = await c.query<{ id: number }>(
          `INSERT INTO denuncias (key_hash, criada_em, atualizada_em, descricao, "local", data_ocorrencia, servico, momento, cor_raca)
           VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (key_hash) DO NOTHING
           RETURNING id`,
          [hashChave(candidata), hoje, descricao || null, local || null, data || null, servico || null, momento || null, corRaca || null],
        );
        if (!r.rowCount) continue;

        const id = r.rows[0].id;
        if (tipos.length) {
          await c.query('INSERT INTO denuncia_tipos (denuncia_id, tipo) SELECT $1, unnest($2::text[])', [id, tipos]);
        }
        for (const f of arquivos) {
          await c.query('INSERT INTO evidencias (denuncia_id, mime, bytes, conteudo) VALUES ($1, $2, $3, $4)', [
            id,
            f.mimetype,
            f.size,
            f.buffer,
          ]);
        }
        return candidata;
      }
      throw new Error('Não foi possível gerar uma chave única.');
    });

    // a chave só é mostrada agora; não é possível recuperá-la depois
    return {
      protocolo: formatarChave(chave),
      aviso: 'Guarde este protocolo. Ele não pode ser recuperado e é a única forma de acompanhar a denúncia.',
    };
  }

  // ---------- acompanhar andamento
  async consultar(entrada: string) {
    const chave = normalizarChave(entrada);
    const r = chave
      ? await this.db.query<{ status: string; criada_em: string; atualizada_em: string }>(
          'SELECT status, criada_em, atualizada_em FROM denuncias WHERE key_hash = $1',
          [hashChave(chave)],
        )
      : null;
    if (!r?.rowCount) throw new NotFoundException('Protocolo não encontrado.');
    const d = r.rows[0];
    return { status: d.status, recebida_em: d.criada_em, atualizada_em: d.atualizada_em };
  }

  // ---------- administração
  async listarAdmin() {
    const r = await this.db.query(
      `SELECT d.id, d.criada_em, d.atualizada_em, d.status, d.descricao, d."local" AS local,
              d.data_ocorrencia, d.servico, d.momento, d.cor_raca,
              COALESCE((SELECT array_agg(t.tipo ORDER BY t.tipo) FROM denuncia_tipos t WHERE t.denuncia_id = d.id), '{}') AS tipos,
              COALESCE((SELECT json_agg(json_build_object('id', e.id, 'mime', e.mime, 'bytes', e.bytes) ORDER BY e.id)
                        FROM evidencias e WHERE e.denuncia_id = d.id), '[]'::json) AS evidencias
         FROM denuncias d
        ORDER BY d.id DESC
        LIMIT 500`,
    );
    return r.rows;
  }

  async atualizarStatus(id: number, status: StatusDenuncia) {
    const r = await this.db.query('UPDATE denuncias SET status = $1, atualizada_em = $2 WHERE id = $3', [status, hojeISO(), id]);
    if (!r.rowCount) throw new NotFoundException('Denúncia não encontrada.');
    return { ok: true };
  }

  /** Exclui a denúncia, seus tipos e seus anexos (ON DELETE CASCADE). */
  async remover(id: number) {
    const r = await this.db.query('DELETE FROM denuncias WHERE id = $1', [id]);
    if (!r.rowCount) throw new NotFoundException('Denúncia não encontrada.');
    return { ok: true };
  }

  async evidencia(id: number) {
    const r = await this.db.query<{ mime: string; conteudo: Buffer }>('SELECT mime, conteudo FROM evidencias WHERE id = $1', [id]);
    if (!r.rowCount) throw new NotFoundException('Arquivo não encontrado.');
    return r.rows[0];
  }
}
