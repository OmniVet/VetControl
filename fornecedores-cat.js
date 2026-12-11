// Fornecedores por categoria: onde compramos / contratamos cada coisa, com valores por produto ou serviço e comparação entre fornecedores.
// Coleções: `fornCat` (categorias) e `fornLista` (fornecedores, cada um com `itens[]`: {id, item, valor, unid, data, obs}). Leitura: usuário ativo; escrita: master/estoquista.
export function iniciarFornCat(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, hoje, render, norm } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } = fb;
  const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (n) => (await getDocs(collection(db, n))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const novoId = () => Math.random().toString(36).slice(2, 10);
  const podeEditar = () => ["master", "estoquista"].includes(eu()?.role);
  const num = (t) => { const s = String(t ?? "").trim().replace(/[^\d,.-]/g, ""); if (!s) return 0; return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) || 0; };
  const SUGESTOES = ["Dedetizadoras", "Medicamentos", "Material hospitalar", "Descartáveis", "Material de limpeza", "Manutenção de equipamentos", "Rações e alimentos", "Gráfica e impressos", "Internet e TI"];
  let sel = "todas", busca = "", vista = "lista";
  const estrelas = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
  const zap = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? "55" : ""}${d}` : ""; };

  let cache = null;
  async function tela(v, recarregar = true) {
    const [cats, forns] = recarregar || !cache ? await Promise.all([lista("fornCat"), lista("fornLista")]) : cache; cache = [cats, forns];
    cats.sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
    if (sel !== "todas" && !cats.some((x) => x.id === sel)) sel = "todas";
    const edit = podeEditar(), nomeCat = (id) => cats.find((x) => x.id === id)?.nome || "Sem categoria";
    const q = norm(busca);
    const casa = (f) => !q || norm(`${f.nome} ${f.contato || ""} ${f.telefone || ""} ${f.obs || ""} ${nomeCat(f.catId)}`).includes(q) || (f.itens || []).some((i) => norm(`${i.item} ${i.obs || ""}`).includes(q));
    const doCat = forns.filter((f) => sel === "todas" || f.catId === sel);
    // menor valor de cada item (mesmo nome) entre os fornecedores da mesma categoria
    const menores = {}; forns.forEach((f) => (f.itens || []).forEach((i) => { if (!(i.valor > 0)) return; const k = f.catId + "|" + norm(i.item); if (menores[k] == null || i.valor < menores[k]) menores[k] = i.valor; }));
    const nForn = (id) => forns.filter((f) => f.catId === id).length;

    v.innerHTML = `<div class="barra"><h2>Fornecedores</h2><input id="fcB" placeholder="🔎 Procurar fornecedor, produto ou serviço…" value="${esc(busca)}">${edit ? `<button class="btn" id="fcNC">+ Nova categoria</button><button class="btn primary" id="fcNF">+ Novo fornecedor</button>` : ""}</div>
      <div class="fc-chips"><button class="btn ${sel === "todas" ? "primary" : ""}" data-c="todas">Todas (${forns.length})</button>${cats.map((x) => `<button class="btn ${sel === x.id ? "primary" : ""}" data-c="${x.id}">${esc(x.nome)} (${nForn(x.id)})</button>`).join("")}
        ${edit && !cats.length ? `<button class="btn" id="fcSug">✨ Criar categorias sugeridas</button>` : ""}</div>
      ${edit && sel !== "todas" ? `<p class="small"><button class="btn small" id="fcRen">✏️ Renomear categoria</button> <button class="btn small danger" id="fcDelC">🗑 Apagar categoria</button></p>` : ""}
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
    $("#fcNC") && ($("#fcNC").onclick = () => abrirModal("Nova categoria", `<label>Nome da categoria<input name="nome" required placeholder="ex.: Dedetizadoras"></label>`, async (f) => { const r = await addDoc(collection(db, "fornCat"), { nome: f.nome.trim(), criadoEm: serverTimestamp() }); sel = r.id; toast("Categoria criada."); render(); }));
    $("#fcSug") && ($("#fcSug").onclick = () => sal(async () => { for (const n of SUGESTOES) await addDoc(collection(db, "fornCat"), { nome: n, criadoEm: serverTimestamp() }); }, "Categorias criadas. Pode renomear ou apagar."));
    $("#fcRen") && ($("#fcRen").onclick = () => { const cat = cats.find((x) => x.id === sel); abrirModal("Renomear categoria", `<label>Nome<input name="nome" required value="${esc(cat.nome)}"></label>`, async (f) => { await updateDoc(doc(db, "fornCat", cat.id), { nome: f.nome.trim() }); toast("Renomeada."); render(); }); });
    $("#fcDelC") && ($("#fcDelC").onclick = async () => { if (nForn(sel)) return toast("Esta categoria ainda tem fornecedores. Apague ou mude eles de categoria primeiro."); if (!confirm("Apagar esta categoria?")) return; await deleteDoc(doc(db, "fornCat", sel)); sel = "todas"; render(); });

    const formForn = (f = {}) => abrirModal(f.id ? "Editar fornecedor" : "Novo fornecedor", `
      <label>Categoria<select name="catId" required>${cats.map((x) => `<option value="${x.id}" ${(f.catId || (sel !== "todas" ? sel : "")) === x.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select></label>
      <label>Nome do fornecedor<input name="nome" required value="${esc(f.nome || "")}"></label>
      <div class="duas"><label>Contato (pessoa)<input name="contato" value="${esc(f.contato || "")}"></label><label>Telefone / WhatsApp<input name="telefone" value="${esc(f.telefone || "")}"></label></div>
      <div class="duas"><label>Nota de confiança / atendimento<select name="nota"><option value="0">Sem nota</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${f.nota === n ? "selected" : ""}>${"★".repeat(n)} (${n})</option>`).join("")}</select></label>
      <label style="flex-direction:row;gap:8px;align-items:center;align-self:end"><input type="checkbox" name="importante" ${f.importante ? "checked" : ""}> ⭐ Fornecedor importante na rotina</label></div>
      <label>Recebe cobrança de laudo de (laboratório ou médico, como aparece na requisição; vários separados por vírgula)<input name="vinculo" value="${esc(f.vinculo || "")}" placeholder="Ex.: LIAN, TECSA  ou  Dr. Dheygo"></label>
      <label>Observações<textarea name="obs" rows="2">${esc(f.obs || "")}</textarea></label>`,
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
  return { "forn-cat": tela };
}
