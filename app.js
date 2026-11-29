/* RAG Literature Portal — static front-end over data/*.json (built from OpenAlex). */
const $ = (s) => document.querySelector(s);
const fmt = (n) => Number(n).toLocaleString("pt-BR");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const PAGE = 100;

let works = [];
let stats = null;
let shown = PAGE;

// ---------- theme & tabs ----------
function setupTheme() {
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch { /* storage blocked */ }
  if (saved) document.documentElement.dataset.theme = saved;
  $("#theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark" ||
      (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", document.documentElement.dataset.theme); } catch { /* ignore */ }
    renderAll();
  });
}

function setupTabs() {
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
      document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== `tab-${b.dataset.tab}`));
      if (b.dataset.tab === "network") renderNetwork();
    }),
  );
}

// ---------- tooltip ----------
const tip = $("#tooltip");
const showTip = (e, html) => { tip.innerHTML = html; tip.hidden = false; tip.style.left = `${e.clientX + 12}px`; tip.style.top = `${e.clientY + 12}px`; };
const hideTip = () => (tip.hidden = true);

// ---------- metrics ----------
function renderMetrics() {
  const authors = new Set(works.flatMap((w) => w.authors.map((a) => a.id)));
  const venues = new Set(works.map((w) => w.venue).filter(Boolean));
  const cites = works.reduce((s, w) => s + w.cited, 0);
  const items = [
    [fmt(stats.corpusCount), "registros no corpus (desde 2020)"],
    [fmt(stats.analyzed), "mais citados analisados"],
    [fmt(authors.size), "autores entre os analisados"],
    [fmt(venues.size), "veículos distintos"],
    [fmt(cites), "citações somadas"],
    [new Date(stats.fetchedAt).toLocaleDateString("pt-BR"), "última sincronização"],
  ];
  $("#metrics").innerHTML = items.map(([v, l]) => `<div class="metric"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");
}

// ---------- bar charts ----------
function hbar(el, data, color) {
  const w = 640, row = 24, left = 220, h = data.length * row + 10;
  const max = d3.max(data, (d) => d.count) || 1;
  const x = d3.scaleLinear([0, max], [0, w - left - 60]);
  const svg = d3.select(el).html("").append("svg").attr("viewBox", `0 0 ${w} ${h}`);
  const g = svg.selectAll("g").data(data).join("g").attr("transform", (_, i) => `translate(0,${i * row + 4})`);
  g.append("text").attr("class", "label").attr("x", left - 8).attr("y", 14).attr("text-anchor", "end")
    .text((d) => (d.label.length > 34 ? d.label.slice(0, 33) + "…" : d.label)).append("title").text((d) => d.label);
  g.append("rect").attr("x", left).attr("y", 3).attr("height", row - 8).attr("rx", 3).attr("fill", color).attr("width", (d) => x(d.count));
  g.append("text").attr("x", (d) => left + x(d.count) + 6).attr("y", 14).text((d) => fmt(d.count));
}

function renderYears() {
  const nowYear = new Date(stats.fetchedAt).getFullYear();
  const data = stats.byYear.map((d) => ({ year: Number(d.key), count: d.count })).filter((d) => d.year <= nowYear);
  const future = stats.byYear.filter((d) => Number(d.key) > nowYear).reduce((s, d) => s + d.count, 0);
  $("#years-note").textContent = future
    ? `${fmt(future)} registro(s) com data de publicação futura no OpenAlex ficaram fora do gráfico.`
    : "";
  const w = 1000, h = 260, m = { t: 16, r: 10, b: 28, l: 56 };
  const x = d3.scaleBand(data.map((d) => d.year), [m.l, w - m.r]).padding(0.2);
  const y = d3.scaleLinear([0, d3.max(data, (d) => d.count) || 1], [h - m.b, m.t]).nice();
  const svg = d3.select("#chart-years").html("").append("svg").attr("viewBox", `0 0 ${w} ${h}`);
  svg.append("g").attr("transform", `translate(0,${h - m.b})`).call(d3.axisBottom(x).tickSizeOuter(0));
  svg.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((d) => fmt(d)));
  svg.selectAll("path.domain, .tick line").attr("stroke", css("--line"));
  svg.selectAll("rect.bar").data(data).join("rect").attr("class", "bar")
    .attr("x", (d) => x(d.year)).attr("width", x.bandwidth()).attr("y", (d) => y(d.count)).attr("height", (d) => y(0) - y(d.count))
    .attr("rx", 3).attr("fill", css("--a1"))
    .on("mousemove", (e, d) => showTip(e, `<b>${d.year}</b><br>${fmt(d.count)} artigos`)).on("mouseleave", hideTip);
}

function renderOverview() {
  renderYears();
  hbar("#chart-fields", stats.byField.slice(0, 12), css("--a2"));
  const names = new Intl.DisplayNames(["pt-BR"], { type: "region" });
  hbar("#chart-countries", stats.byCountry.slice(0, 12).map((c) => {
    let label = c.label;
    try { label = names.of(String(c.key).toUpperCase()) || c.label; } catch { /* keep code */ }
    return { ...c, label };
  }), css("--a3"));
  const venues = d3.rollups(works.filter((w) => w.venue), (v) => v.length, (w) => w.venue)
    .map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 12);
  hbar("#chart-venues", venues, css("--a1"));
}

// ---------- co-authorship network ----------
let sim = null;
function renderNetwork() {
  hideTip();
  if ($("#tab-network").hidden) return;
  const min = Math.max(2, Number($("#min-papers").value) || 3);
  const papers = new Map();
  const names = new Map();
  for (const w of works) {
    const seen = new Set();
    for (const a of w.authors) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      papers.set(a.id, (papers.get(a.id) || 0) + 1);
      names.set(a.id, a.name);
    }
  }
  const keep = new Set([...papers].filter(([, n]) => n >= min).map(([id]) => id));
  const edges = new Map();
  for (const w of works) {
    const ids = [...new Set(w.authors.map((a) => a.id).filter((id) => keep.has(id)))];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const k = ids[i] < ids[j] ? `${ids[i]}|${ids[j]}` : `${ids[j]}|${ids[i]}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  const nodes = [...keep].map((id) => ({ id, name: names.get(id), n: papers.get(id) }));
  const links = [...edges].map(([k, w]) => { const [s, t] = k.split("|"); return { source: s, target: t, w }; });

  if (sim) { sim.stop(); sim = null; }
  const el = $("#graph");
  const W = el.clientWidth || 800, H = el.clientHeight || 600;
  const svg = d3.select(el).html("").append("svg").attr("viewBox", `0 0 ${W} ${H}`);
  const root = svg.append("g");
  svg.call(d3.zoom().scaleExtent([0.2, 6]).on("zoom", (e) => root.attr("transform", e.transform)));
  if (!nodes.length) { svg.append("text").attr("x", 20).attr("y", 30).text("Nenhum autor com esse mínimo de artigos."); return; }

  const r = d3.scaleSqrt([1, d3.max(nodes, (d) => d.n)], [4, 16]);
  const link = root.append("g").attr("stroke", css("--line")).selectAll("line").data(links).join("line").attr("stroke-width", (d) => Math.min(4, d.w));
  const node = root.append("g").selectAll("circle").data(nodes).join("circle")
    .attr("r", (d) => r(d.n)).attr("fill", css("--a2")).attr("stroke", css("--panel")).attr("stroke-width", 1.5).style("cursor", "pointer");
  const label = root.append("g").selectAll("text").data(nodes.filter((d) => d.n >= min + 1)).join("text").text((d) => d.name).attr("dx", 8).attr("dy", 3);

  const adj = new Set(links.flatMap((l) => [`${l.source}|${l.target}`, `${l.target}|${l.source}`]));
  const linked = (a, b) => a.id === b.id || adj.has(`${a.id}|${b.id}`);
  node.on("mouseover", (e, d) => {
    node.attr("opacity", (o) => (linked(d, o) ? 1 : 0.15));
    link.attr("stroke", (l) => (l.source.id === d.id || l.target.id === d.id ? css("--hi") : css("--line")));
    showTip(e, `<b>${esc(d.name)}</b><br>${d.n} artigo(s) entre os analisados`);
  }).on("mouseout", () => { node.attr("opacity", 1); link.attr("stroke", css("--line")); hideTip(); })
    .on("click", (_, d) => showProfile(d.id))
    .call(d3.drag()
      .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));

  sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id((d) => d.id).distance(40))
    .force("charge", d3.forceManyBody().strength(-60))
    .force("center", d3.forceCenter(W / 2, H / 2))
    .force("x", d3.forceX(W / 2).strength(0.07)) // keeps disconnected groups inside the view
    .force("y", d3.forceY(H / 2).strength(0.07))
    .force("collide", d3.forceCollide((d) => r(d.n) + 2))
    .on("tick", () => {
      link.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
      node.attr("cx", (d) => d.x).attr("cy", (d) => d.y);
      label.attr("x", (d) => d.x).attr("y", (d) => d.y);
    });
}

// ---------- author profile ----------
function showProfile(authorId) {
  const mine = works.filter((w) => w.authors.some((a) => a.id === authorId)).sort((a, b) => b.cited - a.cited);
  if (!mine.length) return;
  const me = mine[0].authors.find((a) => a.id === authorId);
  const orcid = mine.flatMap((w) => w.authors).find((a) => a.id === authorId && a.orcid)?.orcid || null;
  const coMap = new Map();
  for (const w of mine) {
    const seen = new Set();
    for (const a of w.authors) {
      if (a.id === authorId || seen.has(a.id)) continue;
      seen.add(a.id);
      const cur = coMap.get(a.id);
      coMap.set(a.id, { name: cur?.name || a.name, count: (cur?.count || 0) + 1 });
    }
  }
  const co = [...coMap.values()].sort((a, b) => b.count - a.count).slice(0, 8);
  const insts = [...new Set(mine.flatMap((w) => w.authors.filter((a) => a.id === authorId).map((a) => a.inst)).filter(Boolean))];
  const years = mine.map((w) => w.year).filter(Boolean);
  const cites = mine.reduce((s, w) => s + w.cited, 0);
  $("#profile").innerHTML = `
    <h3>${esc(me.name)}</h3>
    <p class="note">${mine.length} artigo(s) entre os ${fmt(stats.analyzed)} mais citados · ${fmt(cites)} citações · ${years.length ? `${esc(d3.min(years))}–${esc(d3.max(years))}` : "anos não informados"}</p>
    <p>${insts.map((i) => `<span class="chip">${esc(i)}</span>`).join("") || '<span class="missing">instituição não informada</span>'}</p>
    <p><a href="https://openalex.org/${esc(authorId)}" target="_blank" rel="noopener noreferrer">OpenAlex</a>${orcid ? ` · <a href="https://orcid.org/${esc(orcid)}" target="_blank" rel="noopener noreferrer">ORCID</a>` : ""}</p>
    <h4>Coautores frequentes</h4>
    <ul>${co.map((c) => `<li>${esc(c.name)} <span class="note">(${c.count})</span></li>`).join("") || "<li class='missing'>nenhum</li>"}</ul>
    <h4>Artigos</h4>
    <ul>${mine.map((w) => `<li>${link(w)} <span class="note">${w.year != null ? esc(w.year) : "—"} · ${fmt(w.cited)} cit.</span></li>`).join("")}</ul>`;
  if ($("#tab-network").hidden) {
    document.querySelector('.tabs button[data-tab="network"]').click();
  }
}

// ---------- table ----------
const link = (w) => {
  const href = w.doi ? `https://doi.org/${w.doi}` : `https://openalex.org/${w.id}`;
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(w.title)}</a>`;
};

function filtered() {
  const q = $("#q").value.trim().toLowerCase();
  const f = $("#f-field").value;
  const y = $("#f-year").value;
  return works.filter((w) =>
    (!f || w.field === f) && (!y || String(w.year) === y) &&
    (!q || `${w.title} ${w.venue ?? ""} ${w.authors.map((a) => a.name).join(" ")}`.toLowerCase().includes(q)));
}

function renderTable() {
  const rows = filtered();
  $("#rows").innerHTML = rows.slice(0, shown).map((w) => `
    <tr>
      <td>${link(w)}<div class="authors">${w.authors.slice(0, 6).map((a) => `<button data-a="${esc(a.id)}">${esc(a.name)}</button>`).join(", ")}${w.authors.length > 6 ? ` +${w.authors.length - 6}` : ""}</div></td>
      <td class="num">${w.year != null ? esc(w.year) : '<span class="missing">não informado</span>'}</td>
      <td class="num">${fmt(w.cited)}</td>
      <td>${w.venue ? esc(w.venue) : '<span class="missing">não informado</span>'}</td>
      <td>${w.field ? esc(w.field) : '<span class="missing">não informado</span>'}</td>
    </tr>`).join("");
  const more = rows.length > shown ? ` <button id="more" class="ghost">Mostrar mais</button>` : "";
  $("#rows-note").innerHTML = `${fmt(Math.min(shown, rows.length))} de ${fmt(rows.length)} artigo(s), ordenados por citações.${more}`;
  $("#more")?.addEventListener("click", () => { shown += PAGE; renderTable(); });
}

function setupTable() {
  const fields = [...new Set(works.map((w) => w.field).filter(Boolean))].sort();
  const years = [...new Set(works.map((w) => w.year).filter(Boolean))].sort((a, b) => b - a);
  $("#f-field").insertAdjacentHTML("beforeend", fields.map((f) => `<option>${esc(f)}</option>`).join(""));
  $("#f-year").insertAdjacentHTML("beforeend", years.map((y) => `<option>${esc(y)}</option>`).join(""));
  ["#q", "#f-field", "#f-year"].forEach((s) => $(s).addEventListener("input", () => { shown = PAGE; renderTable(); }));
  $("#rows").addEventListener("click", (e) => { const id = e.target.closest("button[data-a]")?.dataset.a; if (id) showProfile(id); });
  $("#csv").addEventListener("click", exportCsv);
  $("#min-papers").addEventListener("change", renderNetwork);
}

function exportCsv() {
  const safeCell = (v) => {
    const s = String(v ?? "");
    return /^[=+\-@\t\r]/.test(s.trimStart()) || /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  };
  const q = (v) => `"${safeCell(v).replace(/"/g, '""')}"`;
  const head = ["openalex_id", "doi", "title", "year", "cited_by", "venue", "field", "subfield", "authors"];
  const lines = filtered().map((w) => [w.id, w.doi, w.title, w.year, w.cited, w.venue, w.field, w.subfield, w.authors.map((a) => a.name).join("; ")].map(q).join(","));
  const blob = new Blob(["\uFEFF" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: "rag-literature.csv" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- about ----------
function renderAbout() {
  const untitled = stats.untitledDropped ?? 0;
  $("#about").innerHTML = `
    <h2>Método</h2>
    <ul>
      <li><b>Fonte:</b> <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a>, consulta exata <code>title_and_abstract.search:${esc(stats.query)}</code> a partir de ${esc(stats.from)}, sem filtro de <code>type</code> (inclui artigos de periódico e conferência, preprints, dissertações, datasets, software e demais tipos indexados).</li>
      <li><b>Corpus completo (${fmt(stats.corpusCount)} registros):</b> publicações por ano, áreas e países vêm de agregações <code>group_by</code> do próprio OpenAlex, sem amostragem. Registros sem tópico principal no OpenAlex não entram no gráfico de áreas.</li>
      <li><b>Análise detalhada:</b> os ${fmt(stats.topN)} registros mais citados alimentam veículos, rede de coautoria, perfis e tabela. Após a desduplicação (por DOI e por título normalizado + ano, inclusive entre preprint com DOI próprio e versão publicada), restaram ${fmt(stats.analyzed)} (${fmt(stats.duplicatesRemoved)} duplicatas removidas${untitled ? `; ${fmt(untitled)} registro(s) sem título descartado(s)` : ""}).</li>
      <li><b>Área de aplicação:</b> campo do tópico principal atribuído pelo OpenAlex. Nada é inferido aqui; campos ausentes aparecem como “não informado”.</li>
      <li><b>Atualização:</b> uma GitHub Action refaz a coleta toda semana, roda os testes e publica no GitHub Pages.</li>
      <li><b>Limites:</b> a busca exige a expressão <code>"retrieval-augmented generation"</code> no título ou no resumo (trabalhos que usam apenas a sigla <code>RAG</code> ou outro termo ficam de fora), e a classificação de tópicos do OpenAlex é automática.</li>
    </ul>
    <p class="note">Última sincronização: ${new Date(stats.fetchedAt).toLocaleString("pt-BR")}.</p>`;
}

function renderAll() {
  if (!stats) return;
  renderMetrics();
  renderOverview();
  renderNetwork();
}

(async function init() {
  setupTheme();
  setupTabs();
  try {
    const fetchJson = async (p) => {
      const r = await fetch(p);
      if (!r.ok) throw new Error(`HTTP ${r.status} ao carregar ${p}`);
      return r.json();
    };
    [works, stats] = await Promise.all([fetchJson("data/works.json"), fetchJson("data/stats.json")]);
  } catch (e) {
    $("#metrics").innerHTML = `<div class="metric"><b>Erro</b><span>Não foi possível carregar os dados (${esc(e.message)}).</span></div>`;
    return;
  }
  works.sort((a, b) => b.cited - a.cited);
  setupTable();
  renderAll();
  renderTable();
  renderAbout();
})();
