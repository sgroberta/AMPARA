import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';
import { SCHEMA_SQL } from './schema';

// bigint (COUNT, BIGSERIAL) -> number; NUMERIC -> number; DATE -> 'AAAA-MM-DD' (sem fuso)
types.setTypeParser(20, (v) => Number(v));
types.setTypeParser(1700, (v) => Number(v));
types.setTypeParser(1082, (v) => v);

const LOCK_MIGRACAO = 7_310_042;

/**
 * Monta a configuração do pool a partir de DATABASE_URL (ou POSTGRES_URL, que a Vercel
 * cria nas integrações com Neon/Supabase). O parâmetro sslmode da URL é removido e o
 * SSL é decidido aqui, para o comportamento ser sempre o mesmo:
 *   DATABASE_SSL=disable    -> sem SSL
 *   DATABASE_SSL=no-verify  -> SSL sem validar o certificado
 *   (padrão)                -> SSL validado, exceto em localhost
 */
export function configuracaoDoPool(env: NodeJS.ProcessEnv = process.env) {
  const bruta = env.DATABASE_URL || env.POSTGRES_URL || env.POSTGRES_URL_NON_POOLING;
  if (!bruta) {
    throw new Error('Defina DATABASE_URL com a string de conexão do PostgreSQL.');
  }
  const url = new URL(bruta);
  const sslmodeUrl = url.searchParams.get('sslmode');
  ['sslmode', 'uselibpqcompat', 'sslcert', 'sslkey', 'sslrootcert'].forEach((p) => url.searchParams.delete(p));

  const local = ['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(url.hostname);
  let ssl: false | { rejectUnauthorized: boolean };
  if (env.DATABASE_SSL === 'disable' || sslmodeUrl === 'disable') ssl = false;
  else if (env.DATABASE_SSL === 'no-verify') ssl = { rejectUnauthorized: false };
  else ssl = local && !sslmodeUrl ? false : { rejectUnauthorized: true };

  return {
    connectionString: url.toString(),
    ssl,
    max: Number(env.DATABASE_POOL_MAX) || 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  };
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Database');
  private pool?: Pool;

  /** Pool criado sob demanda: em serverless cada instância mantém o seu. */
  private obterPool(): Pool {
    if (!this.pool) {
      this.pool = new Pool(configuracaoDoPool());
      this.pool.on('error', (e) => this.log.error(`Erro no pool: ${e.message}`));
    }
    return this.pool;
  }

  async onModuleInit() {
    if (process.env.DATABASE_AUTO_MIGRATE === '0') return;
    await this.migrar();
  }

  async onApplicationShutdown() {
    await this.pool?.end();
  }

  /** Cria as tabelas que faltam. Segura contra execuções simultâneas (várias instâncias subindo juntas). */
  async migrar() {
    await this.transacao(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_MIGRACAO]);
      await c.query(SCHEMA_SQL);
    });
  }

  query<T extends QueryResultRow = any>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    return this.obterPool().query<T>(sql, params as any[]);
  }

  async transacao<T>(fn: (cliente: PoolClient) => Promise<T>): Promise<T> {
    const cliente = await this.obterPool().connect();
    try {
      await cliente.query('BEGIN');
      const resultado = await fn(cliente);
      await cliente.query('COMMIT');
      return resultado;
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      cliente.release();
    }
  }
}
