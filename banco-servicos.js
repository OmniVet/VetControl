// Banco de serviços da VetPlus (a planilha "Tabela de Serviços VETPLUS/SuperVet"): código, serviço, grupo, subgrupo, preço, custo, comissão...
// Coleções: `bancoServicos` (um doc por serviço, id = código; todos os usuários ativos leem; master/gerente editam)
//           `bancoCustos` (id = código, só custo e comissão; só master/gerente leem — o custo nunca aparece para a equipe).
// Importar/exportar planilha no mesmo formato da planilha da clínica. Serve ao Novo orçamento e ao preço dos profissionais de imagem da Requisição.
export function iniciarBanco(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, render, norm, carregarXLSX } = c;
  const { collection, doc, getDocs, writeBatch, setDoc, deleteDoc } = fb;
  const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const podeEditar = () => eu()?.role === "master" || ["gerente", "auxadm", "proprietario"].includes(eu()?.cargo);
  const num = (t) => { const s = String(t ?? "").trim().replace(/[^\d,.-]/g, ""); if (s === "") return null; const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : null; };
  const COLS = ["Código", "Serviço", "Tipo", "Grupo", "Subgrupo", "Preço", "Custo", "Preço mínimo", "Desconto máximo (%)", "Pode alterar o preço na venda?", "Paga comissão?", "Comissão (%)", "Comissão (R$)", "Duração (min)", "Atendimento", "Unidade", "Descrição do serviço"];
  const ALIAS_PROF = { "DR DYEGO": "Dr. Dheygo", "DR DHYEGO": "Dr. Dheygo", "DR DIEGO": "Dr. Dheygo", "DR ALLYSON": "Dr. Alisson", "DR ALISON": "Dr. Alisson" };
  const idDe = (cod) => String(cod).trim().replace(/[\/\s]+/g, "_");

  let cache = null, cacheEm = 0;
  async function carregarBanco(forcar = false) {
    if (!forcar && cache && Date.now() - cacheEm < 600000) return cache;
    const [s, k] = await Promise.all([getDocs(collection(db, "bancoServicos")), podeEditar() ? getDocs(collection(db, "bancoCustos")).catch(() => null) : null]);
    const custos = new Map((k?.docs || []).map((d) => [d.id, d.data()]));
    cache = s.docs.map((d) => ({ id: d.id, ...d.data(), ...(custos.get(d.id) || {}) })).filter((r) => r.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    cacheEm = Date.now(); return cache;
  }
  // Quem faz o serviço, quando o nome é "Exame – Dr. Fulano"
  function partirNome(nome) {
    const m = String(nome || "").match(/^(.+?)\s+[–—-]\s+(Dra?\.?\s+.+)$/i); if (!m) return { exame: nome, prof: "" };
    const prof = m[2].replace(/\s*\(.*\)\s*$/, "").trim(), al = ALIAS_PROF[norm(prof)]; return { exame: m[1].trim(), prof: al || prof };
  }
  // Serviço do banco no formato do Novo orçamento (um preço só, tabela PARTICULAR)
  const comoServico = (r) => ({ id: "b|" + r.id, nome: r.nome, categoria: r.grupo || "Outros", especie: "Ambas", porPeso: false, faixas: [{ de: 0, ate: 999, precos: { PARTICULAR: r.preco } }], ativo: true, doBanco: true, profBanco: partirNome(r.nome).prof });

  // Agrupa as linhas do banco que só mudam a faixa de peso ("Dipirona 0 a 5KG", "… 5,1 a 10KG", "… <50KG" = acima de 50 kg) em UM serviço com faixas, como o orçamento espera.
  function servicosDoBanco(rows) {
    const RX = /\s*(?:(\d+(?:[.,]\d+)?)\s*a\s*(\d+(?:[.,]\d+)?)|<\s*(\d+(?:[.,]\d+)?))\s*KG\s*$/i, n = (t) => Number(String(t).replace(",", ".")), grupos = new Map(), avulsos = [];
    rows.filter((r) => r.preco != null).forEach((r) => { const m = String(r.nome).match(RX); if (!m) return avulsos.push(r); const base = String(r.nome).replace(RX, "").trim(), k = norm(base) + "|" + norm(r.grupo || "");
      if (!grupos.has(k)) grupos.set(k, { base, grupo: r.grupo, linhas: [] }); grupos.get(k).linhas.push({ r, de: m[1] != null ? n(m[1]) : null, ate: m[2] != null ? n(m[2]) : null, acima: m[3] != null ? n(m[3]) : null }); });
    const out = avulsos.map(comoServico);
    grupos.forEach((g, k) => { if (g.linhas.length < 2) return g.linhas.forEach((l) => out.push(comoServico(l.r)));
      const fx = g.linhas.filter((l) => l.ate != null).sort((a, b) => a.ate - b.ate).map((l) => ({ de: l.de, ate: l.ate, precos: { PARTICULAR: l.r.preco }, codigo: l.r.codigo }));
      const maxAte = fx.length ? fx[fx.length - 1].ate : 0; g.linhas.filter((l) => l.acima != null).forEach((l) => fx.push({ de: Math.max(maxAte, l.acima) + 0.1, ate: 999, precos: { PARTICULAR: l.r.preco }, codigo: l.r.codigo }));
      const p0 = partirNome(g.base); out.push({ id: "b|g|" + idDe(norm(g.base) + "_" + norm(g.grupo || "")), nome: g.base, categoria: g.grupo || "Outros", especie: "Ambas", porPeso: true, faixas: fx, ativo: true, doBanco: true, profBanco: p0.prof }); });
    return out.sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
  }
  // Junta a tabela de imagem pronta com o que está no banco (o banco manda no valor; serviços novos entram)
  function imagemDoBanco(rows, base) {
    const lista = base.map((t) => ({ ...t })), chave = (e, p) => norm(e) + "|" + norm(p), idx = new Map(lista.map((t, i) => [chave(t.exame, t.profissional), i]));
    rows.filter((r) => r.grupo === "Terceirizados" && ["Imagem", "Cardiologia", "Laudos"].includes(r.subgrupo) && !/^consulta/i.test(r.nome) && r.preco != null).forEach((r) => {
      const { exame, prof } = partirNome(r.nome); if (!prof) return; const k = chave(exame, prof);
      if (idx.has(k)) lista[idx.get(k)].valor = Number(r.preco); else { idx.set(k, lista.length); lista.push({ codigo: r.codigo, exame, profissional: prof, valor: Number(r.preco), interno: false }); } });
    return lista;
  }

  let busca = "", fGrupo = "", fSub = "";
  const sel = new Set();
  async function tela(v) {
    const rows = await carregarBanco(true), edit = podeEditar();
    const grupos = [...new Set(rows.map((r) => r.grupo).filter(Boolean))].sort();
    v.innerHTML = `<div class="barra"><h2>Listagem de serviços particular (VetPlus)</h2><input id="bB" placeholder="Buscar serviço, código ou médico…" value="${esc(busca)}">
      <select id="bG"><option value="">Todos os grupos</option>${grupos.map((g) => `<option ${g === fGrupo ? "selected" : ""}>${esc(g)}</option>`).join("")}</select><select id="bS"></select>
      <button class="btn" id="bExp">⬇ Exportar planilha</button>${edit ? `<button class="btn" id="bImp">⬆ Importar planilha</button><button class="btn primary" id="bNovo">+ Novo serviço</button>` : ""}</div>
    <p class="muted small">É daqui que saem os preços do <b>Novo orçamento</b> e os valores dos profissionais de imagem na <b>Requisição</b>. Para corrigir muita coisa de uma vez: exporte, ajuste na planilha e importe de volta (o <b>Código</b> identifica o serviço: com código existente a linha atualiza, sem código cria).${edit ? "" : " Só Master e Gerente editam."}</p>
    ${edit ? `<div class="card" id="bAj"><b>⚙ Ajustar preços em lote</b> <span class="muted small">— pesquise a categoria (ex.: Quimioterapia), marque os serviços e aplique um ajuste.</span>
      <div class="barra" style="margin-top:6px"><select id="ajModo"><option value="pct-">Diminuir em %</option><option value="pct+">Aumentar em %</option><option value="rs-">Diminuir em R$</option><option value="rs+">Aumentar em R$</option></select>
      <input id="ajVal" placeholder="Valor (ex.: 10 ou 5)" style="width:150px" inputmode="decimal"><label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" id="ajRed" checked> Arredondar para R$ inteiro</label>
      <button class="btn" id="ajMarcar">Marcar todos da lista</button><button class="btn" id="ajLimpar">Limpar marcação</button><button class="btn primary" id="ajGo">Ver e aplicar</button></div><div class="small" id="ajInfo"></div></div>` : ""}
    <p class="small" id="bInfo"></p><div class="tabela-wrap"><table><thead><tr><th>${edit ? `<input type="checkbox" id="bAll" title="Marcar todos os que aparecem na lista">` : ""}</th><th>Código</th><th>Serviço</th><th>Grupo</th><th>Subgrupo</th><th>Preço</th>${edit ? "<th>Custo</th><th>Margem</th>" : ""}<th>Un.</th><th></th></tr></thead><tbody id="bTb"></tbody></table></div>`;
    const desenhar = () => {
      const subs = [...new Set(rows.filter((r) => !fGrupo || r.grupo === fGrupo).map((r) => r.subgrupo).filter(Boolean))].sort();
      $("#bS").innerHTML = `<option value="">Todos os subgrupos</option>` + subs.map((s) => `<option ${s === fSub ? "selected" : ""}>${esc(s)}</option>`).join("");
      const q = norm(busca), lista = rows.filter((r) => (!fGrupo || r.grupo === fGrupo) && (!fSub || r.subgrupo === fSub) && (!q || norm(`${r.codigo} ${r.nome}`).includes(q))), mostra = lista.slice(0, 300);
      $("#bInfo").textContent = `${lista.length} serviço(s) de ${rows.length}${lista.length > 300 ? " — mostrando os 300 primeiros, refine a busca" : ""}.`;
      $("#bTb").innerHTML = mostra.map((r) => `<tr><td>${edit ? `<input type="checkbox" data-s="${r.id}" ${sel.has(r.id) ? "checked" : ""}>` : ""}</td><td class="small">${esc(r.codigo || "")}</td><td><b>${esc(r.nome)}</b>${r.descricao ? `<div class="muted small">${esc(r.descricao)}</div>` : ""}</td><td class="small">${esc(r.grupo || "")}</td><td class="small">${esc(r.subgrupo || "")}</td>
        <td>${r.preco != null ? brl(r.preco) : "—"}</td>${edit ? `<td>${r.custo != null ? brl(r.custo) : "—"}</td><td class="small">${r.custo != null && r.preco ? Math.round((1 - r.custo / r.preco) * 100) + "%" : ""}</td>` : ""}<td class="small">${esc(r.unidade || "")}</td>
        <td>${edit ? `<button class="btn small" data-e="${r.id}">Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="10" class="muted">${rows.length ? "Nada encontrado." : "O banco está vazio. Clique em “Importar planilha” e escolha a planilha de serviços da clínica."}</td></tr>`;
    };
    desenhar();
    $("#bB").oninput = (e) => { busca = e.target.value; desenhar(); };
    $("#bG").onchange = (e) => { fGrupo = e.target.value; fSub = ""; desenhar(); };
    $("#bS").onchange = (e) => { fSub = e.target.value; desenhar(); };
    $("#bTb").onclick = (e) => { const b = e.target.closest("[data-e]"); if (b) modalServico(rows.find((r) => r.id === b.dataset.e)); };
    const filtrada = () => { const q = norm(busca); return rows.filter((r) => (!fGrupo || r.grupo === fGrupo) && (!fSub || r.subgrupo === fSub) && (!q || norm(`${r.codigo} ${r.nome}`).includes(q))); };
    const atualizaSel = () => { $("#ajInfo") && ($("#ajInfo").textContent = sel.size ? `${sel.size} serviço(s) marcado(s).` : "Nenhum serviço marcado."); };
    atualizaSel();
    $("#bTb").onchange = (e) => { const c = e.target.closest("[data-s]"); if (!c) return; c.checked ? sel.add(c.dataset.s) : sel.delete(c.dataset.s); atualizaSel(); };
    $("#bAll") && ($("#bAll").onchange = (e) => { filtrada().forEach((r) => (e.target.checked ? sel.add(r.id) : sel.delete(r.id))); desenhar(); atualizaSel(); });
    $("#ajMarcar") && ($("#ajMarcar").onclick = () => { filtrada().forEach((r) => sel.add(r.id)); desenhar(); atualizaSel(); });
    $("#ajLimpar") && ($("#ajLimpar").onclick = () => { sel.clear(); desenhar(); atualizaSel(); });
    $("#ajGo") && ($("#ajGo").onclick = () => {
      const alvo = rows.filter((r) => sel.has(r.id) && r.preco != null); const val = num($("#ajVal").value), modo = $("#ajModo").value, red = $("#ajRed").checked;
      if (!alvo.length) return toast("Marque pelo menos um serviço com preço."); if (val == null || val <= 0) return toast("Digite o valor do ajuste.");
      const novo = (p) => { let n = modo === "pct-" ? p * (1 - val / 100) : modo === "pct+" ? p * (1 + val / 100) : modo === "rs-" ? p - val : p + val; n = Math.max(0, n); return red ? Math.round(n) : Math.round(n * 100) / 100; };
      const nomeModo = { "pct-": `diminuir ${val}%`, "pct+": `aumentar ${val}%`, "rs-": `diminuir ${brl(val)}`, "rs+": `aumentar ${brl(val)}` }[modo];
      abrirModal("Conferir o ajuste", `<p>Vou <b>${nomeModo}</b> em <b>${alvo.length}</b> serviço(s). Veja os primeiros:</p><div class="tabela-wrap"><table><thead><tr><th>Serviço</th><th>Antes</th><th>Depois</th></tr></thead><tbody>${alvo.slice(0, 12).map((r) => `<tr><td class="small">${esc(r.nome)}</td><td>${brl(r.preco)}</td><td><b>${brl(novo(r.preco))}</b></td></tr>`).join("")}</tbody></table></div>${alvo.length > 12 ? `<p class="muted small">…e mais ${alvo.length - 12}.</p>` : ""}<p class="muted small">Preço mínimo e custo não mudam. Dica: exporte a planilha antes, como cópia de segurança.</p>`,
      async () => { for (let i = 0; i < alvo.length; i += 200) { const b = writeBatch(db); alvo.slice(i, i + 200).forEach((r) => b.update(doc(db, "bancoServicos", r.id), { preco: novo(r.preco) })); await b.commit(); }
        cache = null; sel.clear(); toast(`${alvo.length} preço(s) ajustado(s).`); }, "Aplicar ajuste");
    });
    $("#bNovo") && ($("#bNovo").onclick = () => modalServico({}));
    $("#bImp") && ($("#bImp").onclick = modalImportar);
    $("#bExp").onclick = async () => {
      await carregarXLSX(); const dados = [COLS, ...rows.map((r) => [r.codigo || "", r.nome || "", r.tipo || "Serviço", r.grupo || "", r.subgrupo || "", r.preco ?? "", edit ? (r.custo ?? "") : "", r.minimo ?? "", r.descMax ?? "", r.alteraPreco || "", r.comissaoPaga || "", r.comissaoPct ?? "", r.comissaoRs ?? "", r.duracao ?? "", r.atendimento || "", r.unidade || "UN", r.descricao || ""])];
      const ws = XLSX.utils.aoa_to_sheet(dados); ws["!cols"] = COLS.map((_, i) => ({ wch: i === 1 ? 60 : i === 16 ? 40 : 14 })); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Serviços");
      XLSX.writeFile(wb, `Banco_de_servicos_VetPlus_${new Date().toISOString().slice(0, 10)}.xlsx`); toast(`${rows.length} serviços exportados${edit ? "" : " (sem custo)"}.`); };
  }

  function modalServico(r) {
    abrirModal(r.id ? "Editar serviço" : "Novo serviço", `
      <div class="duas"><label>Código<input name="codigo" value="${esc(r.codigo || "")}" ${r.id ? "readonly" : ""} placeholder="Ex.: VUSG040"></label><label>Unidade<input name="unidade" value="${esc(r.unidade || "UN")}"></label></div>
      <label>Serviço (para exame de profissional, termine com “– Dr. Nome”)<input name="nome" required value="${esc(r.nome || "")}" placeholder="Ex.: Ultrassom Abdominal – Dr. Rodrigo Noronha"></label>
      <div class="duas"><label>Grupo<input name="grupo" value="${esc(r.grupo || "")}" list="dlBG"></label><label>Subgrupo<input name="subgrupo" value="${esc(r.subgrupo || "")}"></label></div>
      <datalist id="dlBG">${["Atendimento", "Internação", "Procedimentos", "Cirurgias", "Anestesia", "Laboratório", "Terceirizados", "Imagem", "Preventivos", "Estética", "Conveniência"].map((g) => `<option value="${g}">`).join("")}</datalist>
      <div class="duas"><label>Preço (R$)<input name="preco" value="${r.preco ?? ""}"></label><label>Custo / repasse (R$) — só Master/Gerente veem<input name="custo" value="${r.custo ?? ""}"></label></div>
      <label>Descrição<input name="descricao" value="${esc(r.descricao || "")}"></label>
      ${r.id ? `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="apagar"> Apagar este serviço do banco</label>` : ""}`,
    async (f) => {
      const cod = String(f.codigo || "").trim() || "N" + Date.now().toString(36).toUpperCase(), id = r.id || idDe(cod);
      if (r.id && f.apagar) { if (!confirm("Apagar este serviço do banco?")) throw new Error("Cancelado."); await deleteDoc(doc(db, "bancoServicos", r.id)); await deleteDoc(doc(db, "bancoCustos", r.id)).catch(() => {}); cache = null; toast("Serviço apagado."); render(); return; }
      await setDoc(doc(db, "bancoServicos", id), { codigo: cod, nome: f.nome.trim(), tipo: r.tipo || "Serviço", grupo: f.grupo.trim(), subgrupo: f.subgrupo.trim(), preco: num(f.preco), unidade: f.unidade || "UN", descricao: f.descricao || "", minimo: r.minimo ?? null, descMax: r.descMax ?? null, alteraPreco: r.alteraPreco || "", comissaoPaga: r.comissaoPaga || "", comissaoPct: r.comissaoPct ?? null, comissaoRs: r.comissaoRs ?? null, duracao: r.duracao ?? null, atendimento: r.atendimento || "", ativo: true });
      await setDoc(doc(db, "bancoCustos", id), { custo: num(f.custo) }); cache = null; toast("Serviço salvo."); render();
    });
  }

  function modalImportar() {
    abrirModal("Importar planilha de serviços", `
      <p class="small">Escolha a planilha da clínica (aba <b>Serviços</b>, com as colunas: ${COLS.slice(0, 7).join(" · ")}…). Linhas com o mesmo <b>Código</b> atualizam o serviço; as novas são criadas.</p>
      <input type="file" id="bArq" accept=".xlsx,.xls,.csv">
      <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="limpar"> Apagar do banco o que <b>não estiver</b> na planilha</label>`,
    async (f) => {
      const arq = $("#bArq").files[0]; if (!arq) throw new Error("Escolha o arquivo da planilha.");
      await carregarXLSX(); const wb = XLSX.read(await arq.arrayBuffer(), { type: "array" }), ws = wb.Sheets["Serviços"] || wb.Sheets[wb.SheetNames[0]];
      const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }); const cab = (linhas[0] || []).map((h) => norm(h)), col = (n) => cab.indexOf(norm(n));
      const iNome = col("Serviço"); if (iNome < 0) throw new Error("Não achei a coluna “Serviço” na primeira linha.");
      const g = (l, n) => { const i = col(n); return i < 0 ? "" : l[i]; }, txt = (x) => String(x ?? "").trim();
      const itens = linhas.slice(1).filter((l) => txt(l[iNome])).map((l) => ({ cod: txt(g(l, "Código")), s: { codigo: txt(g(l, "Código")), nome: txt(l[iNome]), tipo: txt(g(l, "Tipo")) || "Serviço", grupo: txt(g(l, "Grupo")), subgrupo: txt(g(l, "Subgrupo")), preco: num(g(l, "Preço")), minimo: num(g(l, "Preço mínimo")), descMax: num(g(l, "Desconto máximo (%)")), alteraPreco: txt(g(l, "Pode alterar o preço na venda?")), comissaoPaga: txt(g(l, "Paga comissão?")), comissaoPct: num(g(l, "Comissão (%)")), comissaoRs: num(g(l, "Comissão (R$)")), duracao: num(g(l, "Duração (min)")), atendimento: txt(g(l, "Atendimento")), unidade: txt(g(l, "Unidade")) || "UN", descricao: txt(g(l, "Descrição do serviço")), ativo: true }, custo: num(g(l, "Custo")) }));
      if (!itens.length) throw new Error("Nenhuma linha com nome de serviço.");
      const ids = new Set(); itens.forEach((it, i) => { it.id = it.cod ? idDe(it.cod) : "N" + Date.now().toString(36).toUpperCase() + i; it.s.codigo = it.cod || it.id; ids.add(it.id); });
      for (let i = 0; i < itens.length; i += 200) { const b = writeBatch(db); itens.slice(i, i + 200).forEach((it) => { b.set(doc(db, "bancoServicos", it.id), it.s); b.set(doc(db, "bancoCustos", it.id), { custo: it.custo }); }); await b.commit(); }
      let apagados = 0;
      if (f.limpar) { const velhos = (await getDocs(collection(db, "bancoServicos"))).docs.filter((d) => !ids.has(d.id)); apagados = velhos.length;
        for (let i = 0; i < velhos.length; i += 200) { const b = writeBatch(db); velhos.slice(i, i + 200).forEach((d) => { b.delete(d.ref); b.delete(doc(db, "bancoCustos", d.id)); }); await b.commit(); } }
      cache = null; toast(`${itens.length} serviços importados${apagados ? `, ${apagados} removidos` : ""}.`); render();
    }, "Importar");
  }

  return { telas: { "banco-servicos": tela }, carregarBanco, imagemDoBanco, comoServico, servicosDoBanco, partirNome };
}
