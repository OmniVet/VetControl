// Fornecedores por categoria: onde compramos / contratamos cada coisa, com valores por produto ou serviço e comparação entre fornecedores.
// Coleções: `fornCat` (categorias) e `fornLista` (fornecedores, cada um com `itens[]`: {id, item, valor, unid, data, obs}). Leitura: usuário ativo; escrita: master/estoquista.
export function iniciarFornCat(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, hoje, render, norm } = c, produtosDe = c.produtos || (() => []);
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } = fb, clinica = c.clinica || "a clínica";
  const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (n) => (await getDocs(collection(db, n))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const novoId = () => Math.random().toString(36).slice(2, 10);
  const podeEditar = () => ["master", "estoquista"].includes(eu()?.role) || ["gerente", "auxadm", "proprietario"].includes(eu()?.cargo);
  const num = (t) => { const s = String(t ?? "").trim().replace(/[^\d,.-]/g, ""); if (!s) return 0; return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) || 0; };
  const SUGESTOES = ["Medicamentos e insumos veterinários", "Insumos hospitalares humanos", "Material de limpeza", "Material de escritório", "Dedetizadoras", "Medicamentos", "Material hospitalar", "Descartáveis", "Material de limpeza", "Manutenção de equipamentos", "Rações e alimentos", "Gráfica e impressos", "Internet e TI"];
  // Estrutura da clínica (código, nome, abas do estoque que ela abastece). Criada pelo botão "Criar a estrutura da clínica".
  const ARVORE = [
    { c: "1", n: "Distribuidora hospitalar humana", d: [] }, { c: "1.1", n: "Geral", d: ["Hospitalar Humano"] }, { c: "1.2", n: "Distribuidora de medicamentos especiais", d: ["Especiais e Oncológicos", "Distribuidora de Medicamentos Especiais"] }, { c: "1.3", n: "Fornecedoras de fios de sutura", d: ["Distribuidora Odontológica"] },
    { c: "2", n: "Distribuidora veterinária", d: [] }, { c: "2.1", n: "Distribuidora veterinária geral", d: ["Veterinário"] }, { c: "2.2", n: "Distribuidora de ração", d: [] }, { c: "2.3", n: "Fornecedores de produtos especiais (Trucut, agulha de biópsia)", d: ["Insumos Especiais (Medwell)"] }, { c: "2.4", n: "Medula óssea", d: [] },
    { c: "3", n: "Distribuidora de limpeza e estoque", d: ["Limpeza e Escritório"] },
    { c: "4", n: "Gráficas", d: [] }, { c: "4.1", n: "Marketing", d: [] },
    { c: "5", n: "Fornecedores de serviços", d: [] }, { c: "5.1", n: "Eletricista", d: [] }, { c: "5.2", n: "Câmeras", d: [] }, { c: "5.3", n: "Testes de potabilidade", d: [] }, { c: "5.4", n: "Dedetizadoras", d: [] }, { c: "5.5", n: "Outros", d: [] }
  ];
  let sel = "todas", busca = "", vista = "lista";
  const estrelas = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
  const zap = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? "55" : ""}${d}` : ""; };

  let cache = null;
  async function tela(v, recarregar = true) {
    const [cats, forns] = recarregar || !cache ? await Promise.all([lista("fornCat"), lista("fornLista")]) : cache; cache = [cats, forns];
    const chaveCod = (x) => (x.codigo || "zz").split(".").map((n) => n.padStart(3, "0")).join(".");
    cats.sort((a, b) => chaveCod(a).localeCompare(chaveCod(b)) || a.nome.localeCompare(b.nome, "pt"));
    const filhos = (id) => cats.filter((x) => (x.pai || "") === (id || "")), desc = (id) => [id, ...filhos(id).flatMap((x) => desc(x.id))];
    const rotulo = (x) => (x.codigo ? x.codigo + " · " : "") + x.nome, caminho = (x) => { const p = x.pai && cats.find((y) => y.id === x.pai); return p ? caminho(p) + " › " + rotulo(x) : rotulo(x); };
    const raiz = (x) => { const p = x.pai && cats.find((y) => y.id === x.pai); return p ? raiz(p) : x; };
    if (sel !== "todas" && !cats.some((x) => x.id === sel)) sel = "todas";
    const edit = podeEditar(), nomeCat = (id) => { const x = cats.find((y) => y.id === id); return x ? caminho(x) : "Sem categoria"; };
    const q = norm(busca);
    const casa = (f) => !q || norm(`${f.nome} ${f.contato || ""} ${f.telefone || ""} ${f.obs || ""} ${nomeCat(f.catId)}`).includes(q) || (f.itens || []).some((i) => norm(`${i.item} ${i.obs || ""}`).includes(q));
    const idsSel = sel === "todas" ? null : desc(sel), doCat = forns.filter((f) => !idsSel || idsSel.includes(f.catId));
    // menor valor de cada item (mesmo nome) entre os fornecedores da mesma categoria
    const menores = {}; forns.forEach((f) => (f.itens || []).forEach((i) => { if (!(i.valor > 0)) return; const k = f.catId + "|" + norm(i.item); if (menores[k] == null || i.valor < menores[k]) menores[k] = i.valor; }));
    const nForn = (id) => forns.filter((f) => desc(id).includes(f.catId)).length;
    const faltaArvore = ARVORE.some((n) => !cats.some((x) => x.codigo === n.c));
    const catSel = sel !== "todas" ? cats.find((x) => x.id === sel) : null, rootSel = catSel ? raiz(catSel) : null;
    let distr = []; if (catSel) { try { distr = (await getDocs(collection(db, "fornecedores"))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch { /* sem permissão: ignora */ } }
    const distsSel = catSel ? [...new Set(desc(sel).flatMap((i) => cats.find((x) => x.id === i)?.dist || []))] : [];
    const prodsEstoque = produtosDe();

    v.innerHTML = `<div class="barra"><h2>Fornecedores</h2><input id="fcB" placeholder="🔎 Procurar fornecedor, produto ou serviço…" value="${esc(busca)}">${edit ? `<button class="btn" id="fcNC">+ Nova categoria</button><button class="btn primary" id="fcNF">+ Novo fornecedor</button>` : ""}</div>
      <div class="fc-chips"><button class="btn ${sel === "todas" ? "primary" : ""}" data-c="todas">Todas (${forns.length})</button>${filhos("").map((x) => `<button class="btn ${rootSel?.id === x.id ? "primary" : ""}" data-c="${x.id}">${esc(rotulo(x))} (${nForn(x.id)})</button>`).join("")}
        ${edit && faltaArvore ? `<button class="btn" id="fcArv">✨ Criar a estrutura da clínica</button>` : ""}</div>
      ${rootSel && filhos(rootSel.id).length ? `<div class="fc-chips" style="margin-left:14px"><button class="btn small ${sel === rootSel.id ? "primary" : ""}" data-c="${rootSel.id}">Tudo de ${esc(rotulo(rootSel))}</button>${filhos(rootSel.id).map((x) => `<button class="btn small ${sel === x.id ? "primary" : ""}" data-c="${x.id}">${esc(rotulo(x))} (${nForn(x.id)})</button>`).join("")}</div>` : ""}
      ${catSel ? `<div class="card" style="padding:8px 12px;margin:8px 0"><b>${esc(caminho(catSel))}</b>
        ${distsSel.length ? distsSel.map((d) => { const ps = prodsEstoque.filter((p) => p.categoria === d), fs = distr.filter((f) => f.distribuidora === d); return `<div class="small">📦 Abastece a aba <b>${esc(d)}</b> do estoque (${ps.length} produto(s)). ${fs.length ? "Distribuidoras de compra: " + fs.map((f) => `<b>${esc(f.nome)}</b>${f.whatsapp ? " · " + esc(f.whatsapp) : ""}`).join("; ") + ` — <a href="#fornecedores">editar</a>` : `Nenhuma distribuidora cadastrada para esta aba ainda — <a href="#fornecedores">cadastrar</a>.`}</div>`; }).join("") : `<div class="small muted">Sem aba de estoque ligada a esta categoria.</div>`}
        ${edit ? `<p class="small" style="margin:6px 0 0"><button class="btn small" id="fcRen">✏️ Renomear / código</button> <button class="btn small" id="fcSub">+ Subcategoria aqui</button> <button class="btn small danger" id="fcDelC">🗑 Apagar categoria</button></p>` : ""}</div>` : ""}
      <div class="tabs"><button class="btn ${vista === "lista" ? "ativo" : ""}" data-vi="lista">Fornecedores</button><button class="btn ${vista === "comp" ? "ativo" : ""}" data-vi="comp">⚖️ Comparar preços</button></div>
      <div id="fcCorpo"></div>`;

    const corpo = $("#fcCorpo");
    if (vista === "lista") {
      const L = doCat.filter(casa).sort((a, b) => (b.importante ? 1 : 0) - (a.importante ? 1 : 0) || a.nome.localeCompare(b.nome, "pt"));
      corpo.innerHTML = L.map((f) => { const itens = (f.itens || []).filter((i) => !q || norm(`${i.item} ${i.obs || ""}`).includes(q) || norm(f.nome).includes(q)).sort((a, b) => a.item.localeCompare(b.item, "pt"));
        return `<div class="req-card fc-card" style="border-left-color:${f.importante ? "#d4a017" : "#c9d3e3"}"><div class="req-topo"><div><b class="req-pac">${f.importante ? "⭐ " : ""}${esc(f.nome)}</b> <span class="tag neutro">${esc(nomeCat(f.catId))}</span> ${f.nota ? `<span style="color:#d4a017" title="Nota de confiança / atendimento">${estrelas(f.nota)}</span>` : ""}
          <div class="small muted">${esc([f.contato, f.telefone].filter(Boolean).join(" · "))}${zap(f.telefone) ? ` · <a href="${zap(f.telefone)}" target="_blank">WhatsApp</a>` : ""}${f.obs ? `<br>${esc(f.obs)}` : ""}</div></div>
          ${edit ? `<div class="req-acoes"><button class="btn small primary" data-ai="${f.id}">+ Produto / serviço</button><button class="btn small" data-ef="${f.id}">✏️ Editar</button><button class="btn small danger" data-df="${f.id}">🗑</button></div>` : ""}</div>
          ${itens.length ? `<table class="tab-linhas"><thead><tr><th>Produto / serviço</th><th>Valor</th><th>Cotado em</th><th>Obs.</th><th></th></tr></thead><tbody>${itens.map((i) => { const barato = i.valor > 0 && menores[f.catId + "|" + norm(i.item)] === i.valor && forns.filter((z) => z.catId === f.catId && (z.itens || []).some((y) => norm(y.item) === norm(i.item) && y.valor > 0)).length > 1;
            return `<tr><td><b>${esc(i.item)}</b></td><td>${i.valor > 0 ? brl(i.valor) : "—"} <span class="small muted">${esc(i.unid || "")}</span>${barato ? ` <span class="tag ok">mais barato</span>` : ""}</td><td class="small">${esc(br(i.data))}</td><td class="small">${esc(i.obs || "")}</td>
              <td>${edit ? `<button class="btn small" data-ei="${f.id}|${i.id}">✏️</button><button class="btn small danger" data-di="${f.id}|${i.id}">✕</button>` : ""}</td></tr>`; }).join("")}</tbody></table>` : `<p class="muted small" style="padding:8px 14px">Nenhum produto ou serviço lançado ainda.</p>`}</div>`; }).join("")
        || `<p class="muted">${forns.length ? "Nada encontrado." : "Nenhum fornecedor ainda. Crie uma categoria e depois clique em “+ Novo fornecedor”."}</p>`;
    } else {
      const grupos = (sel === "todas" ? cats : cats.filter((x) => x.id === sel)).map((cat) => ({ cat, fs: forns.filter((f) => f.catId === cat.id) })).filter((g) => g.fs.length);
      corpo.innerHTML = `<p class="muted small">Cada linha é um produto ou serviço lançado com o <b>mesmo nome</b> em mais de um fornecedor. O valor verde é o mais barato. Para o resultado ficar certo, escreva o nome do item sempre igual (ex.: “Dedetização”, “Limpeza de caixa d’água”).</p>` + (grupos.map(({ cat, fs }) => {
        const itens = {}; fs.forEach((f) => (f.itens || []).forEach((i) => { if (!(i.valor > 0)) return; const k = norm(i.item); (itens[k] ||= { nome: i.item, v: {} }).v[f.id] = i; }));
        const linhas = Object.values(itens).filter((r) => !q || norm(r.nome).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
        const vitorias = {}; linhas.forEach((r) => { const vs = Object.entries(r.v); if (vs.length < 2) return; const m = Math.min(...vs.map(([, i]) => i.valor)); vs.filter(([, i]) => i.valor === m).forEach(([id]) => (vitorias[id] = (vitorias[id] || 0) + 1)); });
        return `<h3>${esc(cat.nome)}</h3><div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Produto / serviço</th>${fs.map((f) => `<th>${esc(f.nome)}${f.nota ? `<div style="color:#d4a017;font-weight:400">${estrelas(f.nota)}</div>` : ""}</th>`).join("")}<th>Mais barato</th><th>Diferença</th></tr></thead><tbody>
          ${linhas.map((r) => { const vs = Object.entries(r.v), m = Math.min(...vs.map(([, i]) => i.valor)), M = Math.max(...vs.map(([, i]) => i.valor)), ganhador = vs.filter(([, i]) => i.valor === m).map(([id]) => fs.find((f) => f.id === id)?.nome);
            return `<tr><td><b>${esc(r.nome)}</b></td>${fs.map((f) => { const i = r.v[f.id]; return `<td class="${i && vs.length > 1 && i.valor === m ? "cor-azul" : ""}">${i ? `<b>${brl(i.valor)}</b><div class="small muted">${esc(i.unid || "")} ${i.data ? "· " + esc(br(i.data)) : ""}</div>` : `<span class="muted">—</span>`}</td>`; }).join("")}
              <td>${vs.length > 1 ? esc(ganhador.join(", ")) : `<span class="muted small">só 1 fornecedor</span>`}</td><td class="small">${vs.length > 1 ? `${brl(M - m)} (${Math.round(((M - m) / m) * 100)}%)` : "—"}</td></tr>`; }).join("") || `<tr><td colspan="${fs.length + 3}" class="muted">Nenhum item com valor.</td></tr>`}</tbody></table></div>
          <p class="small"><b>Resumo:</b> ${fs.map((f) => `${esc(f.nome)}: mais barato em <b>${vitorias[f.id] || 0}</b> item(ns)${f.nota ? ` · nota ${f.nota}/5` : ""}`).join(" &nbsp;|&nbsp; ")}</p>`; }).join("") || `<p class="muted">Nada para comparar ainda: lance valores nos fornecedores.</p>`);
    }

    $("#fcB").oninput = (e) => { busca = e.target.value; tela(v, false); $("#fcB").focus(); const el = $("#fcB"); el.setSelectionRange(el.value.length, el.value.length); };
    v.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { sel = b.dataset.c; tela(v, false); }));
    v.querySelectorAll("[data-vi]").forEach((b) => (b.onclick = () => { vista = b.dataset.vi; tela(v, false); }));
    const sal = async (fn, msg) => { await fn(); toast(msg); render(); };
    $("#fcNC") && ($("#fcNC").onclick = () => formCat());
    $("#fcArv") && ($("#fcArv").onclick = () => sal(async () => {
      const atuais = await lista("fornCat"), idPorCod = {};
      for (const n of ARVORE) { const paiCod = n.c.includes(".") ? n.c.split(".").slice(0, -1).join(".") : "", pai = paiCod ? idPorCod[paiCod] : "";
        const porCod = atuais.find((x) => x.codigo === n.c), porNome = !porCod && atuais.find((x) => !x.codigo && norm(x.nome) === norm(n.n));
        if (porCod) { idPorCod[n.c] = porCod.id; if (!porCod.dist) await updateDoc(doc(db, "fornCat", porCod.id), { dist: n.d }); }
        else if (porNome) { await updateDoc(doc(db, "fornCat", porNome.id), { codigo: n.c, pai, dist: n.d }); idPorCod[n.c] = porNome.id; }
        else { const r = await addDoc(collection(db, "fornCat"), { nome: n.n, codigo: n.c, pai, dist: n.d, criadoEm: serverTimestamp() }); idPorCod[n.c] = r.id; } }
    }, "Estrutura criada. Pode renomear, mudar o código ou criar subcategorias."));
    const formCat = (cat = {}, paiPadrao = "") => abrirModal(cat.id ? "Renomear categoria" : "Nova categoria", `<label>Nome<input name="nome" required value="${esc(cat.nome || "")}" placeholder="ex.: Dedetizadoras"></label>
      <div class="duas"><label>Código (ex.: 5.5)<input name="codigo" value="${esc(cat.codigo || "")}"></label>${cat.id ? "" : `<label>Dentro de (vazio = categoria principal)<select name="pai"><option value="">— principal —</option>${cats.map((x) => `<option value="${x.id}" ${x.id === paiPadrao ? "selected" : ""}>${esc(caminho(x))}</option>`).join("")}</select></label>`}</div>`,
      async (f) => { if (cat.id) { await updateDoc(doc(db, "fornCat", cat.id), { nome: f.nome.trim(), codigo: f.codigo.trim() }); toast("Categoria salva."); } else { const r = await addDoc(collection(db, "fornCat"), { nome: f.nome.trim(), codigo: f.codigo.trim(), pai: f.pai || "", dist: [], criadoEm: serverTimestamp() }); sel = r.id; toast("Categoria criada."); } render(); });
    $("#fcRen") && ($("#fcRen").onclick = () => formCat(cats.find((x) => x.id === sel)));
    $("#fcSub") && ($("#fcSub").onclick = () => formCat({}, sel));
    $("#fcDelC") && ($("#fcDelC").onclick = async () => { if (nForn(sel)) return toast("Esta categoria (ou suas subcategorias) ainda tem fornecedores. Apague ou mude eles de categoria primeiro."); if (filhos(sel).length) return toast("Apague primeiro as subcategorias."); if (!confirm("Apagar esta categoria?")) return; await deleteDoc(doc(db, "fornCat", sel)); sel = "todas"; render(); });

    const formForn = (f = {}) => abrirModal(f.id ? "Editar fornecedor" : "Novo fornecedor", `
      <label>Categoria<select name="catId" required>${cats.map((x) => `<option value="${x.id}" ${(f.catId || (sel !== "todas" ? sel : "")) === x.id ? "selected" : ""}>${esc(caminho(x))}</option>`).join("")}</select></label>
      <label>Nome do fornecedor<input name="nome" required value="${esc(f.nome || "")}"></label>
      <div class="duas"><label>Vendedor(a) (nome)<input name="contato" value="${esc(f.contato || "")}"></label><label>Telefone / WhatsApp<input name="telefone" value="${esc(f.telefone || "")}"></label></div>
      <div class="duas"><label>Nota de confiança / atendimento<select name="nota"><option value="0">Sem nota</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${f.nota === n ? "selected" : ""}>${"★".repeat(n)} (${n})</option>`).join("")}</select></label>
      <label style="flex-direction:row;gap:8px;align-items:center;align-self:end"><input type="checkbox" name="importante" ${f.importante ? "checked" : ""}> ⭐ Fornecedor importante na rotina</label></div>
      <label>Recebe cobrança de laudo de (laboratório ou médico, como aparece na requisição; vários separados por vírgula)<input name="vinculo" value="${esc(f.vinculo || "")}" placeholder="Ex.: LIAN, TECSA  ou  Dr. Dheygo"></label>
      <label>Comentário (ex.: "essa é a minha preferência")<textarea name="obs" rows="2">${esc(f.obs || "")}</textarea></label>`,
      async (d) => { const dados = { catId: d.catId, nome: d.nome.trim(), contato: d.contato.trim(), telefone: d.telefone.trim(), nota: Number(d.nota || 0), importante: !!d.importante, vinculo: (d.vinculo || "").trim(), obs: d.obs.trim() };
        f.id ? await updateDoc(doc(db, "fornLista", f.id), dados) : await addDoc(collection(db, "fornLista"), { ...dados, itens: [], criadoEm: serverTimestamp(), criadoPor: eu().nome });
        toast("Fornecedor salvo."); render(); });
    $("#fcNF") && ($("#fcNF").onclick = () => (cats.length ? formForn() : toast("Crie uma categoria primeiro.")));

    const formItem = (f, i = {}) => { const nomes = [...new Set(forns.filter((z) => z.catId === f.catId).flatMap((z) => (z.itens || []).map((y) => y.item)))];
      abrirModal(`${i.id ? "Editar" : "Novo"} produto / serviço — ${f.nome}`, `<datalist id="fcDl">${nomes.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
        <label>Produto ou serviço<input name="item" list="fcDl" required value="${esc(i.item || "")}" placeholder="ex.: Dedetização / Limpeza de caixa d’água"></label>
        <div class="duas"><label>Valor (R$)<input name="valor" inputmode="decimal" value="${i.valor ? String(i.valor).replace(".", ",") : ""}" placeholder="ex.: 350,00"></label><label>Por quê / unidade<input name="unid" value="${esc(i.unid || "")}" placeholder="ex.: por aplicação, por caixa, mensal"></label></div>
        <div class="duas"><label>Data da cotação<input type="date" name="data" value="${esc(i.data || hoje())}"></label><label>Observação<input name="obs" value="${esc(i.obs || "")}"></label></div>
        <p class="muted small">Dica: escreva o nome do item igual em todos os fornecedores para a comparação funcionar.</p>`,
        async (d) => { const it = { id: i.id || novoId(), item: d.item.trim(), valor: num(d.valor), unid: d.unid.trim(), data: d.data, obs: d.obs.trim() }, itens = i.id ? (f.itens || []).map((y) => (y.id === i.id ? it : y)) : [...(f.itens || []), it];
          await updateDoc(doc(db, "fornLista", f.id), { itens }); toast("Salvo."); render(); }); };
    corpo.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.ai) return formItem(forns.find((x) => x.id === b.dataset.ai));
      if (b.dataset.ef) return formForn(forns.find((x) => x.id === b.dataset.ef));
      if (b.dataset.df) { const f = forns.find((x) => x.id === b.dataset.df); if (confirm(`Apagar o fornecedor “${f.nome}” e todos os valores dele?`)) { await deleteDoc(doc(db, "fornLista", f.id)); render(); } return; }
      if (b.dataset.ei) { const [fid, iid] = b.dataset.ei.split("|"), f = forns.find((x) => x.id === fid); return formItem(f, (f.itens || []).find((y) => y.id === iid)); }
      if (b.dataset.di) { const [fid, iid] = b.dataset.di.split("|"), f = forns.find((x) => x.id === fid); if (confirm("Apagar este item?")) { await updateDoc(doc(db, "fornLista", fid), { itens: (f.itens || []).filter((y) => y.id !== iid) }); render(); } } };
  }

  // ===== Lembretes a fornecedores (Agenda): cobrar certificado de serviço, nota, orçamento… todo dia ou a cada X dias até resolver =====
  // Coleção `lembretesForn`: fornId, fornNome, telefone, assunto, obs, freq (dias), inicio, fim, status (Ativo|Resolvido), ultimoEnvio, envios.
  const FREQS = [[1, "Todos os dias"], [2, "A cada 48 horas"], [3, "A cada 3 dias"], [7, "Toda semana"], [15, "A cada 15 dias"], [30, "Todo mês"]];
  const somaD = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const difD = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
  const waTxt = (tel, txt) => { const d = String(tel || "").replace(/\D/g, ""); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? "55" : ""}${d}?text=${encodeURIComponent(txt)}` : ""; };
  const msgLemb = (l) => `Olá${l.contato ? ", " + l.contato : ""}! Aqui é da ${clinica}. Passando para lembrar: ${l.assunto}.${l.obs ? " " + l.obs : ""} Pode nos retornar, por favor? Obrigado(a)!`;
  async function telaLemb(v) {
    const [ls, forns] = await Promise.all([lista("lembretesForn"), lista("fornLista")]), h = hoje(), edit = true;
    const proximo = (l) => (l.ultimoEnvio ? somaD(l.ultimoEnvio, Number(l.freq) || 1) : (l.inicio || h));
    const ativos = ls.filter((l) => l.status !== "Resolvido"), devido = (l) => proximo(l) <= h && (l.inicio || h) <= h && (!l.fim || l.fim >= h);
    const hoje_ = ativos.filter(devido).sort((a, b) => (a.fornNome || "").localeCompare(b.fornNome || "", "pt")), aguarda = ativos.filter((l) => !devido(l)), feitos = ls.filter((l) => l.status === "Resolvido");
    const texto = (l) => l.mensagem || msgLemb(l);
    const linha = (l, quando) => `<tr><td><b>${esc(l.fornNome)}</b><div class="small muted">${esc(l.telefone || "sem WhatsApp")}</div></td><td><b>${esc(l.assunto)}</b>${l.obs ? `<div class="small muted">${esc(l.obs)}</div>` : ""}</td><td class="small">${esc((FREQS.find((f) => f[0] === Number(l.freq)) || [0, "A cada " + l.freq + " dias"])[1])}${l.fim ? `<div class="muted">até ${esc(br(l.fim))}</div>` : ""}</td>
      <td class="small">${l.ultimoEnvio ? "Último: " + esc(br(l.ultimoEnvio)) + (l.envios ? ` (${l.envios}×)` : "") : "Ainda não enviado"}${quando ? `<div>${quando}</div>` : ""}</td>
      <td class="acoes-linha">${l.status === "Resolvido" ? `<button class="btn small" data-reab="${l.id}">Reabrir</button>` : `${waTxt(l.telefone, texto(l)) ? `<a class="btn small primary" target="_blank" data-env="${l.id}" href="${waTxt(l.telefone, texto(l))}">WhatsApp</a>` : `<span class="tag critico">sem número</span>`}<button class="btn small" data-ok="${l.id}">✔ Resolvido</button>`}<button class="btn small" data-ed="${l.id}">✏️</button><button class="btn small danger" data-del="${l.id}">🗑</button></td></tr>`;
    const tab = (L, q) => `<div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Fornecedor</th><th>Lembrete</th><th>Frequência</th><th>Envios</th><th></th></tr></thead><tbody>${L.map((l) => linha(l, q && q(l))).join("")}</tbody></table></div>`;
    v.innerHTML = `<div class="barra"><h2>Lembretes a fornecedores</h2><button class="btn primary" id="lfNovo">+ Novo lembrete</button><button class="btn" id="lfCopia">📋 Copiar os de hoje</button><button class="btn" id="lfCsv">⬇ Planilha dos de hoje (CSV)</button></div>
      <p class="muted small">Cadastre o que precisa cobrar do fornecedor (ex.: <i>certificado do serviço de dedetização</i>) e de quanto em quanto tempo lembrar. Todo dia aparece aqui a lista de quem deve receber a mensagem <b>hoje</b>; um clique em <b>WhatsApp</b> abre a conversa com o texto pronto e marca o envio. Quando o fornecedor entregar, clique em <b>✔ Resolvido</b> e os avisos param.</p>
      <h3>📨 Para enviar hoje (${hoje_.length})</h3>${hoje_.length ? tab(hoje_) : `<p class="muted">Nenhum lembrete para hoje.</p>`}
      ${aguarda.length ? `<h3>⏳ Aguardando o próximo dia (${aguarda.length})</h3>${tab(aguarda, (l) => `Próximo aviso: <b>${esc(br(proximo(l) > h ? proximo(l) : (l.inicio || h)))}</b>`)}` : ""}
      ${feitos.length ? `<details><summary><b>✔ Resolvidos (${feitos.length})</b></summary>${tab(feitos)}</details>` : ""}`;
    const form = (l = {}) => abrirModal(l.id ? "Editar lembrete" : "Novo lembrete a fornecedor", `
      <label>Fornecedor<select name="fornId" id="lfF"><option value="">— escolher —</option>${forns.map((f) => `<option value="${f.id}" ${l.fornId === f.id ? "selected" : ""}>${esc(f.nome)}</option>`).join("")}<option value="_outro" ${l.fornId === "_outro" ? "selected" : ""}>Outro (digitar o nome)</option></select></label>
      <div class="duas"><label>Nome (se for outro)<input name="fornNome" value="${esc(l.fornId === "_outro" ? l.fornNome : "")}"></label><label>WhatsApp<input name="telefone" id="lfT" value="${esc(l.telefone || "")}"></label></div>
      <label>O que lembrar (ex.: enviar o certificado do serviço de dedetização)<input name="assunto" required value="${esc(l.assunto || "")}"></label>
      <label>Detalhe (opcional, vai junto na mensagem)<input name="obs" value="${esc(l.obs || "")}" placeholder="ex.: serviço feito em 10/12"></label>
      <div class="duas"><label>Repetir<select name="freq">${FREQS.map(([n, t]) => `<option value="${n}" ${Number(l.freq || 2) === n ? "selected" : ""}>${t}</option>`).join("")}</select></label><label>Começa em<input type="date" name="inicio" value="${l.inicio || h}"></label></div>
      <label>Parar de lembrar em (opcional)<input type="date" name="fim" value="${l.fim || ""}"></label>`,
      async (d) => { const f = forns.find((x) => x.id === d.fornId); if (!f && d.fornId !== "_outro") throw new Error("Escolha o fornecedor (ou “Outro”)."); if (d.fornId === "_outro" && !d.fornNome.trim()) throw new Error("Digite o nome do fornecedor.");
        const dados = { fornId: d.fornId, fornNome: f ? f.nome : d.fornNome.trim(), contato: f?.contato || l.contato || "", telefone: d.telefone.trim() || f?.telefone || "", assunto: d.assunto.trim(), obs: d.obs.trim(), freq: Number(d.freq), inicio: d.inicio || h, fim: d.fim || "" };
        l.id ? await updateDoc(doc(db, "lembretesForn", l.id), dados) : await addDoc(collection(db, "lembretesForn"), { ...dados, status: "Ativo", ultimoEnvio: "", envios: 0, criadoEm: serverTimestamp(), criadoPor: eu().nome });
        toast("Lembrete salvo."); render(); });
    setTimeout(() => { const s = $("#lfF"); if (s) s.onchange = () => { const f = forns.find((x) => x.id === s.value); if (f && !$("#lfT").value) $("#lfT").value = f.telefone || ""; }; }, 0);
    $("#lfNovo").onclick = () => form();
    $("#lfCopia").onclick = async () => { const t = hoje_.map((l) => `${l.fornNome} — ${l.telefone || "sem número"}\n${texto(l)}`).join("\n\n----------\n\n"); try { await navigator.clipboard.writeText(t || "Nada para hoje."); toast("Copiado."); } catch { prompt("Copie:", t); } };
    $("#lfCsv").onclick = () => { const q = (t) => `"${String(t ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`, linhas = [["data_envio", "fornecedor", "telefone", "assunto", "mensagem"], ...hoje_.map((l) => [h, l.fornNome, l.telefone || "", l.assunto, texto(l)])];
      const blob = new Blob(["\ufeff" + linhas.map((r) => r.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `lembretes_fornecedores_${h}.csv`; a.click(); };
    v.onclick = async (e) => { const b = e.target.closest("[data-env],[data-ok],[data-reab],[data-ed],[data-del]"); if (!b) return; const id = b.dataset.env || b.dataset.ok || b.dataset.reab || b.dataset.ed || b.dataset.del, l = ls.find((x) => x.id === id); if (!l) return;
      if (b.dataset.env) { await updateDoc(doc(db, "lembretesForn", id), { ultimoEnvio: h, envios: (l.envios || 0) + 1 }); setTimeout(render, 600); return; }
      if (b.dataset.ok) { await updateDoc(doc(db, "lembretesForn", id), { status: "Resolvido", resolvidoEm: h }); toast("Resolvido: os avisos pararam."); return render(); }
      if (b.dataset.reab) { await updateDoc(doc(db, "lembretesForn", id), { status: "Ativo", resolvidoEm: "" }); return render(); }
      if (b.dataset.ed) return form(l);
      if (b.dataset.del && confirm("Apagar este lembrete?")) { await deleteDoc(doc(db, "lembretesForn", id)); render(); } };
  }
  return { "forn-cat": tela, "lembretes-forn": telaLemb };
}
