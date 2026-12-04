# AMPARA

AMPARA é um software de denúncias para apoio a vítimas de violência obstétrica, sendo desenvolvido no IFRS Campus Rio Grande durante o ano de 2026.

**Stack:** front end estático (HTML/CSS/JS, pasta `public/`) + back end **NestJS** + banco **PostgreSQL**, pronto para a **Vercel**.

```
public/   site (index, informativo, estatistica, denuncia) + painel do Admin (admin.html)
src/      API NestJS (denúncias, estatísticas, administração)
test/     testes de ponta a ponta (Jest + Supertest, usam um PostgreSQL de verdade)
```

## Publicar na Vercel

1. Suba o repositório no GitHub e importe-o em **vercel.com/new**. A Vercel reconhece o NestJS sozinha (entrada `src/main.ts`, build `npm run build`) e serve a pasta `public/` pela CDN.
2. Crie o banco: no projeto, **Storage → Create Database → Neon** (Marketplace). A Vercel cadastra `DATABASE_URL` automaticamente. Use a conexão *pooled* (a que a integração entrega).
3. Em **Settings → Environment Variables**, adicione:
   - `ADMIN_TOKEN` – token do Admin (gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `RATE_LIMIT_SECRET` – outro valor aleatório, para o limite de envios
4. **Deploy.** As tabelas são criadas sozinhas no primeiro acesso (não há migração manual).
5. Em **Settings → Functions → Region**, escolha a região mais próxima do banco (ex.: São Paulo, se o banco estiver em `sa-east-1`).

O painel do Admin fica em **`/admin.html`** (abas **Denúncias** e **Estatísticas**).

## Rodar localmente

Requer Node.js 22 e um PostgreSQL.

```bash
docker compose up -d        # PostgreSQL local (ou use o seu)
cp .env.example .env        # preencha ADMIN_TOKEN e RATE_LIMIT_SECRET
npm install
npm run dev                 # http://localhost:3000
npm test                    # usa o banco ampara_test (TEST_DATABASE_URL para trocar)
```

## Painel do Admin: gestão das denúncias

Na aba **Denúncias** do `/admin.html`:

- contadores por situação (clique para filtrar) e busca por local, tipo ou trecho do relato;
- ao abrir uma denúncia, aparecem todos os dados informados (datas, local, serviço, momento, tipos, relato) e os anexos (visualizar imagem/PDF e baixar);
- a situação (`recebida`, `em_analise`, `encaminhada`, `concluida`) é alterada ali e passa a aparecer para quem consultar o protocolo;
- é possível excluir uma denúncia (apaga também os anexos). A lista traz as 500 mais recentes.

## Estatísticas: curadoria pelo Admin

A página **Estatística** só mostra dados **cadastrados e publicados pelo Admin**; nada é calculado automaticamente a partir das denúncias (assim, nenhum número sai sem revisão e sem fonte).

No painel `/admin.html` (entre com o `ADMIN_TOKEN`):

- cada dado tem **rótulo, valor, unidade, ano, posição e fonte** (a fonte é obrigatória);
- dados novos entram como **rascunho** e só aparecem na página depois de **publicados**;
- percentuais (`%`) precisam estar entre 0 e 100;
- enquanto nada estiver publicado, a página continua mostrando o gráfico e os destaques de exemplo;
- ao publicar itens de **gráfico**, a página mostra barras com rótulo, valor e fonte; ao publicar **destaques**, eles substituem os três de exemplo.

A resposta pública `GET /api/estatisticas` mantém o formato que o `estatistica.js` já lê (`total`, `por_tipo`, agora com `unidade`, `ano` e `fonte` em cada item) e acrescenta `destaques`, `fontes` e `atualizado_em`. É cacheada na CDN por 60 s; uma alteração do Admin aparece em até 1 minuto.

## API

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/denuncias` | Cria denúncia (`multipart/form-data`: `descricao`, `local`, `data`, `servico`, `momento`, `cor_raca` (Preta, Parda, Indígena, Branca ou Amarela; opcional), `tipos[]`, `arquivos[]`). Devolve o **protocolo** único, ex.: `AMPA-7K3M-QX9D-H2TB-WN4R` |
| GET | `/api/denuncias/:protocolo` | Consulta o status (`recebida`, `em_analise`, `encaminhada`, `concluida`) |
| GET | `/api/estatisticas` | Dados publicados da página Estatística |
| GET | `/api/admin/estatisticas` | Lista todos os dados (inclusive rascunhos) |
| POST | `/api/admin/estatisticas` | Cadastra um dado |
| PATCH | `/api/admin/estatisticas/:id` | Edita / publica / despublica |
| DELETE | `/api/admin/estatisticas/:id` | Remove |
| GET | `/api/admin/denuncias` | Lista denúncias |
| PATCH | `/api/admin/denuncias/:id` | Altera o status: `{"status":"em_analise"}` |
| DELETE | `/api/admin/denuncias/:id` | Exclui a denúncia e seus anexos |
| GET | `/api/admin/evidencias/:id` | Baixa um arquivo anexado |

Rotas `/api/admin/*` exigem `Authorization: Bearer <ADMIN_TOKEN>`. Erros saem sempre como `{ "erro": "mensagem" }`.

### Anexos (limite da Vercel)

Funções da Vercel aceitam no máximo **4,5 MB por requisição** e não têm disco persistente. Por isso as evidências ficam no PostgreSQL e a **soma dos anexos de uma denúncia é limitada a 4 MB** (até 5 arquivos JPG, PNG, WEBP, GIF ou PDF, com checagem do conteúdo real). Para aumentar, use `UPLOAD_MAX_TOTAL_MB` junto com o recurso de corpo de até 20 MiB da Vercel (beta, variável `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`) ou envie os arquivos direto para um armazenamento de objetos.

### Anonimato e segurança

- Cada denúncia recebe uma chave aleatória de 80 bits; só o **hash SHA-256** é guardado, então a chave não pode ser recuperada do banco.
- Não há log de acesso, cookies nem armazenamento de IP; a data de criação é gravada sem hora; o nome original dos arquivos é descartado.
- O limite de envios (10 por hora) e de consultas (30 a cada 15 min) é feito no PostgreSQL, porque em ambiente serverless não há memória compartilhada. Só um **HMAC do IP** (com `RATE_LIMIT_SECRET`) é gravado, por janela de tempo, e apagado em seguida.
- O token do Admin é comparado em tempo constante, e as rotas `/api/admin` também têm limite de requisições.
- Faça backup do banco (o Neon mantém histórico; confira o plano contratado).
