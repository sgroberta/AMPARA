import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/ampara_test';
process.env.ADMIN_TOKEN = 'token-de-teste';

import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/app.setup';
import { DatabaseService } from '../src/database/database.service';
import { formatarChave, gerarChave, normalizarChave } from '../src/denuncias/chave';

const admin = { Authorization: 'Bearer token-de-teste' };
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('AMPARA (NestJS + PostgreSQL)', () => {
  let app: NestExpressApplication;
  let db: DatabaseService;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    db = app.get(DatabaseService);
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await db.query('TRUNCATE denuncias, estatisticas, limite_requisicoes RESTART IDENTITY CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('chave única', () => {
    it('gera chaves únicas e no formato esperado', () => {
      const set = new Set(Array.from({ length: 5000 }, gerarChave));
      expect(set.size).toBe(5000);
      expect(normalizarChave(formatarChave(gerarChave()))).toBeTruthy();
      expect(normalizarChave('abc')).toBeNull();
    });
  });

  describe('denúncias', () => {
    it('recusa denúncia vazia', async () => {
      const r = await http.post('/api/denuncias').field('x', '');
      expect(r.status).toBe(400);
      expect(r.body.erro).toMatch(/ao menos um campo/);
    });

    it('cria denúncia com arquivo, guarda só o hash e permite consultar o status', async () => {
      const r = await http
        .post('/api/denuncias')
        .field('descricao', 'Relato de teste <b>x</b>')
        .field('local', 'Hospital X')
        .field('data', '2026-01-10')
        .field('servico', 'Público (SUS)')
        .field('momento', 'Parto')
        .field('cor_raca', 'Parda')
        .field('tipos', 'Falta de informação')
        .field('tipos', 'Negativa de acompanhante')
        .attach('arquivos', PNG, { filename: 'meu-nome-real.png', contentType: 'image/png' });
      expect(r.status).toBe(201);
      expect(r.body.protocolo).toMatch(/^AMPA(-[A-HJ-NP-Z2-9]{4}){4}$/);

      const segunda = await http.post('/api/denuncias').field('local', 'UBS').field('tipos', 'Outro');
      expect(segunda.status).toBe(201);
      expect(segunda.body.protocolo).not.toBe(r.body.protocolo);

      // a chave NÃO fica no banco
      const todas = JSON.stringify((await db.query('SELECT * FROM denuncias')).rows);
      expect(todas).not.toContain(r.body.protocolo.replace(/-/g, '').slice(4));

      // evidência guardada sem nome original
      const ev = await db.query('SELECT * FROM evidencias');
      expect(ev.rowCount).toBe(1);
      expect(JSON.stringify(ev.rows[0])).not.toContain('meu-nome-real');
      expect(Buffer.compare(ev.rows[0].conteudo, PNG)).toBe(0);

      expect((await db.query('SELECT cor_raca FROM denuncias ORDER BY id LIMIT 1')).rows[0].cor_raca).toBe('Parda');

      // consulta (aceita minúsculas e sem hífen)
      const c = await http.get('/api/denuncias/' + r.body.protocolo.toLowerCase().replace(/-/g, ''));
      expect(c.status).toBe(200);
      expect(c.body.status).toBe('recebida');
      expect(c.body.recebida_em).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect((await http.get('/api/denuncias/AMPA-AAAA-AAAA-AAAA-AAAA')).status).toBe(404);
    });

    it('valida campos e arquivos', async () => {
      expect((await http.post('/api/denuncias').field('data', '2999-01-01')).status).toBe(400);
      expect((await http.post('/api/denuncias').field('data', '2026-02-31')).status).toBe(400);
      expect((await http.post('/api/denuncias').field('tipos', 'inventado')).status).toBe(400);
      expect((await http.post('/api/denuncias').field('servico', 'inventado')).status).toBe(400);
      expect((await http.post('/api/denuncias').field('cor_raca', 'inventada')).status).toBe(400);

      const falso = await http
        .post('/api/denuncias')
        .field('local', 'x')
        .attach('arquivos', Buffer.from('não sou png'), { filename: 'a.png', contentType: 'image/png' });
      expect(falso.status).toBe(400);
      expect(falso.body.erro).toMatch(/não corresponde/);

      const exe = await http
        .post('/api/denuncias')
        .field('local', 'x')
        .attach('arquivos', Buffer.from('MZ'), { filename: 'a.exe', contentType: 'application/x-msdownload' });
      expect(exe.status).toBe(400);
      expect(exe.body.erro).toMatch(/Tipo de arquivo/);

      expect((await db.query('SELECT 1 FROM denuncias')).rowCount).toBe(0);
    });

    it('limita quantidade e tamanho dos arquivos', async () => {
      let req = http.post('/api/denuncias').field('local', 'x');
      for (let i = 0; i < 6; i++) req = req.attach('arquivos', PNG, { filename: `${i}.png`, contentType: 'image/png' });
      const muitos = await req;
      expect(muitos.status).toBe(400);
      expect(muitos.body.erro).toMatch(/no máximo 5/);

      const grande = Buffer.concat([PNG, Buffer.alloc(4.5 * 1024 * 1024)]);
      const r = await http
        .post('/api/denuncias')
        .field('local', 'x')
        .attach('arquivos', grande, { filename: 'g.png', contentType: 'image/png' });
      expect(r.status).toBe(400);
      expect(r.body.erro).toMatch(/muito grande/);
    });

    it('aplica limite de envios por origem (10 por hora)', async () => {
      for (let i = 0; i < 10; i++) {
        expect((await http.post('/api/denuncias').field('local', 'UBS')).status).toBe(201);
      }
      const r = await http.post('/api/denuncias').field('local', 'UBS');
      expect(r.status).toBe(429);
      expect(r.body.erro).toMatch(/Muitas denúncias/);
      expect(r.headers['retry-after']).toBeDefined();
      // só um HMAC do IP é gravado, nunca o IP
      const guardado = JSON.stringify((await db.query('SELECT * FROM limite_requisicoes')).rows);
      expect(guardado).not.toMatch(/127\.0\.0\.1|::1/);
    });
  });

  describe('administração de denúncias', () => {
    it('exige token e permite listar, mudar status e baixar evidência', async () => {
      const criada = await http
        .post('/api/denuncias')
        .field('local', 'Hospital X')
        .field('tipos', 'Outro')
        .attach('arquivos', PNG, { filename: 'a.png', contentType: 'image/png' });

      expect((await http.get('/api/admin/denuncias')).status).toBe(401);
      expect((await http.get('/api/admin/denuncias').set('Authorization', 'Bearer errado')).status).toBe(401);

      const lista = await http.get('/api/admin/denuncias').set(admin);
      expect(lista.status).toBe(200);
      expect(lista.body).toHaveLength(1);
      expect(lista.body[0]).not.toHaveProperty('key_hash');
      expect(lista.body[0].tipos).toEqual(['Outro']);
      expect(lista.body[0].local).toBe('Hospital X');
      expect(lista.body[0].cor_raca).toBeNull();
      expect(lista.body[0].evidencias).toHaveLength(1);

      const ruim = await http.patch(`/api/admin/denuncias/${lista.body[0].id}`).set(admin).send({ status: 'xyz' });
      expect(ruim.status).toBe(400);
      const ok = await http.patch(`/api/admin/denuncias/${lista.body[0].id}`).set(admin).send({ status: 'em_analise' });
      expect(ok.status).toBe(200);
      expect((await http.patch('/api/admin/denuncias/999999').set(admin).send({ status: 'concluida' })).status).toBe(404);
      expect((await http.get('/api/denuncias/' + criada.body.protocolo)).body.status).toBe('em_analise');

      const arq = await http
        .get(`/api/admin/evidencias/${lista.body[0].evidencias[0].id}`)
        .set(admin)
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on('data', (c: Buffer) => partes.push(c));
          res.on('end', () => cb(null, Buffer.concat(partes)));
        });
      expect(arq.status).toBe(200);
      expect(arq.headers['content-type']).toMatch(/image\/png/);
      expect(arq.headers['content-disposition']).toMatch(/attachment/);
      expect(Buffer.compare(arq.body, PNG)).toBe(0);
    });
  });

  describe('administração: exclusão', () => {
    it('exclui a denúncia junto com os anexos e exige token', async () => {
      await http.post('/api/denuncias').field('local', 'UBS').field('tipos', 'Outro').attach('arquivos', PNG, { filename: 'a.png', contentType: 'image/png' });
      const [d] = (await http.get('/api/admin/denuncias').set(admin)).body;
      expect((await http.delete(`/api/admin/denuncias/${d.id}`)).status).toBe(401);
      expect((await http.delete(`/api/admin/denuncias/${d.id}`).set(admin)).status).toBe(200);
      expect((await http.delete(`/api/admin/denuncias/${d.id}`).set(admin)).status).toBe(404);
      expect((await db.query('SELECT 1 FROM evidencias')).rowCount).toBe(0);
      expect((await db.query('SELECT 1 FROM denuncia_tipos')).rowCount).toBe(0);
    });
  });

  describe('estatísticas (curadoria pelo Admin)', () => {
    const grafico = (extra = {}) => ({
      tipo: 'grafico',
      rotulo: 'Agressão verbal ou humilhação',
      valor: 40,
      fonte: 'Pesquisa X, 2024',
      ...extra,
    });

    it('público: sem dados publicados devolve estrutura vazia (o front mantém o gráfico de exemplo)', async () => {
      const r = await http.get('/api/estatisticas');
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(0);
      expect(r.body.por_tipo).toEqual([]);
      expect(r.body.destaques).toEqual([]);
    });

    it('só o Admin escreve', async () => {
      expect((await http.post('/api/admin/estatisticas').send(grafico())).status).toBe(401);
      expect((await http.get('/api/admin/estatisticas')).status).toBe(401);
      expect((await http.delete('/api/admin/estatisticas/1')).status).toBe(401);
    });

    it('rascunho não aparece; publicado aparece no formato que o front lê', async () => {
      const a = await http.post('/api/admin/estatisticas').set(admin).send(grafico({ ordem: 2 }));
      expect(a.status).toBe(201);
      expect(a.body.publicado).toBe(false);
      const b = await http
        .post('/api/admin/estatisticas')
        .set(admin)
        .send(grafico({ rotulo: 'Falta de informação', valor: 61.5, ordem: 1, publicado: true }));
      const d = await http
        .post('/api/admin/estatisticas')
        .set(admin)
        .send({ tipo: 'destaque', rotulo: 'das mulheres relataram algum tipo de violência', valor: 25, unidade: '%', ano: 2024, fonte: 'Fundação Y', publicado: true });
      expect(b.status).toBe(201);
      expect(d.status).toBe(201);

      let pub = (await http.get('/api/estatisticas')).body;
      expect(pub.total).toBe(1);
      expect(pub.por_tipo).toEqual([{ nome: 'Falta de informação', total: 61.5, unidade: '', ano: null, fonte: 'Pesquisa X, 2024' }]);
      expect(pub.destaques).toHaveLength(1);
      expect(pub.destaques[0]).toMatchObject({ valor: 25, unidade: '%', ano: 2024 });
      expect(pub.fontes).toEqual(expect.arrayContaining(['Pesquisa X, 2024', 'Fundação Y']));

      // publicar o rascunho e checar a ordem
      const p = await http.patch(`/api/admin/estatisticas/${a.body.id}`).set(admin).send({ publicado: true });
      expect(p.status).toBe(200);
      expect(p.body.rotulo).toBe('Agressão verbal ou humilhação'); // campos não enviados são preservados
      pub = (await http.get('/api/estatisticas')).body;
      expect(pub.por_tipo.map((x: any) => x.nome)).toEqual(['Falta de informação', 'Agressão verbal ou humilhação']);

      // despublicar e remover
      await http.patch(`/api/admin/estatisticas/${a.body.id}`).set(admin).send({ publicado: false });
      expect((await http.get('/api/estatisticas')).body.por_tipo).toHaveLength(1);
      expect((await http.delete(`/api/admin/estatisticas/${b.body.id}`).set(admin)).status).toBe(200);
      expect((await http.delete(`/api/admin/estatisticas/${b.body.id}`).set(admin)).status).toBe(404);
      expect((await http.get('/api/admin/estatisticas').set(admin)).body).toHaveLength(2);
    });

    it('valida a curadoria (fonte obrigatória, percentual 0–100, tipos e números)', async () => {
      const post = (corpo: object) => http.post('/api/admin/estatisticas').set(admin).send(corpo);
      expect((await post(grafico({ fonte: '' }))).status).toBe(400);
      expect((await post({ tipo: 'grafico', rotulo: 'x', valor: 1 })).status).toBe(400); // sem fonte
      expect((await post(grafico({ tipo: 'pizza' }))).status).toBe(400);
      expect((await post(grafico({ valor: 'muito' }))).status).toBe(400);
      expect((await post(grafico({ valor: -1 }))).status).toBe(400);
      const pct = await post(grafico({ valor: 150, unidade: '%' }));
      expect(pct.status).toBe(400);
      expect(pct.body.erro).toMatch(/entre 0 e 100/);
      const rotulo = await post(grafico({ rotulo: '   ' }));
      expect(rotulo.status).toBe(400);
      expect(rotulo.body).toHaveProperty('erro');
      // campos desconhecidos são descartados
      const extra = await post(grafico({ id: 99, hack: true }));
      expect(extra.status).toBe(201);
      expect(extra.body.id).not.toBe(99);
      expect(extra.body).not.toHaveProperty('hack');
      // PATCH que torna o percentual inválido
      const upd = await http.patch(`/api/admin/estatisticas/${extra.body.id}`).set(admin).send({ unidade: '%', valor: 101 });
      expect(upd.status).toBe(400);
      expect((await http.patch('/api/admin/estatisticas/abc').set(admin).send({ valor: 1 })).status).toBe(404);
    });
  });

  describe('geral', () => {
    it('rotas inexistentes e JSON inválido respondem no formato { erro }', async () => {
      const r = await http.get('/api/nao-existe');
      expect(r.status).toBe(404);
      expect(r.body.erro).toBe('Rota não encontrada.');
      const j = await http.post('/api/admin/estatisticas').set(admin).set('Content-Type', 'application/json').send('{quebrado');
      expect(j.status).toBe(400);
      expect(j.body.erro).toBe('JSON inválido.');
    });

    it('envia cabeçalhos de segurança e não expõe x-powered-by', async () => {
      const r = await http.get('/api/estatisticas');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-frame-options']).toBe('DENY');
      expect(r.headers['referrer-policy']).toBe('no-referrer');
      expect(r.headers['x-powered-by']).toBeUndefined();
    });
  });
});
