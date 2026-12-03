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

  // ---------- gerenciamento de denúncias
  const STATUS_LABEL = {
    recebida: "Recebida",
    em_analise: "Em análise",
    encaminhada: "Encaminhada",
    concluida: "Concluída",
  };
  let denuncias = [];
  let denunciaSelecionada = null;

  function dataBR(valor) {
    if (!valor) return "Não informado";
    const partes = String(valor).slice(0, 10).split("-");
    return partes.length === 3 ? partes.reverse().join("/") : String(valor);
  }

  function textoSeguro(tag, texto, classe) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    el.textContent = texto == null || texto === "" ? "Não informado" : String(texto);
    return el;
  }

  async function carregarDenuncias() {
    const corpo = $("linhas-denuncias");
    corpo.replaceChildren();
    mensagem($("msg-denuncias"), "Carregando denúncias...");
    denuncias = await api("GET", "/denuncias");
    $("vazio-denuncias").hidden = denuncias.length > 0;
    denuncias.forEach((d) => {
      const tr = document.createElement("tr");
      const codigo = "AMP-" + String(d.id).padStart(5, "0");
      const status = document.createElement("span");
      status.className = "selo selo-status";
      status.textContent = STATUS_LABEL[d.status] || d.status;
      const tdStatus = document.createElement("td");
      tdStatus.append(status);
      const acoes = document.createElement("td");
      acoes.className = "botoes";
      acoes.append(botao("Visualizar", "botao-claro", () => visualizarDenuncia(d.id)));
      tr.append(
        celula(codigo),
        celula(dataBR(d.criada_em)),
        celula(dataBR(d.data_ocorrencia)),
        celula(d.local),
        tdStatus,
        acoes
      );
      corpo.append(tr);
    });
    mensagem($("msg-denuncias"), denuncias.length + " denúncia(s) encontrada(s).");
  }

  function campoDetalhe(rotulo, valor) {
    const bloco = document.createElement("div");
    bloco.className = "detalhe-campo";
    bloco.append(textoSeguro("strong", rotulo), textoSeguro("p", valor));
    return bloco;
  }

  function visualizarDenuncia(id) {
    const d = denuncias.find((item) => String(item.id) === String(id));
    if (!d) return;
    denunciaSelecionada = d;
    const conteudo = $("conteudo-detalhe");
    conteudo.replaceChildren();
    const codigo = "AMP-" + String(d.id).padStart(5, "0");
    [
      ["Código", codigo],
      ["Data de recebimento", dataBR(d.criada_em)],
      ["Última atualização", dataBR(d.atualizada_em)],
      ["Data da ocorrência", dataBR(d.data_ocorrencia)],
      ["Local", d.local],
      ["Tipo de serviço", d.servico],
      ["Momento do atendimento", d.momento],
      ["Tipos de violência informados", (d.tipos || []).join(", ")],
      ["Descrição do relato", d.descricao],
    ].forEach(([label, value]) => conteudo.append(campoDetalhe(label, value)));

    const anexos = document.createElement("div");
    anexos.className = "detalhe-campo";
    anexos.append(textoSeguro("strong", "Evidências anexadas"));
    const lista = document.createElement("ul");
    (d.evidencias || []).forEach((e, indice) => {
      const li = document.createElement("li");
      const link = document.createElement("button");
      link.type = "button";
      link.className = "link-evidencia";
      link.textContent = "Baixar anexo " + (indice + 1) + " (" + e.mime + ", " + Math.ceil(e.bytes / 1024) + " KB)";
      link.addEventListener("click", () => baixarEvidencia(e.id));
      li.append(link);
      lista.append(li);
    });
    if (!(d.evidencias || []).length) lista.append(textoSeguro("li", "Nenhum arquivo anexado."));
    anexos.append(lista);
    conteudo.append(anexos);
    $("status-denuncia").value = d.status;
    mensagem($("msg-status"), "");
    $("detalhe-denuncia").hidden = false;
    $("detalhe-denuncia").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function baixarEvidencia(id) {
    try {
      const resp = await fetch("/api/admin/evidencias/" + id, {
        headers: { Authorization: "Bearer " + token }
      });
      if (!resp.ok) {
        const erro = await resp.json().catch(() => ({}));
        throw new Error(erro.erro || "Não foi possível baixar o arquivo.");
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "evidencia-" + id;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      mensagem($("msg-status"), e.message, true);
    }
  }

  $("btn-atualizar-denuncias").addEventListener("click", async () => {
    try { await carregarDenuncias(); }
    catch (e) {
      if (e.status === 401) return $("btn-sair").click();
      mensagem($("msg-denuncias"), e.message, true);
    }
  });

  $("btn-fechar-detalhe").addEventListener("click", () => {
    $("detalhe-denuncia").hidden = true;
    denunciaSelecionada = null;
  });

  $("btn-salvar-status").addEventListener("click", async () => {
    if (!denunciaSelecionada) return;
    const btn = $("btn-salvar-status");
    btn.disabled = true;
    try {
      await api("PATCH", "/denuncias/" + denunciaSelecionada.id, {
        status: $("status-denuncia").value
      });
      mensagem($("msg-status"), "Status atualizado com sucesso.");
      await carregarDenuncias();
      denunciaSelecionada = denuncias.find((d) => String(d.id) === String(denunciaSelecionada.id)) || null;
    } catch (e) {
      if (e.status === 401) return $("btn-sair").click();
      mensagem($("msg-status"), e.message, true);
    } finally {
      btn.disabled = false;
    }
  });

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
