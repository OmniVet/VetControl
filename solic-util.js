// Funções da Solicitação de exames: ler o catálogo (JSON/CSV), tubos por laboratório, prazo e dinheiro.
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const slugId = (nome, lab) => norm(`${nome}_${lab}`).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
const num = (s) => { if (typeof s === "number") return s; const t = String(s ?? "").trim().replace(/\./g, "").replace(",", "."); const n = parseFloat(t); return Number.isFinite(n) ? n : 0; };

// Lê o catálogo (JSON ou CSV com ponto e vírgula). "custo" = valor do laboratório: vai para uma coleção só do Master.
export function lerCatalogo(texto) {
  texto = texto.replace(/^﻿/, "").trim(); let lin;
  if (texto.startsWith("[")) lin = JSON.parse(texto).map((x) => ({ nome: x.nome_sistema, lab: x.laboratorio, categoria: x.categoria, tipo: x.tipo, composicao: x.composicao || [], custo: num(x.valor_laboratorio), valor: num(x.valor_vetplus),
    tubos: { roxo: x.tubos?.roxo || 0, vermelho: x.tubos?.vermelho || 0, cinza: x.tubos?.cinza || 0, azul: x.tubos?.azul || 0, outro: x.tubos?.outro || 0 }, analitos: num(x.analitos_soro), prazo: x.prazo_liberacao || "" }));
  else { const L = texto.split(/\r?\n/).filter(Boolean), H = L[0].split(";").map((h) => h.trim());
    lin = L.slice(1).map((l) => { const c = l.split(";"), g = (n) => c[H.indexOf(n)] ?? "";
      return { nome: g("nome_sistema"), lab: g("laboratorio"), categoria: g("categoria"), tipo: g("tipo"), composicao: [], custo: num(g("valor_laboratorio")), valor: num(g("valor_vetplus")),
        tubos: { roxo: num(g("tubo_roxo")), vermelho: num(g("tubo_vermelho")), cinza: num(g("tubo_cinza")), azul: num(g("tubo_azul")), outro: num(g("outro_recipiente")) }, analitos: num(g("analitos_soro")), prazo: g("prazo_liberacao").trim() }; }); }
  return lin.filter((x) => x.nome && x.lab).map((x) => ({ nome: String(x.nome).trim(), laboratorio: String(x.lab).trim().toUpperCase(), categoria: x.categoria, tipo: x.tipo, composicao: x.composicao, custo: x.custo, valor: x.valor, tubos: x.tubos, analitos: x.analitos, prazo: x.prazo, grupo: "Laboratorial", pontos: 1, ativo: true }));
}

export const prazoDe = (e, prest) => e.prazo || (prest ? "até 72h úteis" : "a confirmar");

export const COR_TUBO = { roxo: ["Roxo (EDTA)", "#a78bd4"], vermelho: ["Vermelho (soro)", "#d4473b"], cinza: ["Cinza (fluoreto)", "#8d979b"], azul: ["Azul (citrato)", "#4f8fd6"], lamina: ["Lâmina", "#4aa3c7"], urina: ["Urina (frasco)", "#f08a24"], fezes: ["Fezes (coletor)", "#f08a24"], histo: ["Frasco com formol", "#8b6b4a"], outro: ["Coletor universal / outro recipiente", "#c9a063"] };
const lista = (a) => (a.length <= 2 ? a.join(" e ") : a.slice(0, 2).join(", ") + " e outros");
// Recipientes que não são tubo: lâmina (citologia, raspado...), frasco de urina, coletor de fezes (os dois laranja), frasco com formol (histopatológico) e o resto (coletor universal).
export const COR_DET = { lamina: ["Lâmina", "#4aa3c7"], urina: ["Urina (frasco)", "#f08a24"], fezes: ["Fezes (coletor)", "#f08a24"], histo: ["Frasco com formol (histopatológico)", "#8b6b4a"] };
export function tipoOutro(nome) { const n = norm(nome);
  if (/histopatolog/.test(n)) return "histo";
  if (/citologia|raspado|acaros|ectoparasit|tricograma|bacterioscopia \(|leishmania - pesquisa|mielograma/.test(n) && !/citologia fecal|citologia de sedimento/.test(n)) return "lamina";
  if (/citologia fecal/.test(n)) return "lamina";
  if (/citologia de sedimento/.test(n)) return "lamina";
  if (/urin|bacterioscopia de urina/.test(n) && !/calculo/.test(n)) return "urina";
  if (/fezes|coproparasit|coprocultura|coprologic|seriado/.test(n)) return "fezes";
  return "outro"; }
// Quantas amostras o exame pede (ex.: "2 locais", "3 amostras", "Dexa 3 doses", "ACTH" = antes e depois).
const nAmostras = (nome) => { const n = norm(nome), m = n.match(/\((\d+) (locais|amostras|lesoes|local|amostra)/) || n.match(/(\d+) doses/); if (m) return Number(m[1]); if (/dupla/.test(n)) return 2; return 0; };
// Tubos por laboratório: laboratórios diferentes nunca dividem tubo. Vermelho = 1 a cada 10 análises de soro; exames de "tempo" (curva, ACTH, dexa) pedem um tubo por coleta.
export function tubosPorLab(itens) {
  const L = {};
  for (const e of itens) { if (!e.tubos || !e.laboratorio) continue;
    const l = (L[e.laboratorio] ||= { lab: e.laboratorio, roxo: 0, cinza: 0, azul: 0, outro: 0, lamina: 0, urina: 0, fezes: 0, histo: 0, soro: 0, ponto: 0, pontoCinza: 0, n: { roxo: [], cinza: [], azul: [], outro: [], lamina: [], urina: [], fezes: [], histo: [] } });
    const nome = norm(e.nome), na = nAmostras(e.nome);
    for (const c of ["roxo", "cinza", "azul"]) if (e.tubos[c]) { l[c] = 1; l.n[c].push(e.nome); }
    if (/curva glicemica/.test(nome) && na > 1) { l.pontoCinza = Math.max(l.pontoCinza, na); l.n.cinza.push(e.nome); }
    if (e.tubos.outro) { const k = tipoOutro(e.nome), q = (k === "lamina" || k === "histo" || k === "fezes") ? Math.max(1, na) : Number(e.tubos.outro); l[k] += q; l.n[k].push(e.nome); }
    if (!(/curva glicemica/.test(nome) && na > 1)) l.soro += Number(e.analitos) || (e.tubos.vermelho ? 1 : 0); // a curva glicêmica usa tubos cinza, não soro
    if (/acth|dexa/.test(nome) && e.tubos.vermelho) { l.ponto = Math.max(l.ponto, /dexa/.test(nome) ? Math.max(2, na) : 2); l.n.vermelho = (l.n.vermelho || []).concat(e.nome); } }
  const out = Object.values(L).map((l) => { l.vermelho = l.soro ? Math.max(Math.ceil(l.soro / 10), l.ponto) : 0; if (l.pontoCinza) l.cinza = Math.max(l.cinza, l.pontoCinza); const p = [];
    if (l.vermelho) p.push(`${l.vermelho} vermelho${l.vermelho > 1 ? "s" : ""} (${l.soro} análise${l.soro > 1 ? "s" : ""} de soro, 1 tubo a cada 10${l.ponto > 1 ? "; ACTH/dexametasona: um tubo por coleta" : ""})`);
    if (l.roxo) p.push(`1 roxo para ${lista(l.n.roxo)}`); if (l.cinza) p.push(`${l.cinza} cinza${l.cinza > 1 ? "s" : ""} para ${lista(l.n.cinza)}`); if (l.azul) p.push(`1 azul para ${lista(l.n.azul)}`);
    for (const k of ["lamina", "urina", "fezes", "histo", "outro"]) if (l[k]) p.push(`${l[k]} ${k === "lamina" ? "lâmina" + (l[k] > 1 ? "s" : "") : k === "urina" ? "frasco" + (l[k] > 1 ? "s" : "") + " de urina" : k === "fezes" ? "coletor" + (l[k] > 1 ? "es" : "") + " de fezes" : k === "histo" ? "frasco" + (l[k] > 1 ? "s" : "") + " com formol" : "coletor" + (l[k] > 1 ? "es" : "") + " universal"} para ${lista(l.n[k])}`);
    l.comentario = p.join("; "); return l; });
  const total = { roxo: 0, vermelho: 0, cinza: 0, azul: 0, lamina: 0, urina: 0, fezes: 0, histo: 0, outro: 0 }; out.forEach((l) => Object.keys(total).forEach((c) => (total[c] += l[c])));
  return { labs: out, total };
}
