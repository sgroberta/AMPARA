/* AMPARA – painel do Admin: curadoria dos dados da página Estatística */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const CHAVE_TOKEN = "ampara-admin-token";

  const AJUDA = {
    grafico:
      "Cada item vira uma barra do gráfico. A página dá ao gráfico o título “Denúncias por tipo de violência”: cadastre categorias de violência com seu valor. Itens publicados substituem o gráfico de exemplo.",
    destaque:
      "Número em destaque, com texto (ex.: 25 % + “das mulheres relataram…”). Fica guardado e disponível em /api/estatisticas; a página atual ainda mostra os três destaques fixos do design.",
  };

  let token = sessionStorage.getItem(CHAVE_TOKEN) || "";
  let itens = [];
  let editandoId = null;

  // ---------- API
  async function api(metodo, caminho, corpo) {
    const resp = await fetch("/api/admin" + caminho, {
      method: metodo,
      headers: Object.assign(
        { Authorization: "Bearer " + token },
        corpo ? { "Content-Type": "application/json" } : {}
      ),
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const e = new Error(json.erro || "Não foi possível concluir a ação.");
      e.status = resp.status;
      throw e;
    }
    return json;
  }

  function mensagem(elemento, texto, erro) {
    elemento.textContent = texto || "";
    elemento.classList.toggle("erro", Boolean(erro));
  }

  // ---------- entrada / saída
  function mostrar(logado) {
    $("entrada").hidden = logado;
    $("area").hidden = !logado;
  }

  async function entrar(novoToken) {
    token = novoToken;
    try {
      await carregar();
      sessionStorage.setItem(CHAVE_TOKEN, token);
      mostrar(true);
      mensagem($("msg-entrada"), "");
    } catch (e) {
      token = "";
      sessionStorage.removeItem(CHAVE_TOKEN);
      mostrar(false);
      mensagem(
        $("msg-entrada"),
        e.status === 401 ? "Token inválido."
          : e.status === 404 ? "Painel desativado: o servidor está sem ADMIN_TOKEN."
          : e.status === 429 ? "Muitas tentativas. Aguarde alguns minutos."
          : e.message,
        true
      );
    }
  }

  $("form-entrada").addEventListener("submit", (e) => {
    e.preventDefault();
    entrar($("token").value.trim());
  });

  $("btn-sair").addEventListener("click", () => {
    token = "";
    sessionStorage.removeItem(CHAVE_TOKEN);
    $("token").value = "";
    limparForm();
    mostrar(false);
  });

  // ---------- lista
  async function carregar() {
    itens = await api("GET", "/estatisticas");
    renderizar();
  }

  function formatarValor(i) {
    const n = Number(i.valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    const u = i.unidade ? (i.unidade === "%" ? " %" : " " + i.unidade) : "";
    return n + u + (i.ano ? " (" + i.ano + ")" : "");
  }

  function botao(rotulo, classe, aoClicar) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "botao botao-mini " + classe;
    b.textContent = rotulo;
    b.addEventListener("click", aoClicar);
    return b;
  }

  function celula(texto, classe) {
    const td = document.createElement("td");
    if (classe) td.className = classe;
    td.textContent = texto;
    return td;
  }

  function renderizar() {
    const corpo = $("linhas");
    corpo.replaceChildren();
    $("vazio").hidden = itens.length > 0;

    itens.forEach((i) => {
      const tr = document.createElement("tr");
      if (i.id === editandoId) tr.className = "em-edicao";

      const tdSituacao = document.createElement("td");
      const selo = document.createElement("span");
      selo.className = "selo " + (i.publicado ? "selo-publicado" : "selo-rascunho");
      selo.textContent = i.publicado ? "Publicado" : "Rascunho";
      tdSituacao.append(selo);

      const tdAcoes = document.createElement("td");
      tdAcoes.className = "botoes";
      tdAcoes.append(
        botao("Editar", "botao-claro", () => editar(i)),
        botao(i.publicado ? "Tirar do ar" : "Publicar", "botao-claro", () => alternar(i)),
        botao("Excluir", "botao-perigo", () => excluir(i))
      );

      tr.append(
        tdSituacao,
        celula(i.tipo === "grafico" ? "Gráfico" : "Destaque"),
        celula(i.rotulo),
        celula(formatarValor(i), "num"),
        celula(i.fonte, "fonte"),
        tdAcoes
      );
      corpo.append(tr);
    });
  }

  async function executar(acao, aviso) {
    mensagem($("msg-lista"), "");
    try {
      await acao();
      await carregar();
      if (aviso) mensagem($("msg-lista"), aviso);
    } catch (e) {
      if (e.status === 401) return $("btn-sair").click();
      mensagem($("msg-lista"), e.message, true);
    }
  }

  const alternar = (i) =>
    executar(
      () => api("PATCH", "/estatisticas/" + i.id, { publicado: !i.publicado }),
      i.publicado ? "Dado retirado da página." : "Dado publicado. A página pública atualiza em até 1 minuto."
    );

  function excluir(i) {
    if (!window.confirm("Excluir “" + i.rotulo + "”? Essa ação não pode ser desfeita.")) return;
    if (i.id === editandoId) limparForm();
    executar(() => api("DELETE", "/estatisticas/" + i.id), "Dado excluído.");
  }

  // ---------- formulário
  const form = $("form-dado");

  function atualizarAjuda() {
    $("ajuda-tipo").textContent = AJUDA[$("tipo").value];
  }
  $("tipo").addEventListener("change", atualizarAjuda);

  function limparForm() {
    editandoId = null;
    form.reset();
    $("t-form").textContent = "Novo dado";
    $("btn-salvar").textContent = "Salvar dado";
    $("btn-cancelar").hidden = true;
    mensagem($("msg-form"), "");
    atualizarAjuda();
    renderizar();
  }

  function editar(i) {
    editandoId = i.id;
    $("tipo").value = i.tipo;
    $("rotulo").value = i.rotulo;
    $("valor").value = i.valor;
    $("unidade").value = i.unidade || "";
    $("ano").value = i.ano || "";
    $("ordem").value = i.ordem;
    $("fonte").value = i.fonte;
    $("publicado").checked = i.publicado;
    $("t-form").textContent = "Editar dado";
    $("btn-salvar").textContent = "Salvar alterações";
    $("btn-cancelar").hidden = false;
    mensagem($("msg-form"), "");
    atualizarAjuda();
    renderizar();
    $("rotulo").focus();
  }

  $("btn-cancelar").addEventListener("click", limparForm);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    mensagem($("msg-form"), "");

    const valor = $("valor").value;
    const corpo = {
      tipo: $("tipo").value,
      rotulo: $("rotulo").value.trim(),
      valor: valor === "" ? null : Number(valor),
      unidade: $("unidade").value.trim(),
      ano: $("ano").value === "" ? null : Number($("ano").value),
      ordem: $("ordem").value === "" ? 0 : Number($("ordem").value),
      fonte: $("fonte").value.trim(),
      publicado: $("publicado").checked,
    };

    $("btn-salvar").disabled = true;
    try {
      if (editandoId) await api("PATCH", "/estatisticas/" + editandoId, corpo);
      else await api("POST", "/estatisticas", corpo);
      const avisoPublicado = corpo.publicado ? " A página pública atualiza em até 1 minuto." : "";
      limparForm();
      await carregar();
      mensagem($("msg-lista"), "Dado salvo." + avisoPublicado);
    } catch (err) {
      if (err.status === 401) return $("btn-sair").click();
      mensagem($("msg-form"), err.message, true);
    } finally {
      $("btn-salvar").disabled = false;
    }
  });

  // ---------- início
  atualizarAjuda();
  if (token) entrar(token);
})();
