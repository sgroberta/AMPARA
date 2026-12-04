/* AMPARA – página Estatística: gráfico (Chart.js) e destaques alimentados pelo Admin */
(function () {
  "use strict";

  const canvas = document.getElementById("grafico");
  if (!canvas || typeof Chart === "undefined") return;

  // ----- Dados de exemplo (aparecem enquanto o Admin não publicar nada) -----
  const rotulos = ["Item 1", "Item 2", "Item 3", "Item 4", "Item 5", "Item 6"];
  const valores = [60, 89, 71, 89, 61, 100];
  // --------------------------------------------------------------------------

  const css = getComputedStyle(document.documentElement);
  const roxo = css.getPropertyValue("--purple").trim() || "#6f5788";
  const tinta = css.getPropertyValue("--ink").trim() || "#2f2340";
  const fonte = css.getPropertyValue("--font").trim() || "Poppins, sans-serif";
  const semAnimacao = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  Chart.defaults.font.family = fonte;
  Chart.defaults.color = tinta;

  // ---------- formatação (pt-BR): 50,9% · 1.200 mulheres
  function formatar(valor, unidade) {
    const n = Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    if (!unidade) return n;
    return unidade === "%" ? n + "%" : n + " " + unidade;
  }

  // quebra um rótulo longo em linhas de até `max` caracteres
  function quebrar(texto, max) {
    const linhas = [];
    let atual = "";
    String(texto).split(/\s+/).forEach((palavra) => {
      if (atual && (atual + " " + palavra).length > max) {
        linhas.push(atual);
        atual = palavra;
      } else {
        atual = atual ? atual + " " + palavra : palavra;
      }
    });
    if (atual) linhas.push(atual);
    return linhas;
  }

  // escreve o valor na ponta de cada barra (só no gráfico com dados reais)
  const valoresNasBarras = {
    id: "valoresNasBarras",
    afterDatasetsDraw(chart, _args, opcoes) {
      if (!opcoes || !opcoes.textos) return;
      const { ctx } = chart;
      ctx.save();
      ctx.font = "600 13px " + fonte;
      ctx.fillStyle = tinta;
      ctx.textBaseline = "middle";
      chart.getDatasetMeta(0).data.forEach((barra, i) => {
        ctx.fillText(opcoes.textos[i], barra.x + 8, barra.y);
      });
      ctx.restore();
    },
  };

  const ctxPai = canvas.parentElement;
  const alturaPadrao = ctxPai.style.height;
  let grafico = null;

  function descreverGrafico(itens) {
    canvas.setAttribute(
      "aria-label",
      "Gráfico de barras: " + itens.map((t) => t.nome + ": " + formatar(t.total, t.unidade)).join("; ")
    );
  }

  // ---------- gráfico de exemplo (design original)
  function desenharExemplo() {
    grafico = new Chart(canvas, {
      type: "bar",
      data: {
        labels: rotulos,
        datasets: [{
          label: "Exemplo",
          data: valores,
          backgroundColor: roxo,
          hoverBackgroundColor: "#5d4676",
          borderRadius: 0,
          maxBarThickness: 46,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: semAnimacao ? false : { duration: 800 },
        layout: { padding: { left: 16, right: 16 } },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.y}` } },
        },
        scales: {
          x: { grid: { display: false }, border: { color: tinta, width: 1 }, ticks: { display: false } },
          y: { display: false, beginAtZero: true, max: 100 },
        },
      },
    });
  }

  // ---------- gráfico com os dados publicados pelo Admin (barras horizontais, com rótulos)
  function desenharReal(itens) {
    if (grafico) grafico.destroy();
    ctxPai.style.height = Math.max(272, itens.length * 52 + 24) + "px";

    // se todos os valores forem percentuais, a escala vai de 0 a 100
    const todosPercentuais = itens.every((t) => t.unidade === "%");
    const textos = itens.map((t) => formatar(t.total, t.unidade) + (t.ano ? " (" + t.ano + ")" : ""));

    grafico = new Chart(canvas, {
      type: "bar",
      data: {
        labels: itens.map((t) => quebrar(t.nome, 26)),
        datasets: [{
          label: "Dado publicado",
          data: itens.map((t) => t.total),
          backgroundColor: roxo,
          hoverBackgroundColor: "#5d4676",
          borderRadius: 0,
          maxBarThickness: 30,
        }],
      },
      plugins: [valoresNasBarras],
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: semAnimacao ? false : { duration: 800 },
        layout: { padding: { left: 4, right: 96 } },
        plugins: {
          legend: { display: false },
          valoresNasBarras: { textos },
          tooltip: {
            callbacks: {
              title: (pontos) => itens[pontos[0].dataIndex].nome,
              label: (ctx) => " " + textos[ctx.dataIndex],
            },
          },
        },
        scales: {
          x: {
            display: false,
            beginAtZero: true,
            max: todosPercentuais ? 100 : undefined,
          },
          y: {
            grid: { display: false },
            border: { color: tinta, width: 1 },
            ticks: { font: { size: 12 }, color: tinta },
          },
        },
      },
    });
    descreverGrafico(itens);

    // fontes citadas pela curadoria
    const fontes = [...new Set(itens.map((t) => t.fonte).filter(Boolean))];
    const el = document.getElementById("chart-fonte");
    if (el && fontes.length) {
      el.textContent = (fontes.length > 1 ? "Fontes: " : "Fonte: ") + fontes.join("; ");
      el.hidden = false;
    }
  }

  // ---------- destaques numéricos
  function desenharDestaques(itens) {
    const lista = document.querySelector(".highlights");
    if (!lista) return;
    lista.replaceChildren();
    itens.forEach((d) => {
      const li = document.createElement("li");
      const forte = document.createElement("strong");
      forte.textContent = formatar(d.valor, d.unidade);
      li.append(forte, " " + d.rotulo);
      const origem = d.ano && !String(d.fonte).includes(String(d.ano)) ? d.fonte + ", " + d.ano : d.fonte;
      if (origem) {
        const f = document.createElement("span");
        f.className = "destaque-fonte";
        f.textContent = "Fonte: " + origem;
        li.append(f);
      }
      lista.append(li);
    });
  }

  desenharExemplo();

  // ---------- dados reais do back end (sem nada publicado, mantém o exemplo e os destaques do design)
  fetch("/api/estatisticas")
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((d) => {
      if (Array.isArray(d.por_tipo) && d.por_tipo.length) desenharReal(d.por_tipo);
      if (Array.isArray(d.destaques) && d.destaques.length) desenharDestaques(d.destaques);
    })
    .catch(() => { /* sem back end: mantém o conteúdo de exemplo */ });
})();
