/* AMPARA – painel do Admin: gestão das denúncias e curadoria da página Estatística */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const CHAVE_TOKEN = "ampara-admin-token";

  const STATUS = [
    { valor: "recebida", rotulo: "Recebida" },
    { valor: "em_analise", rotulo: "Em análise" },
    { valor: "encaminhada", rotulo: "Encaminhada" },
    { valor: "concluida", rotulo: "Concluída" },
  ];
  const ROTULO_STATUS = Object.fromEntries(STATUS.map((s) => [s.valor, s.rotulo]));
  const EXTENSAO = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "application/pdf": ".pdf" };
  const LIMITE_LISTA = 500; // o servidor devolve no máximo as 500 mais recentes

  const AJUDA = {
    grafico:
      "Cada item vira uma barra do gráfico da página Estatística, com o rótulo, o valor e a fonte. Itens publicados substituem o gráfico de exemplo. Use a mesma unidade em todas as barras.",
    destaque:
      "Número em destaque na página Estatística, com texto (ex.: 25 % + “das mulheres relataram…”). Quando houver ao menos um destaque publicado, eles substituem os três destaques de exemplo.",
  };

  let token = sessionStorage.getItem(CHAVE_TOKEN) || "";

  // ---------- API
  async function requisitar(metodo, caminho, corpo, tipoResposta) {
    const resp = await fetch("/api/admin" + caminho, {
      method: metodo,
      headers: Object.assign(
        { Authorization: "Bearer " + token },
        corpo ? { "Content-Type": "application/json" } : {}
      ),
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (!resp.ok) {
      const json = await resp.json().catch(() => ({}));
      const e = new Error(json.erro || "Não foi possível concluir a ação.");
      e.status = resp.status;
      throw e;
    }
    return tipoResposta === "blob" ? resp.blob() : resp.json().catch(() => ({}));
  }
  const api = (metodo, caminho, corpo) => requisitar(metodo, caminho, corpo);

  function mensagem(elemento, texto, erro) {
    elemento.textContent = texto || "";
    elemento.classList.toggle("erro", Boolean(erro));
  }

  // sessão expirada / token trocado: volta para a tela de entrada
  function tratarErro(e, destino) {
    if (e.status === 401) {
      $("btn-sair").click();
      return;
    }
    mensagem(destino, e.message, true);
  }

  function celula(texto, classe) {
    const td = document.createElement("td");
    if (classe) td.className = classe;
    td.textContent = texto;
    return td;
  }

  function botao(rotulo, classe, aoClicar) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "botao botao-mini " + classe;
    b.textContent = rotulo;
    b.addEventListener("click", aoClicar);
    return b;
  }

  function selo(texto, classe) {
    const s = document.createElement("span");
    s.className = "selo " + classe;
    s.textContent = texto;
    return s;
  }

  const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
  const tamanho = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB");

  // ---------- entrada / saída
  function mostrar(logado) {
    $("entrada").hidden = logado;
    $("area").hidden = !logado;
  }

  async function entrar(novoToken) {
    token = novoToken;
    try {
      await Promise.all([carregarDenuncias(), carregarEstatisticas()]);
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
    fecharDetalhe();
    denuncias = [];
    mostrar(false);
  });

  // ---------- abas
  const abas = [$("aba-denuncias"), $("aba-estatisticas")];
  const paineis = { "aba-denuncias": $("painel-denuncias"), "aba-estatisticas": $("painel-estatisticas") };

  function selecionarAba(aba) {
    abas.forEach((a) => {
      const ativa = a === aba;
      a.setAttribute("aria-selected", String(ativa));
      a.tabIndex = ativa ? 0 : -1;
      paineis[a.id].hidden = !ativa;
    });
  }
  abas.forEach((aba, i) => {
    aba.addEventListener("click", () => selecionarAba(aba));
    aba.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const prox = abas[(i + (e.key === "ArrowRight" ? 1 : abas.length - 1)) % abas.length];
      selecionarAba(prox);
      prox.focus();
    });
  });

  // =====================================================================
  //  DENÚNCIAS
  // =====================================================================
  let denuncias = [];
  let selecionadaId = null;
  let filtroStatus = "";
  let termoBusca = "";
  let urlsAbertas = []; // blobs criados para pré-visualização (liberados ao trocar de denúncia)

  const opcoesStatus = (select, comTodas) => {
    select.replaceChildren();
    if (comTodas) select.append(new Option("Todas", ""));
    STATUS.forEach((s) => select.append(new Option(s.rotulo, s.valor)));
  };
  opcoesStatus($("filtro-status"), true);
  opcoesStatus($("d-status"), false);

  async function carregarDenuncias() {
    denuncias = await api("GET", "/denuncias");
    renderizarResumo();
    renderizarDenuncias();
    if (selecionadaId) {
      const atual = denuncias.find((d) => d.id === selecionadaId);
      if (atual) preencherDetalhe(atual, false);
      else fecharDetalhe();
    }
  }

  function renderizarResumo() {
    const contagem = Object.fromEntries(STATUS.map((s) => [s.valor, 0]));
    denuncias.forEach((d) => { if (d.status in contagem) contagem[d.status]++; });

    const itens = [{ valor: "", rotulo: "Todas", n: denuncias.length }].concat(
      STATUS.map((s) => ({ valor: s.valor, rotulo: s.rotulo, n: contagem[s.valor] }))
    );
    const resumo = $("resumo");
    resumo.replaceChildren();
    itens.forEach((i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "resumo-item" + (i.valor === filtroStatus ? " ativo" : "");
      b.setAttribute("aria-pressed", String(i.valor === filtroStatus));
      const n = document.createElement("strong");
      n.textContent = i.n;
      const r = document.createElement("span");
      r.textContent = i.rotulo;
      b.append(n, r);
      b.addEventListener("click", () => {
        filtroStatus = i.valor;
        $("filtro-status").value = filtroStatus;
        renderizarResumo();
        renderizarDenuncias();
      });
      resumo.append(b);
    });

    $("aba-contagem").textContent = contagem.recebida ? contagem.recebida + (contagem.recebida === 1 ? " nova" : " novas") : "";
  }

  function textoPesquisavel(d) {
    return [d.local, d.descricao, d.servico, d.momento, (d.tipos || []).join(" "), "#" + d.id]
      .filter(Boolean).join(" ").toLowerCase();
  }

  function renderizarDenuncias() {
    const corpo = $("linhas-denuncias");
    corpo.replaceChildren();
    const termo = termoBusca.trim().toLowerCase();
    const visiveis = denuncias.filter(
      (d) => (!filtroStatus || d.status === filtroStatus) && (!termo || textoPesquisavel(d).includes(termo))
    );

    visiveis.forEach((d) => {
      const tr = document.createElement("tr");
      if (d.id === selecionadaId) tr.className = "em-edicao";
      const tdStatus = document.createElement("td");
      tdStatus.append(selo(ROTULO_STATUS[d.status] || d.status, "selo-" + d.status));

      const tdAcao = document.createElement("td");
      tdAcao.append(botao("Abrir", "botao-claro", () => abrirDetalhe(d.id)));

      const tipos = (d.tipos || []).join(", ");
      const nAnexos = (d.evidencias || []).length;
      tr.append(
        celula("#" + d.id, "num"),
        celula(dataBR(d.criada_em), "num"),
        tdStatus,
        celula(d.local || "—"),
        celula((tipos || "—") + (nAnexos ? " · " + nAnexos + (nAnexos === 1 ? " anexo" : " anexos") : ""), "fonte"),
        tdAcao
      );
      corpo.append(tr);
    });

    const vazio = $("vazio-denuncias");
    if (!denuncias.length) {
      vazio.textContent = "Nenhuma denúncia recebida ainda.";
      vazio.hidden = false;
    } else if (!visiveis.length) {
      vazio.textContent = "Nenhuma denúncia corresponde ao filtro.";
      vazio.hidden = false;
    } else if (denuncias.length >= LIMITE_LISTA) {
      vazio.textContent = "Mostrando as " + LIMITE_LISTA + " denúncias mais recentes.";
      vazio.hidden = false;
    } else {
      vazio.hidden = true;
    }
  }

  $("filtro-status").addEventListener("change", (e) => {
    filtroStatus = e.target.value;
    renderizarResumo();
    renderizarDenuncias();
  });
  $("busca").addEventListener("input", (e) => {
    termoBusca = e.target.value;
    renderizarDenuncias();
  });
  $("btn-atualizar").addEventListener("click", async () => {
    mensagem($("msg-denuncias"), "");
    try {
      await carregarDenuncias();
      mensagem($("msg-denuncias"), "Lista atualizada.");
    } catch (e) {
      tratarErro(e, $("msg-denuncias"));
    }
  });

  // ---------- detalhe
  function liberarUrls() {
    urlsAbertas.forEach((u) => URL.revokeObjectURL(u));
    urlsAbertas = [];
  }

  function abrirDetalhe(id) {
    const d = denuncias.find((x) => x.id === id);
    if (!d) return;
    selecionadaId = id;
    preencherDetalhe(d, true);
    renderizarDenuncias();
    $("detalhe").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function fecharDetalhe() {
    selecionadaId = null;
    liberarUrls();
    $("detalhe-corpo").hidden = true;
    $("detalhe-vazio").hidden = false;
    mensagem($("msg-detalhe"), "");
    renderizarDenuncias();
  }
  $("btn-fechar").addEventListener("click", fecharDetalhe);

  function preencherDetalhe(d, novaAbertura) {
    $("detalhe-vazio").hidden = true;
    $("detalhe-corpo").hidden = false;
    if (novaAbertura) mensagem($("msg-detalhe"), "");

    $("t-detalhe").textContent = "Denúncia #" + d.id;
    $("d-criada").textContent = dataBR(d.criada_em);
    $("d-atualizada").textContent = dataBR(d.atualizada_em);
    $("d-data").textContent = dataBR(d.data_ocorrencia);
    $("d-local").textContent = d.local || "Não informado";
    $("d-servico").textContent = d.servico || "Não informado";
    $("d-momento").textContent = d.momento || "Não informado";
    $("d-cor").textContent = d.cor_raca || "Não informado";
    $("d-tipos").textContent = (d.tipos || []).length ? d.tipos.join(", ") : "Não informado";
    $("d-descricao").textContent = d.descricao || "Nenhum relato escrito.";
    $("d-status").value = d.status;

    if (novaAbertura) {
      liberarUrls();
      const lista = $("d-anexos");
      lista.replaceChildren();
      const anexos = d.evidencias || [];
      if (!anexos.length) {
        const li = document.createElement("li");
        li.className = "ajuda";
        li.textContent = "Nenhum anexo enviado.";
        lista.append(li);
      }
      anexos.forEach((e, i) => lista.append(itemAnexo(e, i + 1)));
    }
  }

  function itemAnexo(e, n) {
    const li = document.createElement("li");
    const topo = document.createElement("div");
    topo.className = "anexo-topo";
    const nome = document.createElement("span");
    const ext = EXTENSAO[e.mime] || "";
    nome.textContent = "Anexo " + n + " (" + (ext ? ext.slice(1).toUpperCase() : e.mime) + ", " + tamanho(e.bytes) + ")";
    const acoes = document.createElement("span");
    acoes.className = "botoes";
    const ehImagem = e.mime.startsWith("image/");
    let aberto = null;

    const ver = botao(ehImagem ? "Visualizar" : "Abrir PDF", "botao-claro", async () => {
      if (ehImagem && aberto) { // alterna a visualização
        aberto.remove();
        aberto = null;
        ver.textContent = "Visualizar";
        return;
      }
      // no PDF, a janela é aberta já no clique (antes do download) para não ser bloqueada
      const janela = ehImagem ? null : window.open("", "_blank");
      ver.disabled = true;
      try {
        const url = await carregarAnexo(e);
        if (ehImagem) {
          aberto = document.createElement("img");
          aberto.className = "anexo-img";
          aberto.alt = "Anexo " + n + " da denúncia";
          aberto.src = url;
          li.append(aberto);
          ver.textContent = "Ocultar";
        } else if (janela) {
          janela.location.href = url;
        }
      } catch (err) {
        if (janela) janela.close();
        tratarErro(err, $("msg-detalhe"));
      } finally {
        ver.disabled = false;
      }
    });

    const baixar = botao("Baixar", "botao-claro", async () => {
      baixar.disabled = true;
      try {
        const url = await carregarAnexo(e);
        const a = document.createElement("a");
        a.href = url;
        a.download = "denuncia-anexo-" + e.id + ext;
        document.body.append(a);
        a.click();
        a.remove();
      } catch (err) {
        tratarErro(err, $("msg-detalhe"));
      } finally {
        baixar.disabled = false;
      }
    });

    acoes.append(ver, baixar);
    topo.append(nome, acoes);
    li.append(topo);
    return li;
  }

  async function carregarAnexo(e) {
    const blob = await requisitar("GET", "/evidencias/" + e.id, null, "blob");
    const url = URL.createObjectURL(new Blob([blob], { type: e.mime }));
    urlsAbertas.push(url);
    return url;
  }

  $("btn-status").addEventListener("click", async () => {
    const d = denuncias.find((x) => x.id === selecionadaId);
    if (!d) return;
    const novo = $("d-status").value;
    if (novo === d.status) return mensagem($("msg-detalhe"), "A denúncia já está nessa situação.");
    $("btn-status").disabled = true;
    mensagem($("msg-detalhe"), "");
    try {
      await api("PATCH", "/denuncias/" + d.id, { status: novo });
      await carregarDenuncias();
      mensagem($("msg-detalhe"), "Situação atualizada para “" + ROTULO_STATUS[novo] + "”.");
    } catch (e) {
      tratarErro(e, $("msg-detalhe"));
    } finally {
      $("btn-status").disabled = false;
    }
  });

  $("btn-excluir-denuncia").addEventListener("click", async () => {
    const d = denuncias.find((x) => x.id === selecionadaId);
    if (!d) return;
    if (!window.confirm("Excluir a denúncia #" + d.id + " e todos os seus anexos? Essa ação não pode ser desfeita.")) return;
    try {
      await api("DELETE", "/denuncias/" + d.id);
      fecharDetalhe();
      await carregarDenuncias();
      mensagem($("msg-denuncias"), "Denúncia #" + d.id + " excluída.");
    } catch (e) {
      tratarErro(e, $("msg-detalhe"));
    }
  });

  // =====================================================================
  //  ESTATÍSTICAS (curadoria)
  // =====================================================================
  let itens = [];
  let editandoId = null;

  async function carregarEstatisticas() {
    itens = await api("GET", "/estatisticas");
    renderizar();
  }

  function formatarValor(i) {
    const n = Number(i.valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    const u = i.unidade ? (i.unidade === "%" ? " %" : " " + i.unidade) : "";
    return n + u + (i.ano ? " (" + i.ano + ")" : "");
  }

  function renderizar() {
    const corpo = $("linhas");
    corpo.replaceChildren();
    $("vazio").hidden = itens.length > 0;

    itens.forEach((i) => {
      const tr = document.createElement("tr");
      if (i.id === editandoId) tr.className = "em-edicao";

      const tdSituacao = document.createElement("td");
      tdSituacao.append(selo(i.publicado ? "Publicado" : "Rascunho", i.publicado ? "selo-publicado" : "selo-rascunho"));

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
      await carregarEstatisticas();
      if (aviso) mensagem($("msg-lista"), aviso);
    } catch (e) {
      tratarErro(e, $("msg-lista"));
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
      await carregarEstatisticas();
      mensagem($("msg-lista"), "Dado salvo." + avisoPublicado);
    } catch (err) {
      tratarErro(err, $("msg-form"));
    } finally {
      $("btn-salvar").disabled = false;
    }
  });

  // ---------- início
  atualizarAjuda();
  if (token) entrar(token);
})();
