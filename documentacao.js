// Documentação — 4 submódulos (tela inicial só com os quadrados):
//  1 Banco de modelos (empresa · prestadores · colaboradores)  2 Documentos dos colaboradores  3 Prestadores de serviço  4 Documentações da empresa
// Acesso: CEO/Master, Gerente e Auxiliar administrativo. Reaproveita `timeDocModelos` (modelos), `timeDocAssin` (assinaturas, id pessoa_modelo),
// `clinicaDocs` (empresa) e cria `docPessoas` (colaborador/prestador sem login) e `docEntregas` (prazos por pessoa).
export function iniciarDocs(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, podeAcessar, docImpressao, hoje, CLINICA_NOME, cltDe, CARGOS, profissionais, telaEmpresa } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, serverTimestamp } = fb;
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (n) => (await getDocs(collection(db, n))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const addM = (s, n) => { const [y, m, d] = s.split("-").map(Number), x = new Date(y, m - 1 + n, 1), u = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, u)).padStart(2, "0")}`; };
  const dias = (p) => Math.round((new Date(p + "T12:00:00") - new Date(hoje() + "T12:00:00")) / 86400000);
  const tagPrazo = (p) => !p ? "" : dias(p) < 0 ? `<span class="tag critico">vencido ${esc(br(p))}</span>` : dias(p) <= 30 ? `<span class="tag alerta">vence ${esc(br(p))}</span>` : `<span class="tag ok">até ${esc(br(p))}</span>`;
  const CATS = [["colaborador", "Colaboradores"], ["prestador", "Prestadores de serviço"], ["empresa", "Empresa"]];
  const APLICA = { todos: "Todos", clt: "CLT", pj: "PJ" };
  const SUG_PREST = ["Médico(a) veterinário(a) volante", "Manutenção e serviços gerais", "Contabilidade", "Limpeza terceirizada", "Tecnologia / TI", "Laboratório / transporte", "Outros"];
  const SUG_MODELOS = [
    { nome: "Carta de solicitação de vacinação", categoria: "colaborador", aplica: "todos", renovaMeses: 12, emissivel: true, descricao: "Para o colaborador pedir a vacina no posto. Renovar todo ano. (Texto sugerido: troque pelo modelo da clínica.)", texto: "CARTA DE SOLICITAÇÃO DE VACINAÇÃO\n\nDeclaramos que {{nome}}, CPF {{cpf}}, exerce a função de {{cargo}} na {{clinica}}, em ambiente de clínica veterinária, com contato direto com animais, e por isso solicita a atualização das vacinas recomendadas para a atividade (conforme orientação do médico do trabalho).\n\nFortaleza, {{data}}.\n\n______________________________\nResponsável pela clínica" },
    { nome: "Contrato de prestação de serviços", categoria: "prestador", aplica: "todos", descricao: "Assinado antes de começar a prestar serviço." },
    { nome: "Cartão CNPJ / dados para pagamento", categoria: "prestador", aplica: "todos", descricao: "" },
    { nome: "Carteira do CRMV (regular)", categoria: "prestador", prestCat: "Médico(a) veterinário(a) volante", renovaMeses: 12, descricao: "Conferir anualmente." },
    { nome: "Termo de sigilo e proteção de dados (LGPD)", categoria: "prestador", aplica: "todos", descricao: "" }
  ];
  const ENTREGAS_SUG = [["Vacinação anual", 12], ["Exame médico / ASO", 12], ["Atestado médico", 0], ["Entrega de documentos", 0]];
  let aba = "colaborador", selPessoa = {}, filtro = "";

  const acesso = (v) => { if (podeAcessar()) return true; v.innerHTML = `<p>Documentação: somente CEO, Gerente e Auxiliar administrativo.</p>`; return false; };
  const voltar = `<p style="margin:0 0 8px"><a href="#docs">← Voltar à Documentação</a></p>`;

  /* ---------- tela inicial: só os 4 quadrados ---------- */
  async function hub(v) {
    if (!acesso(v)) return;
    const [mods, emp, ent] = await Promise.all([lista("timeDocModelos"), lista("clinicaDocs"), lista("docEntregas")]);
    const venc = emp.filter((d) => d.validade && dias(d.validade) <= 30).length, atras = ent.filter((e) => !e.feito && e.prazo && dias(e.prazo) < 0).length;
    const card = (h, ic, t, sub) => `<a href="#${h}" class="card" style="display:block;text-decoration:none;color:inherit;padding:18px;text-align:center"><div style="font-size:2.4em">${ic}</div><h3 style="margin:6px 0">${t}</h3><div class="muted small">${sub}</div></a>`;
    v.innerHTML = `<div class="barra"><h2>Documentação</h2></div><p class="muted small">🔒 Acesso: CEO, Gerente e Auxiliar administrativo. Escolha um dos quatro módulos.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px">
        ${card("docs-banco", "📚", "1 · Banco de modelos de documentos", `${mods.length} modelo(s) · empresa, prestadores e colaboradores`)}
        ${card("docs-colab", "👥", "2 · Documentos dos colaboradores", `assinaturas, vacinação, atestados e prazos por pessoa${atras ? ` · <b class="erro">${atras} atrasado(s)</b>` : ""}`)}
        ${card("docs-prest", "🤝", "3 · Prestadores de serviço", "médicos volantes, manutenção e outros: perfil e documentos")}
        ${card("docs-empresa", "🏢", "4 · Documentações da empresa", `alvará, CRMV e renovações${venc ? ` · <b class="erro">${venc} vencido(s)/a vencer</b>` : ""}`)}
      </div>`;
  }

  /* ---------- 1. banco de modelos ---------- */
  async function banco(v) {
    if (!acesso(v)) return;
    const mods = (await lista("timeDocModelos")).map((m) => ({ ...m, categoria: m.categoria || "colaborador" })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    const l = mods.filter((m) => m.categoria === aba);
    v.innerHTML = `${voltar}<div class="barra"><h2>Banco de modelos de documentos</h2><button class="btn primary" id="bmNovo">+ Novo modelo</button><button class="btn small" id="bmSug">Carregar sugestões</button></div>
      <div class="tabs">${CATS.map(([k, n]) => `<button class="btn ${aba === k ? "primary" : ""}" data-aba="${k}">${n} (${mods.filter((m) => m.categoria === k).length})</button>`).join("")}</div>
      <p class="muted small">Aqui ficam os modelos (nome, descrição, link do arquivo e, se quiser, o texto para <b>emitir</b> com os dados da pessoa, usando {{nome}} {{cpf}} {{cargo}} {{clinica}} {{data}}). As assinaturas são marcadas nos módulos de colaboradores e prestadores.</p>
      <div class="tabela-wrap"><table><thead><tr><th>Modelo</th><th>${aba === "prestador" ? "Categoria do prestador" : aba === "colaborador" ? "Aplica a" : ""}</th><th>Renova</th><th>Descrição</th><th></th></tr></thead><tbody>
      ${l.map((m) => `<tr><td><b>${esc(m.nome)}</b>${m.link ? ` <a href="${esc(m.link)}" target="_blank" rel="noopener">abrir</a>` : ""}${m.emissivel ? ` <span class="tag ok">emite</span>` : ""}</td><td>${aba === "prestador" ? esc(m.prestCat || "Todos") : aba === "colaborador" ? esc(APLICA[m.aplica] || "Todos") : ""}</td><td>${m.renovaMeses ? "a cada " + m.renovaMeses + " mês(es)" : "—"}</td><td class="small">${esc(m.descricao || "")}</td><td class="acoes-linha"><button class="btn small" data-e="${m.id}">Editar</button><button class="btn small danger" data-x="${m.id}">Excluir</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nenhum modelo nesta categoria.</td></tr>`}</tbody></table></div>`;
    const form = (m) => abrirModal(m ? "Editar modelo" : "Novo modelo", `
      <label>Nome do documento<input name="nome" required value="${esc(m?.nome || "")}"></label>
      <div class="duas"><label>Categoria<select name="categoria">${CATS.map(([k, n]) => `<option value="${k}" ${(m?.categoria || aba) === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Colaborador: aplica a<select name="aplica">${Object.entries(APLICA).map(([k, n]) => `<option value="${k}" ${(m?.aplica || "todos") === k ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>
      <label>Prestador: só para a categoria (vazio = todos)<input name="prestCat" list="bmPc" value="${esc(m?.prestCat || "")}"></label><datalist id="bmPc">${SUG_PREST.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
      <label>Renovar a cada (meses; 0 = não renova)<input type="number" name="renovaMeses" min="0" value="${esc(m?.renovaMeses || 0)}"></label>
      <label>Descrição / observações<textarea name="descricao" rows="2">${esc(m?.descricao || "")}</textarea></label>
      <label>Link do arquivo (Drive, opcional)<input name="link" value="${esc(m?.link || "")}"></label>
      <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="emissivel" ${m?.emissivel ? "checked" : ""}> Pode ser emitido pelo sistema (usa o texto abaixo)</label>
      <label>Texto do modelo (para emitir)<textarea name="texto" rows="6" placeholder="Use {{nome}} {{cpf}} {{cargo}} {{clinica}} {{data}}">${esc(m?.texto || "")}</textarea></label>`,
      async (f) => { const d = { nome: f.nome.trim(), categoria: f.categoria, aplica: f.aplica, prestCat: f.prestCat.trim(), renovaMeses: Number(f.renovaMeses) || 0, descricao: f.descricao.trim(), link: f.link.trim(), emissivel: !!f.emissivel, texto: f.texto, ativo: true };
        if (m) await updateDoc(doc(db, "timeDocModelos", m.id), d); else await addDoc(collection(db, "timeDocModelos"), { ...d, criadoEm: serverTimestamp() }); toast("Modelo salvo."); });
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.aba) { aba = b.dataset.aba; return banco(v); }
      if (b.id === "bmNovo") return form(null);
      if (b.id === "bmSug") { const tem = new Set(mods.map((m) => m.nome)), novos = SUG_MODELOS.filter((s) => !tem.has(s.nome)); if (!novos.length) return toast("As sugestões já estão carregadas."); for (const s of novos) await addDoc(collection(db, "timeDocModelos"), { ...s, ativo: true, criadoEm: serverTimestamp() }); toast(novos.length + " modelos adicionados."); return banco(v); }
      const m = mods.find((x) => x.id === (b.dataset.e || b.dataset.x)); if (!m) return;
      if (b.dataset.e) return form(m);
      if (confirm("Excluir este modelo?")) { await deleteDoc(doc(db, "timeDocModelos", m.id)); banco(v); } };
  }

  /* ---------- 2 e 3. perfis (colaborador / prestador) ---------- */
  async function perfis(v, tipo) {
    if (!acesso(v)) return;
    const col = tipo === "colaborador";
    const [users, dps, mods0, ass, ents, profs] = await Promise.all([lista("users"), lista("docPessoas"), lista("timeDocModelos"), lista("timeDocAssin"), lista("docEntregas"), col ? Promise.resolve([]) : (profissionais ? profissionais().catch(() => []) : [])]);
    const mods = mods0.map((m) => ({ ...m, categoria: m.categoria || "colaborador" })).filter((m) => m.categoria === tipo && m.ativo !== false);
    let pes = col
      ? [...users.filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome, cargo: u.cargo, vinc: cltDe(u) ? "clt" : "pj", origem: "login", cpf: u.cpf || "", email: u.email || "" })), ...dps.filter((p) => p.tipo === "colaborador" && p.ativo !== false).map((p) => ({ ...p, origem: "ficha" }))]
      : [...dps.filter((p) => p.tipo === "prestador" && p.ativo !== false).map((p) => ({ ...p, origem: "ficha" })), ...profs.filter((p) => /volante|prestador/i.test(p.tipo || "")).map((p) => ({ id: "prof_" + p.id, nome: p.nome, categoria: "Médico(a) veterinário(a) volante", origem: "profissional" }))];
    pes.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    const cats = [...new Set([...SUG_PREST, ...pes.map((p) => p.categoria).filter(Boolean)])];
    const doPessoa = (p) => mods.filter((m) => col ? (m.aplica === "todos" || !m.aplica || m.aplica === p.vinc) : (!m.prestCat || m.prestCat === p.categoria));
    const mapa = new Map(ass.map((a) => [a.pessoaId + "_" + a.modeloId, a]));
    const resumo = (p) => { const l = doPessoa(p); return { tot: l.length, ok: l.filter((m) => { const a = mapa.get(p.id + "_" + m.id); return a && !(a.prox && dias(a.prox) < 0); }).length }; };
    const sel = pes.find((p) => p.id === selPessoa[tipo]) || pes[0];
    v.innerHTML = `${voltar}<div class="barra"><h2>${col ? "Documentos dos colaboradores" : "Prestadores de serviço"}</h2><select id="pfP">${pes.map((p) => { const r = resumo(p); return `<option value="${p.id}" ${sel && p.id === sel.id ? "selected" : ""}>${esc(p.nome)}${!col && p.categoria ? " · " + esc(p.categoria) : ""} — ${r.ok}/${r.tot}</option>`; }).join("")}</select><button class="btn primary" id="pfNovo">+ ${col ? "Novo colaborador" : "Novo prestador"}</button></div>
      <p class="muted small">${col ? "Colaboradores com login (cadastrados em Usuários e acessos) aparecem sozinhos. Use “Novo colaborador” para quem ainda não tem login." : "Crie a ficha do prestador com a categoria dele; os documentos a assinar vêm do Banco de modelos."}</p><div id="pfCorpo"></div>`;
    const des = () => { const p = sel; if (!p) { $("#pfCorpo").innerHTML = `<p class="muted">Nenhum ${col ? "colaborador" : "prestador"} cadastrado ainda.</p>`; return; }
      const l = doPessoa(p), r = resumo(p), mine = ents.filter((e) => e.pessoaId === p.id).sort((a, b) => (a.feito ? 1 : 0) - (b.feito ? 1 : 0) || String(a.prazo || "9").localeCompare(String(b.prazo || "9")));
      const linhas = l.map((m) => { const a = mapa.get(p.id + "_" + m.id), venc = a?.prox && dias(a.prox) < 0; return `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #e3e9f3;flex-wrap:wrap"><input type="checkbox" data-m="${m.id}" ${a ? "checked" : ""}> <span style="flex:1"><b>${esc(m.nome)}</b>${m.link ? ` <a href="${esc(m.link)}" target="_blank" rel="noopener">abrir</a>` : ""}<br><span class="muted small">${esc(m.descricao || "")}</span></span>
          ${a ? `<span class="small">${col ? "✔ assinado" : "✔ assinatura presente"} ${esc(br(a.data))}</span>${a.prox ? tagPrazo(a.prox) : ""}` : `<span class="tag alerta">pendente</span>`}
          ${m.emissivel ? `<button class="btn small" data-em="${m.id}">🖨 Emitir</button>` : ""}${a && m.renovaMeses ? `<button class="btn small" data-rn="${m.id}">${venc ? "Renovar" : "Renovar agora"}</button>` : ""}</div>`; }).join("") || `<p class="muted small">Nenhum documento no banco para esta pessoa. Cadastre em “Banco de modelos”.</p>`;
      $("#pfCorpo").innerHTML = `<div class="card"><h3 style="margin-top:0">${esc(p.nome)} <span class="tag neutro">${col ? (APLICA[p.vinc] || "") + (p.cargo ? " · " + esc((CARGOS.find((x) => x.id === p.cargo) || {}).nome || p.cargo) : "") : esc(p.categoria || "Prestador")}</span> ${p.origem === "ficha" ? `<button class="btn small" id="pfEd">✏ Ficha</button><button class="btn small danger" id="pfRm">Inativar</button>` : p.origem === "login" ? `<span class="muted small">(tem login)</span>` : `<span class="muted small">(vem de Profissionais)</span>`}</h3>
        <div class="small muted">${[p.cpf && "CPF/CNPJ " + p.cpf, p.telefone, p.email, p.obs].filter(Boolean).map(esc).join(" · ")}</div></div>
        <div class="card"><h3 style="margin-top:0">📄 Documentos ${col ? "para assinar" : "do prestador"} — ${r.ok} de ${r.tot} em dia</h3>${linhas}</div>
        <div class="card"><h3 style="margin-top:0">⏰ ${col ? "Vacinação, atestados e entregas com prazo" : "Entregas e renovações com prazo"}</h3>
          <div class="barra">${ENTREGAS_SUG.map(([n, m]) => `<button class="btn small" data-sg="${esc(n)}|${m}">+ ${esc(n)}</button>`).join("")}<button class="btn small primary" id="enNova">+ Outro prazo</button>${col && p.origem === "login" ? `<a class="btn small" href="#time-check">Checklist completo (exames, radiação, EPI) →</a>` : ""}</div>
          ${mine.map((e) => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #e3e9f3"><span style="flex:1;${e.feito ? "text-decoration:line-through;color:#888" : ""}"><b>${esc(e.titulo)}</b>${e.repete ? ` <span class="tag neutro">🔁 ${e.repete} mês(es)</span>` : ""}${e.obs ? `<br><span class="muted small">${esc(e.obs)}</span>` : ""}</span>${e.feito ? `<span class="small">✔ ${esc(br(e.feitoEm))}</span>` : tagPrazo(e.prazo) || `<span class="tag neutro">sem prazo</span>`}${e.feito ? "" : `<button class="btn small primary" data-ok="${e.id}">✔ Feito</button>`}<button class="btn small" data-ee="${e.id}">Editar</button><button class="btn small danger" data-ex="${e.id}">✕</button></div>`).join("") || `<p class="muted small">Nenhum prazo cadastrado.</p>`}</div>`; };
    des();
    const emitir = (m, p) => { const txt = String(m.texto || "").replace(/{{nome}}/g, p.nome).replace(/{{cpf}}/g, p.cpf || "_______________").replace(/{{cargo}}/g, (CARGOS.find((x) => x.id === p.cargo) || {}).nome || p.categoria || "").replace(/{{clinica}}/g, CLINICA_NOME).replace(/{{data}}/g, br(hoje()));
      docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b></div><div style="white-space:pre-wrap;line-height:1.6;margin-top:20px">${esc(txt)}</div>`, "a4", m.nome + " — " + p.nome); };
    const formPessoa = (p) => abrirModal(p ? "Editar ficha" : col ? "Novo colaborador" : "Novo prestador de serviço", `
      <label>Nome<input name="nome" required value="${esc(p?.nome || "")}"></label>
      ${col ? `<div class="duas"><label>Cargo<select name="cargo"><option value="">—</option>${CARGOS.map((x) => `<option value="${x.id}" ${p?.cargo === x.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select></label><label>Vínculo<select name="vinc"><option value="clt" ${p?.vinc !== "pj" ? "selected" : ""}>CLT</option><option value="pj" ${p?.vinc === "pj" ? "selected" : ""}>PJ</option></select></label></div>`
        : `<label>Categoria do prestador<input name="categoria" list="pfCats" required value="${esc(p?.categoria || "")}"></label><datalist id="pfCats">${cats.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`}
      <div class="duas"><label>${col ? "CPF" : "CPF / CNPJ"}<input name="cpf" value="${esc(p?.cpf || "")}"></label><label>Telefone / WhatsApp<input name="telefone" value="${esc(p?.telefone || "")}"></label></div>
      <label>E-mail<input name="email" value="${esc(p?.email || "")}"></label><label>Observações<textarea name="obs" rows="2">${esc(p?.obs || "")}</textarea></label>${col && !p ? `<p class="small muted">Para dar acesso ao sistema (login), cadastre também em <b>Usuários e acessos</b>.</p>` : ""}`,
      async (f) => { const d = { tipo, nome: f.nome.trim(), cpf: f.cpf.trim(), telefone: f.telefone.trim(), email: f.email.trim(), obs: f.obs.trim(), ativo: true, ...(col ? { cargo: f.cargo, vinc: f.vinc } : { categoria: f.categoria.trim() }) };
        if (p) await updateDoc(doc(db, "docPessoas", p.id), d); else { const x = await addDoc(collection(db, "docPessoas"), { ...d, criadoPor: eu().nome, criadoEm: serverTimestamp() }); selPessoa[tipo] = x.id; } toast("Ficha salva."); });
    const formEntrega = (e, base = {}) => abrirModal(e ? "Editar prazo" : "Novo prazo — " + sel.nome, `
      <label>O que precisa ser feito / entregue<input name="titulo" required value="${esc(e?.titulo ?? base.titulo ?? "")}"></label>
      <div class="duas"><label>Prazo<input type="date" name="prazo" value="${esc(e?.prazo || base.prazo || "")}"></label><label>Repete a cada (meses; 0 = não)<input type="number" name="repete" min="0" value="${esc(e?.repete ?? base.repete ?? 0)}"></label></div>
      <label>Observação<textarea name="obs" rows="2">${esc(e?.obs || "")}</textarea></label>`,
      async (f) => { const d = { pessoaId: sel.id, pessoaNome: sel.nome, tipo, titulo: f.titulo.trim(), prazo: f.prazo, repete: Number(f.repete) || 0, obs: f.obs.trim() };
        if (e) await updateDoc(doc(db, "docEntregas", e.id), d); else await addDoc(collection(db, "docEntregas"), { ...d, feito: false, criadoPor: eu().nome, criadoEm: serverTimestamp() }); toast("Prazo salvo."); });
    $("#pfP").onchange = (e) => { selPessoa[tipo] = e.target.value; perfis(v, tipo); };
    $("#pfNovo").onclick = () => formPessoa(null);
    v.onchange = async (e) => { const ck = e.target.closest("[data-m]"); if (!ck || !sel) return; const m = mods.find((x) => x.id === ck.dataset.m), id = sel.id + "_" + m.id;
      if (ck.checked) await setDoc(doc(db, "timeDocAssin", id), { pessoaId: sel.id, modeloId: m.id, data: hoje(), prox: m.renovaMeses ? addM(hoje(), m.renovaMeses) : "", marcadoPor: eu().nome, marcadoEm: serverTimestamp() });
      else { if (!confirm("Desmarcar? (a pessoa ainda não assinou)")) { ck.checked = true; return; } await deleteDoc(doc(db, "timeDocAssin", id)); } perfis(v, tipo); };
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b || !sel) return;
      if (b.id === "pfEd") return formPessoa(sel);
      if (b.id === "pfRm") { if (confirm("Inativar esta ficha? O histórico fica guardado.")) { await updateDoc(doc(db, "docPessoas", sel.id), { ativo: false }); perfis(v, tipo); } return; }
      if (b.dataset.em) return emitir(mods.find((x) => x.id === b.dataset.em), sel);
      if (b.dataset.rn) { const m = mods.find((x) => x.id === b.dataset.rn); await setDoc(doc(db, "timeDocAssin", sel.id + "_" + m.id), { pessoaId: sel.id, modeloId: m.id, data: hoje(), prox: addM(hoje(), m.renovaMeses), marcadoPor: eu().nome, marcadoEm: serverTimestamp() }); toast("Renovado."); return perfis(v, tipo); }
      if (b.id === "enNova") return formEntrega(null);
      if (b.dataset.sg) { const [n, m] = b.dataset.sg.split("|"); return formEntrega(null, { titulo: n, repete: Number(m), prazo: Number(m) ? addM(hoje(), Number(m)) : "" }); }
      const en = ents.find((x) => x.id === (b.dataset.ok || b.dataset.ee || b.dataset.ex)); if (!en) return;
      if (b.dataset.ee) return formEntrega(en);
      if (b.dataset.ex) { if (confirm("Excluir este prazo?")) { await deleteDoc(doc(db, "docEntregas", en.id)); perfis(v, tipo); } return; }
      if (b.dataset.ok) { await updateDoc(doc(db, "docEntregas", en.id), { feito: true, feitoEm: hoje(), feitoPor: eu().nome });
        if (en.repete) await addDoc(collection(db, "docEntregas"), { pessoaId: en.pessoaId, pessoaNome: en.pessoaNome, tipo: en.tipo, titulo: en.titulo, prazo: addM(en.prazo || hoje(), en.repete), repete: en.repete, obs: en.obs || "", feito: false, criadoPor: eu().nome, criadoEm: serverTimestamp() });
        toast(en.repete ? "Feito. Próximo prazo criado." : "Feito."); perfis(v, tipo); } };
  }

  /* ---------- 4. empresa ---------- */
  async function empresa(v) { if (!acesso(v)) return; await telaEmpresa(v); v.insertAdjacentHTML("afterbegin", voltar); }

  return { docs: hub, "docs-banco": banco, "docs-colab": (v) => perfis(v, "colaborador"), "docs-prest": (v) => perfis(v, "prestador"), "docs-empresa": empresa };
}
