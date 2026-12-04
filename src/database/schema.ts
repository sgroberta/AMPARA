import { STATUS } from '../config/constantes';

const statusSql = STATUS.map((s) => `'${s}'`).join(', ');

/** Esquema idempotente: pode ser executado a cada inicialização. */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS denuncias (
  id              BIGSERIAL PRIMARY KEY,
  key_hash        TEXT NOT NULL UNIQUE,   -- SHA-256 da chave; a chave em si nunca é guardada
  criada_em       DATE NOT NULL,          -- só a data, sem hora, para reduzir rastreio
  atualizada_em   DATE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'recebida' CHECK (status IN (${statusSql})),
  descricao       TEXT,
  "local"         TEXT,
  data_ocorrencia DATE,
  servico         TEXT,
  momento         TEXT
);

-- Cor/raça autodeclarada (opcional). ALTER idempotente para bancos já existentes.
ALTER TABLE denuncias ADD COLUMN IF NOT EXISTS cor_raca TEXT;

CREATE TABLE IF NOT EXISTS denuncia_tipos (
  denuncia_id BIGINT NOT NULL REFERENCES denuncias(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS denuncia_tipos_denuncia_idx ON denuncia_tipos (denuncia_id);

-- Em hospedagem serverless não há disco persistente: as evidências ficam no banco.
-- Nome original do arquivo nunca é guardado.
CREATE TABLE IF NOT EXISTS evidencias (
  id          BIGSERIAL PRIMARY KEY,
  denuncia_id BIGINT NOT NULL REFERENCES denuncias(id) ON DELETE CASCADE,
  mime        TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  conteudo    BYTEA NOT NULL
);
CREATE INDEX IF NOT EXISTS evidencias_denuncia_idx ON evidencias (denuncia_id);

-- Dados da página Estatística, inseridos pelo Admin por curadoria.
CREATE TABLE IF NOT EXISTS estatisticas (
  id            BIGSERIAL PRIMARY KEY,
  tipo          TEXT NOT NULL CHECK (tipo IN ('grafico', 'destaque')),
  rotulo        TEXT NOT NULL,
  valor         NUMERIC(14,2) NOT NULL,
  unidade       TEXT NOT NULL DEFAULT '',
  fonte         TEXT NOT NULL,
  ano           SMALLINT,
  ordem         INTEGER NOT NULL DEFAULT 0,
  publicado     BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estatisticas_pub_idx ON estatisticas (publicado, tipo, ordem, id);

-- Limite de requisições: guarda só um HMAC do IP (com segredo do servidor) por janela de tempo.
CREATE TABLE IF NOT EXISTS limite_requisicoes (
  nome      TEXT NOT NULL,
  chave     TEXT NOT NULL,
  janela    BIGINT NOT NULL,
  contagem  INTEGER NOT NULL DEFAULT 0,
  expira_em TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (nome, chave, janela)
);
CREATE INDEX IF NOT EXISTS limite_requisicoes_expira_idx ON limite_requisicoes (expira_em);
`;
