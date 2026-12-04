import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AtualizarEstatisticaDto, CriarEstatisticaDto, TipoEstatistica } from './dto';

export interface Estatistica {
  id: number;
  tipo: TipoEstatistica;
  rotulo: string;
  valor: number;
  unidade: string;
  fonte: string;
  ano: number | null;
  ordem: number;
  publicado: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

const COLUNAS = 'id, tipo, rotulo, valor, unidade, fonte, ano, ordem, publicado, criado_em, atualizado_em';

function validarRegras(e: Pick<Estatistica, 'valor' | 'unidade'>) {
  if (e.unidade === '%' && (e.valor < 0 || e.valor > 100)) {
    throw new BadRequestException('Percentual deve estar entre 0 e 100.');
  }
}

@Injectable()
export class EstatisticasService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  /**
   * Resposta pública de GET /api/estatisticas (somente itens publicados).
   * `total` e `por_tipo` mantêm o formato que o estatistica.js já lê: quando não há nenhum item
   * publicado, `por_tipo` vem vazio e o front continua mostrando o gráfico de exemplo.
   */
  async publicas() {
    const r = await this.db.query<Estatistica>(
      `SELECT ${COLUNAS} FROM estatisticas WHERE publicado ORDER BY ordem, id`,
    );
    const grafico = r.rows.filter((e) => e.tipo === 'grafico');
    const destaques = r.rows.filter((e) => e.tipo === 'destaque');
    const atualizacoes = r.rows.map((e) => e.atualizado_em.getTime());

    return {
      total: grafico.length,
      por_tipo: grafico.map((e) => ({ nome: e.rotulo, total: e.valor, unidade: e.unidade, ano: e.ano, fonte: e.fonte })),
      destaques: destaques.map((e) => ({ rotulo: e.rotulo, valor: e.valor, unidade: e.unidade, ano: e.ano, fonte: e.fonte })),
      fontes: [...new Set(r.rows.map((e) => e.fonte))],
      atualizado_em: atualizacoes.length ? new Date(Math.max(...atualizacoes)).toISOString() : null,
    };
  }

  async listarTodas() {
    const r = await this.db.query<Estatistica>(`SELECT ${COLUNAS} FROM estatisticas ORDER BY tipo, ordem, id`);
    return r.rows;
  }

  private async obter(id: number): Promise<Estatistica> {
    const r = await this.db.query<Estatistica>(`SELECT ${COLUNAS} FROM estatisticas WHERE id = $1`, [id]);
    if (!r.rowCount) throw new NotFoundException('Dado não encontrado.');
    return r.rows[0];
  }

  async criar(dto: CriarEstatisticaDto) {
    const e = { unidade: '', ano: null, ordem: 0, publicado: false, ...semUndefined(dto) } as CriarEstatisticaDto &
      Pick<Estatistica, 'unidade' | 'ano' | 'ordem' | 'publicado'>;
    validarRegras({ valor: e.valor, unidade: e.unidade });
    const r = await this.db.query<Estatistica>(
      `INSERT INTO estatisticas (tipo, rotulo, valor, unidade, fonte, ano, ordem, publicado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${COLUNAS}`,
      [e.tipo, e.rotulo, e.valor, e.unidade, e.fonte, e.ano, e.ordem, e.publicado],
    );
    return r.rows[0];
  }

  async atualizar(id: number, dto: AtualizarEstatisticaDto) {
    const atual = await this.obter(id);
    const novo = { ...atual, ...semUndefined(dto) } as Estatistica;
    validarRegras(novo);
    const r = await this.db.query<Estatistica>(
      `UPDATE estatisticas
          SET tipo = $1, rotulo = $2, valor = $3, unidade = $4, fonte = $5, ano = $6, ordem = $7,
              publicado = $8, atualizado_em = now()
        WHERE id = $9
        RETURNING ${COLUNAS}`,
      [novo.tipo, novo.rotulo, novo.valor, novo.unidade, novo.fonte, novo.ano ?? null, novo.ordem, novo.publicado, id],
    );
    return r.rows[0];
  }

  async remover(id: number) {
    const r = await this.db.query('DELETE FROM estatisticas WHERE id = $1', [id]);
    if (!r.rowCount) throw new NotFoundException('Dado não encontrado.');
    return { ok: true };
  }
}

function semUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
