// Perfil do colaborador (RH): tudo de uma pessoa numa tela só.
//  - Gestão (Chefe/CEO, Gerente, Auxiliar administrativo): lista de colaboradores (`docs-colab`) e perfil completo (`docs-perfil?id=`).
//  - O próprio colaborador com login: "Meu perfil" (`meu-perfil`), SÓ LEITURA e SEM avaliações.
// Coleções: `docPessoas` (colaborador sem login), `timeDocAssin`, `docEntregas`, `timePonto`, `timeAvaliacoes` (já existiam)
// e novas `rhFicha/{pessoaId}` (admissão, contrato) e `rhRegistros` (tipo aso | atestado | ferias | banco | epi).
export function iniciarPerfil(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, hoje, podeAcessar, podeRH, docImpressao, CLINICA_NOME, cltDe, CARGOS } = c;
  const { collection, doc, getDoc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, query, where, serverTimestamp } = fb;
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (n, ...q) => { try { return (await getDocs(q.length ? query(collection(db, n), ...q) : collection(db, n))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { console.warn(n, e.message); return []; } };
  const dias = (p) => Math.round((new Date(p + "T12:00:00") - new Date(hoje() + "T12:00:00")) / 86400000);
  const addM = (s, n) => { const [y, m, d] = s.split("-").map(Number), x = new Date(y, m - 1 + n, 1), u = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, u)).padStart(2, "0")}`; };
  const tagPrazo = (p) => !p ? "" : dias(p) < 0 ? `<span class="tag critico">vencido ${esc(br(p))}</span>` : dias(p) <= 30 ? `<span class="tag alerta">vence ${esc(br(p))}</span>` : `<span class="tag ok">até ${esc(br(p))}</span>`;
  const nomeCargo = (id) => (CARGOS.find((x) => x.id === id) || {}).nome || id || "";
  const APLICA = { clt: "CLT", pj: "PJ" };
  const TIPOS_MED = ["Admissional", "Periódico", "Retorno ao trabalho", "Mudança de função", "Demissional"];
  const ENTREGAS_SUG = [["Vacinação anual", 12], ["Entrega de documentos", 0], ["Exame de radiação (dosimetria)", 12]];

  // ---- tipos de registro do perfil ----
  const R = {
    aso: { tit: "Exame médico (ASO)", ic: "🩺", campos: [["data", "Data do exame", "date", 1], ["tipoAso", "Tipo", ["Admissional", "Periódico", "Retorno ao trabalho", "Mudança de função", "Demissional"]], ["resultado", "Resultado", ["Apto", "Apto com restrições", "Inapto"]], ["prox", "Próximo exame (prazo)", "date"], ["obs", "Observação", "text"]],
      linha: (r) => `<b>${esc(r.tipoAso || "")}</b> em ${esc(br(r.data))} · ${esc(r.resultado || "")} ${r.prox ? "· próximo: " + tagPrazo(r.prox) : ""}${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ""}` },
    atestado: { tit: "Atestados (ausências)", ic: "🏥", campos: [["data", "Primeiro dia de afastamento", "date", 1], ["dias", "Quantos dias", "number", 1], ["motivo", "Motivo (sem diagnóstico/CID)", "text"], ["obs", "Observação", "text"]],
      linha: (r) => `<b>${esc(br(r.data))}</b> · ${esc(r.dias)} dia(s)${r.motivo ? " · " + esc(r.motivo) : ""}${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ""}` },
    ferias: { tit: "Férias", ic: "🏖️", campos: [["data", "Primeiro dia", "date", 1], ["fim", "Último dia", "date", 1], ["dias", "Dias de férias", "number", 1], ["obs", "Observação", "text"]],
      linha: (r) => `<b>${esc(br(r.data))}</b> a ${esc(br(r.fim))} · ${esc(r.dias)} dia(s)${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ""}` },
    banco: { tit: "Banco de horas", ic: "⏱️", campos: [["data", "Data", "date", 1], ["horas", "Horas (use − para desconto: ex. -2 ou 1,5)", "text", 1], ["obs", "Motivo", "text"]],
      linha: (r) => `<b>${esc(br(r.data))}</b> · <b style="color:${Number(r.horasN) < 0 ? "#b42318" : "#1b7a43"}">${Number(r.horasN) > 0 ? "+" : ""}${esc(String(r.horasN).replace(".", ","))} h</b>${r.obs ? " · " + esc(r.obs) : ""}` },
    epi: { tit: "EPI entregue", ic: "🥽", campos: [["data", "Data da entrega", "date", 1], ["item", "Item", "text", 1], ["qtd", "Quantidade", "number"], ["obs", "Observação", "text"]],
      linha: (r) => `<b>${esc(br(r.data))}</b> · ${esc(r.item)}${r.qtd ? " × " + esc(r.qtd) : ""}${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ""}` }
  };

  // ---- dados de uma pessoa ----
  async function pessoaPorId(id) {
    const u = await getDoc(doc(db, "users", id)).catch(() => null);
    if (u?.exists()) { const x = u.data(); return { id, nome: x.nome, cargo: x.cargo, vinc: cltDe(x) ? "clt" : "pj", origem: "login", cpf: x.cpf || "", email: x.email || "", telefone: x.whatsapp || "" }; }
    const d = await getDoc(doc(db, "docPessoas", id)).catch(() => null);
    return d?.exists() ? { id, ...d.data(), origem: "ficha" } : null;
  }
  const modelosDe = (mods, p) => mods.filter((m) => (m.categoria || "colaborador") === "colaborador" && m.ativo !== false && (m.aplica === "todos" || !m.aplica || m.aplica === p.vinc));
  function pendencias(p, d) {
    const out = [], clt = p.vinc === "clt";
    modelosDe(d.mods, p).forEach((m) => { const a = d.ass.find((x) => x.modeloId === m.id); if (!a) out.push({ n: 2, t: `Falta assinar: ${m.nome}` }); else if (a.prox && dias(a.prox) < 0) out.push({ n: 2, t: `Renovar: ${m.nome} (venceu ${br(a.prox)})` }); else if (a.prox && dias(a.prox) <= 30) out.push({ n: 1, t: `Renovar em breve: ${m.nome} (${br(a.prox)})` }); });
    d.ents.filter((e) => !e.feito && e.prazo).forEach((e) => { if (dias(e.prazo) < 0) out.push({ n: 2, t: `Prazo vencido: ${e.titulo} (${br(e.prazo)})` }); else if (dias(e.prazo) <= 30) out.push({ n: 1, t: `Prazo perto: ${e.titulo} (${br(e.prazo)})` }); });
    const asos = d.regs.filter((r) => r.tipo === "aso").sort((a, b) => String(b.data).localeCompare(String(a.data)));
    if (clt && !asos.length) out.push({ n: 1, t: "Nenhum exame médico (ASO) registrado" });
    else if (asos[0]?.prox) { if (dias(asos[0].prox) < 0) out.push({ n: 2, t: `ASO vencido (${br(asos[0].prox)})` }); else if (dias(asos[0].prox) <= 45) out.push({ n: 1, t: `ASO perto de vencer (${br(asos[0].prox)})` }); }
    if (d.ficha?.fimContrato) { if (dias(d.ficha.fimContrato) < 0) out.push({ n: 2, t: `Contrato terminou em ${br(d.ficha.fimContrato)}` }); else if (dias(d.ficha.fimContrato) <= 45) out.push({ n: 1, t: `Contrato termina em ${br(d.ficha.fimContrato)} (${dias(d.ficha.fimContrato)} dias)` }); }
    return out.sort((a, b) => b.n - a.n);
  }

  /* ---------------- lista de colaboradores (gestão) ---------------- */
  async function listaColab(v) {
    if (!podeAcessar()) { v.innerHTML = `<p>Documentação: somente Chefe/CEO e Gerente.</p>`; return; }
    const [users, dps, mods, ass, ents, regs, fichas] = await Promise.all([lista("users"), lista("docPessoas"), lista("timeDocModelos"), lista("timeDocAssin"), lista("docEntregas"), lista("rhRegistros"), lista("rhFicha")]);
    const pes = [...users.filter((u) => u.ativo).map((u) => ({ id: u.id, nome: u.nome, cargo: u.cargo, vinc: cltDe(u) ? "clt" : "pj", origem: "login" })), ...dps.filter((p) => p.tipo === "colaborador" && p.ativo !== false).map((p) => ({ ...p, origem: "ficha" }))].sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    const q = (v._q || "").toLowerCase();
    v.innerHTML = `<div class="barra"><h2>Time VetPlus — pessoas</h2><input id="cbBusca" placeholder="Buscar pelo nome…" value="${esc(v._q || "")}"><button class="btn primary" id="cbNovo">+ Novo colaborador</button></div>
      <p class="muted small">🔒 Só Chefe/CEO e Gerente. Clique em uma pessoa (colaborador ou estagiário) para abrir o perfil completo: documentos, saúde, presença, férias, combinados, atividades e histórico de relatórios. Quem tem login em “Usuários e acessos” aparece sozinho.</p>
      <div class="cb-grade">${pes.filter((p) => !q || String(p.nome).toLowerCase().includes(q)).map((p) => {
        const pend = pendencias(p, { mods, ass: ass.filter((a) => a.pessoaId === p.id), ents: ents.filter((e) => e.pessoaId === p.id), regs: regs.filter((r) => r.pessoaId === p.id), ficha: fichas.find((f) => f.id === p.id) }), graves = pend.filter((x) => x.n === 2).length;
        return `<a class="cb-card" href="#docs-perfil?id=${esc(p.id)}"><b>${esc(p.nome)}</b><span class="muted small">${esc(nomeCargo(p.cargo) || "Sem cargo")} · ${APLICA[p.vinc] || ""}${p.origem === "login" ? " · com login" : ""}</span>
          ${pend.length ? `<span class="tag ${graves ? "critico" : "alerta"}">${pend.length} pendência(s)</span>` : `<span class="tag ok">Tudo em dia</span>`}</a>`; }).join("") || `<p class="muted">Nenhum colaborador ainda. Clique em “+ Novo colaborador”.</p>`}</div>`;
    $("#cbBusca").oninput = (e) => { v._q = e.target.value; listaColab(v).then(() => { const i = $("#cbBusca"); i.focus(); i.setSelectionRange(99, 99); }); };
    $("#cbNovo").onclick = () => abrirModal("Novo colaborador", `<label>Nome completo<input name="nome" required></label>
      <div class="duas"><label>Cargo<select name="cargo"><option value="">—</option>${CARGOS.map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join("")}</select></label><label>Vínculo<select name="vinc"><option value="clt">CLT</option><option value="pj">PJ</option></select></label></div>
      <div class="duas"><label>CPF<input name="cpf"></label><label>Telefone / WhatsApp<input name="telefone"></label></div><label>E-mail<input name="email"></label>
      <p class="small muted">Ao salvar, o perfil abre. Para dar acesso ao sistema (e ele ver o próprio perfil), cadastre também em <b>Usuários e acessos</b>.</p>`,
      async (f) => { const x = await addDoc(collection(db, "docPessoas"), { tipo: "colaborador", nome: f.nome.trim(), cargo: f.cargo, vinc: f.vinc, cpf: f.cpf.trim(), telefone: f.telefone.trim(), email: f.email.trim(), ativo: true, criadoPor: eu().nome, criadoEm: serverTimestamp() }); toast("Colaborador criado."); setTimeout(() => (location.hash = "#docs-perfil?id=" + x.id), 50); });
  }

  /* ---------------- perfil ---------------- */
  let aba = "resumo";
  async function perfil(v, id, ro) {
    const p = await pessoaPorId(id);
    if (!p) { v.innerHTML = `<p class="erro">Perfil não encontrado.</p>`; return; }
    const rh = podeRH(); // só Chefe/CEO e Gerente veem avaliações
    const [ficha, regs, ass, ents, mods, ponto, avs, reusTodas, ativs, concl, notas, est] = await Promise.all([getDoc(doc(db, "rhFicha", id)).then((s) => (s.exists() ? { id, ...s.data() } : { id })).catch(() => ({ id })), lista("rhRegistros", where("pessoaId", "==", id)), lista("timeDocAssin", where("pessoaId", "==", id)), lista("docEntregas", where("pessoaId", "==", id)), lista("timeDocModelos"), p.origem === "login" ? lista("timePonto", where("uid", "==", id)) : Promise.resolve([]), !ro && rh ? lista("timeAvaliacoes", where("pessoaId", "==", id)) : Promise.resolve([]), rh ? lista("reunioes") : lista("reunioes", where("pessoasIds", "array-contains", id)), lista("timeAtividades", where("pessoaId", "==", id)), lista("timeConclusoes", where("pessoaId", "==", id)), !ro && rh ? lista("timeApontamentos", where("pessoaId", "==", id)) : Promise.resolve([]), !ro && rh ? lista("timeEstagio", where("pessoaId", "==", id)) : Promise.resolve([])]);
    const reus = reusTodas.filter((r) => (r.participantes || []).some((x) => x.id === id) || (r.pessoasIds || []).includes(id));
    const pend = pendencias(p, { mods, ass, ents, regs, ficha });
    const ABAS = ro ? [["docs", "📄 Documentos assinados"], ["saude", "🩺 Saúde e prazos"], ["presenca", "🕗 Presença"], ["ferias", "🏖️ Férias e banco de horas"], ["comb", "🤝 Combinados das reuniões"], ["ativ", "📋 Atividades da semana"]]
      : [["resumo", "📌 Resumo"], ["docs", "📄 Documentos assinados"], ["saude", "🩺 Saúde e prazos"], ["presenca", "🕗 Presença"], ["ferias", "🏖️ Férias e banco de horas"], ["comb", "🤝 Combinados das reuniões"], ["ativ", "📋 Atividades da semana"], ["epi", "🥽 EPI"], ["contrato", "📑 Contrato"], ...(rh ? [["aval", "📑 Relatórios do time"]] : [])];
    if (!ABAS.some(([k]) => k === aba)) aba = ro ? "docs" : "resumo";
    const mine = (t) => regs.filter((r) => r.tipo === t).sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const secRegistro = (t, extra = "") => `<div class="card"><div class="barra"><h3 style="margin:0;flex:1">${R[t].ic} ${R[t].tit}</h3>${ro ? "" : `<button class="btn small primary" data-novo="${t}">+ Registrar</button>`}</div>${extra}
      ${mine(t).map((r) => `<div class="cb-linha"><span style="flex:1">${R[t].linha(r)}</span>${ro ? "" : `<button class="btn small" data-delr="${r.id}" title="Apagar">🗑</button>`}</div>`).join("") || `<p class="muted small">Nada registrado.</p>`}</div>`;

    const corpo = () => {
      if (aba === "resumo") return `<div class="card"><h3 style="margin-top:0">O que precisa de atenção</h3>${pend.length ? pend.map((x) => `<div class="cb-linha"><span class="tag ${x.n === 2 ? "critico" : "alerta"}">${x.n === 2 ? "urgente" : "atenção"}</span><span>${esc(x.t)}</span></div>`).join("") : `<p>✅ Tudo em dia.</p>`}</div>
        <div class="card"><h3 style="margin-top:0">Dados</h3><div class="small">${[p.cpf && "CPF " + p.cpf, p.telefone, p.email].filter(Boolean).map(esc).join(" · ") || "<span class='muted'>Sem dados de contato.</span>"}</div>
        <div class="small" style="margin-top:6px">Admissão: <b>${ficha.admissao ? esc(br(ficha.admissao)) : "—"}</b> · Contrato: <b>${esc(ficha.tipoContrato || "—")}</b>${ficha.fimContrato ? " · termina " + esc(br(ficha.fimContrato)) : ""}</div></div>`;
      if (aba === "docs") { const l = modelosDe(mods, p);
        return `<div class="card"><h3 style="margin-top:0">Contratos, TCLEs e termos</h3>${l.map((m) => { const a = ass.find((x) => x.modeloId === m.id), venc = a?.prox && dias(a.prox) < 0;
          return `<div class="cb-linha">${ro ? "" : `<input type="checkbox" data-m="${m.id}" ${a ? "checked" : ""}>`}<span style="flex:1"><b>${esc(m.nome)}</b></span>${a ? `<span class="small">✔ assinado ${esc(br(a.data))}</span>${a.prox ? tagPrazo(a.prox) : ""}` : `<span class="tag alerta">pendente</span>`}
            ${!ro && m.emissivel ? `<button class="btn small" data-em="${m.id}">🖨 Emitir</button>` : ""}${!ro && a && m.renovaMeses ? `<button class="btn small" data-rn="${m.id}">${venc ? "Renovar" : "Renovar agora"}</button>` : ""}</div>`; }).join("") || `<p class="muted small">Nenhum modelo cadastrado para este vínculo (veja “Banco de modelos”).</p>`}</div>`; }
      if (aba === "saude") return secRegistro("aso", `<p class="small muted">Exame admissional e periódicos (anual, a cada 2 anos ou como o médico do trabalho definir): preencha o “próximo exame” para ser avisado.</p>`) + `<div class="card"><div class="barra"><h3 style="margin:0;flex:1">⏰ Vacinação, radiação e outros prazos</h3>${ro ? "" : `${ENTREGAS_SUG.map(([n, m]) => `<button class="btn small" data-sg="${esc(n)}|${m}">+ ${esc(n)}</button>`).join("")}<button class="btn small primary" id="enNova">+ Outro prazo</button>`}</div>
        ${ents.sort((a, b) => (a.feito ? 1 : 0) - (b.feito ? 1 : 0) || String(a.prazo || "9").localeCompare(String(b.prazo || "9"))).map((e) => `<div class="cb-linha"><span style="flex:1;${e.feito ? "text-decoration:line-through;color:#888" : ""}"><b>${esc(e.titulo)}</b>${e.repete ? ` <span class="tag neutro">🔁 ${e.repete} mês(es)</span>` : ""}</span>${e.feito ? `<span class="small muted">feito ${esc(br(e.feitoEm))}</span>` : tagPrazo(e.prazo)}${ro || e.feito ? "" : `<button class="btn small primary" data-ok="${e.id}">✔ Feito</button>`}${ro ? "" : `<button class="btn small" data-ex="${e.id}">🗑</button>`}</div>`).join("") || `<p class="muted small">Nenhum prazo.</p>`}</div>` + atest();
      function atest() { const ano = hoje().slice(0, 4), tot = mine("atestado").filter((r) => String(r.data).startsWith(ano)).reduce((s, r) => s + Number(r.dias || 0), 0); return secRegistro("atestado", `<p class="small">Dias de afastamento em ${ano}: <b>${tot}</b></p><p class="small muted">Registre só datas e dias. Não escreva diagnóstico nem CID.</p>`); }
      if (aba === "presenca") { if (p.origem !== "login") return `<div class="card"><p class="muted">Esta pessoa ainda não tem login, então não registra presença no sistema. Cadastre em Usuários e acessos.</p></div>`;
        const marcas = ponto.sort((a, b) => a.seq - b.seq).map((m) => ({ ...m, t: m.em?.toDate ? m.em.toDate() : null })).filter((m) => m.t), por = {}; marcas.forEach((m) => { const d = new Date(m.t.getTime() - m.t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); (por[d] ||= []).push(m); });
        const TT = { entrada: "Entrada", "intervalo-ini": "Intervalo", "intervalo-fim": "Volta", saida: "Saída" }, hh = (t) => t.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        return `<div class="card"><h3 style="margin-top:0">Hoje (${esc(br(hoje()))})</h3>${(por[hoje()] || []).map((m) => `<b>${TT[m.tipo] || m.tipo}</b> ${hh(m.t)}`).join(" · ") || `<span class="muted">Nenhum registro hoje ainda.</span>`}</div><div class="card"><h3 style="margin-top:0">Histórico de presença (últimos 45 dias)</h3>${Object.keys(por).sort().reverse().slice(0, 45).map((d) => `<div class="cb-linha"><b style="width:90px">${esc(br(d))}</b><span>${por[d].map((m) => `${TT[m.tipo] || m.tipo} ${hh(m.t)}`).join(" · ")}</span></div>`).join("") || `<p class="muted small">Sem registros.</p>`}<p class="small muted">Controle interno. O espelho do mês, com saldo por dia, está em “Presença do time”.</p></div>`; }
      if (aba === "aval") return `<div class="card"><h3 style="margin-top:0">Avaliações <span class="tag neutro">só Chefe e Gerente veem</span></h3>${avs.sort((a, b) => String(b.dataHora || "").localeCompare(String(a.dataHora || ""))).map((a) => `<div class="cb-linha"><b style="min-width:110px">${esc(a.periodo || "")}</b><span style="flex:1">${esc(br(a.dataHora))} · ${esc(a.status || "")}${a.pct != null ? ` · <b>${esc(a.pct)}%</b> ${esc(a.faixa || "")}` : ""}</span></div>`).join("") || `<p class="muted small">Nenhuma avaliação. Elas são criadas em Nosso time → Avaliações.</p>`}</div>` + relExtra();
      if (aba === "ferias") { const saldo = mine("banco").reduce((s, r) => s + Number(r.horasN || 0), 0), porAno = {}; mine("ferias").forEach((r) => { const y = String(r.data).slice(0, 4); porAno[y] = (porAno[y] || 0) + Number(r.dias || 0); });
        return secRegistro("ferias", `<p class="small">${Object.keys(porAno).sort().reverse().map((y) => `${y}: <b>${porAno[y]}</b> dia(s)`).join(" · ") || "Nenhuma férias registrada."}${ficha.admissao ? ` · Aniversário de admissão: ${esc(br(addM(ficha.admissao, 12 * Math.max(1, new Date().getFullYear() - Number(ficha.admissao.slice(0, 4)) + (ficha.admissao.slice(5) < hoje().slice(5) ? 1 : 0)))))}` : ""}</p><p class="small muted">Controle simples; confirme os períodos com a contabilidade.</p>`) + secRegistro("banco", `<p class="small">Saldo do banco de horas: <b style="color:${saldo < 0 ? "#b42318" : "#1b7a43"}">${saldo > 0 ? "+" : ""}${String(saldo.toFixed(2)).replace(".", ",")} h</b></p>`); }
      if (aba === "comb") { const L = reus.flatMap((r) => (r.combinados || []).filter((x) => x.texto).map((x) => ({ r, x }))).sort((a, b) => (a.x.feito ? 1 : 0) - (b.x.feito ? 1 : 0) || String(a.x.prazo || "9999").localeCompare(b.x.prazo || "9999")), meu = (x) => String(x.responsavel || "").toLowerCase().includes(String(p.nome || "").toLowerCase());
        return `<div class="card"><h3 style="margin-top:0">Combinados das reuniões e treinamentos</h3>${L.map(({ r, x }) => `<div class="cb-linha"><span style="flex:1"><b>${esc(x.texto)}</b>${meu(x) ? ` <span class="tag alerta">executa: ${ro ? "você" : esc(p.nome)}</span>` : x.responsavel ? ` <span class="small muted">· quem executa: ${esc(x.responsavel)}</span>` : ""}<div class="small muted">${esc(r.tema || "")} · ${esc(br(r.data))}</div></span>${x.feito ? `<span class="tag ok">✔ feito</span>` : x.prazo ? tagPrazo(x.prazo) : `<span class="tag neutro">sem prazo</span>`}</div>`).join("") || `<p class="muted small">Nenhum combinado de reunião envolvendo esta pessoa.</p>`}</div>`; }
      if (aba === "ativ") { const dt0 = new Date(hoje() + "T12:00:00"); dt0.setDate(dt0.getDate() - ((dt0.getDay() + 6) % 7)); const NS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"], feitas = new Set(concl.filter((x) => x.confirmacao !== "nao").map((x) => x.atividadeId + "_" + x.data));
        const oc = (a, d) => { const t = new Date(d + "T12:00:00"); return (a.data ? a.data === d : (a.dias || []).includes(t.getDay())) || (a.diaMes && a.diaMes === t.getDate()) || (a.diasMes || []).includes(t.getDate()); };
        const dias7 = [0, 1, 2, 3, 4, 5, 6].map((k) => { const x = new Date(dt0); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); });
        return `<div class="card"><h3 style="margin-top:0">Atividades da semana</h3>${dias7.map((d) => { const l = ativs.filter((a) => a.ativo !== false && oc(a, d)).sort((a, b) => String(a.horaIni || "99").localeCompare(String(b.horaIni || "99")));
          return `<div style="margin:8px 0"><b>${NS[new Date(d + "T12:00:00").getDay()]} ${esc(br(d).slice(0, 5))}</b>${d === hoje() ? ` <span class="tag ok">hoje</span>` : ""}${l.map((a) => `<div class="cb-linha"><span style="width:90px">${esc(a.horaIni || "—")}${a.horaFim ? "–" + esc(a.horaFim) : ""}</span><span style="flex:1">${esc(a.titulo)}</span>${feitas.has(a.id + "_" + d) ? `<span class="tag ok">✔ feita</span>` : d < hoje() ? `<span class="tag critico">não marcada</span>` : ""}</div>`).join("") || `<div class="small muted">Sem atividades.</div>`}</div>`; }).join("")}<p class="small muted">Para marcar como feita, use a Agenda de atividades do time.</p></div>`; }
      function relExtra() { const reg = est.filter((x) => x.tipo === "registro"), horas = reg.filter((x) => x.presenca === "presente").reduce((t, x) => t + Number(x.horas || 0), 0), aest = est.filter((x) => x.tipo === "avaliacao");
        return `<div class="card"><div class="barra"><h3 style="margin:0;flex:1">📝 Apontamentos <span class="tag neutro">${notas.length}</span></h3><a class="btn small" href="#time-notas">Abrir apontamentos</a></div>${notas.sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 10).map((n) => `<div class="cb-linha"><b style="min-width:90px">${esc(br(n.data))}</b><span style="flex:1">${esc(n.tema || "")}${n.status ? ` · <span class="small muted">${esc(n.status)}</span>` : ""}</span></div>`).join("") || `<p class="muted small">Nenhum apontamento.</p>`}</div>
        ${est.length ? `<div class="card"><div class="barra"><h3 style="margin:0;flex:1">🎓 Estágio</h3><a class="btn small" href="#estagiarios">Abrir relatórios do estagiário</a></div><p class="small">${reg.length} registro(s) · <b>${String(horas).replace(".", ",")} h</b> de presença · ${aest.length} avaliação(ões)</p></div>` : ""}`; }
      if (aba === "epi") return secRegistro("epi");
      if (aba === "contrato") return `<div class="card"><div class="barra"><h3 style="margin:0;flex:1">Contrato e admissão</h3>${ro ? "" : `<button class="btn small primary" id="ctEd">✏ Editar</button>`}</div>
        <p>Admissão: <b>${ficha.admissao ? esc(br(ficha.admissao)) : "—"}</b><br>Tipo: <b>${esc(ficha.tipoContrato || "—")}</b><br>Fim do contrato / experiência: <b>${ficha.fimContrato ? esc(br(ficha.fimContrato)) + " " + tagPrazo(ficha.fimContrato) : "—"}</b>${ficha.obs ? `<br>${esc(ficha.obs)}` : ""}</p></div>`;
      return "";
    };
    v.innerHTML = `${ro ? "" : `<p style="margin:0 0 8px"><a href="#docs-colab">← Todos os colaboradores</a></p>`}<div class="barra"><h2 style="flex:1">${ro ? "Meu perfil" : esc(p.nome)}${ro ? "" : ` <span class="tag neutro">${esc(nomeCargo(p.cargo) || "Sem cargo")} · ${APLICA[p.vinc] || ""}</span>`}</h2><button class="btn small" id="pfImp">🖨 Ficha</button></div>
      ${ro ? `<p class="muted small">Olá, ${esc(p.nome)}. Aqui você acompanha seus documentos assinados, saúde e prazos, presença, férias, combinados das reuniões e atividades da semana. Só leitura; só você, o gerente e o chefe veem.</p>` : ""}
      <div class="tabs">${ABAS.map(([k, n]) => `<button class="btn ${aba === k ? "primary" : ""}" data-aba="${k}">${n}${k === "resumo" && pend.length ? ` <span class="tag ${pend.some((x) => x.n === 2) ? "critico" : "alerta"}">${pend.length}</span>` : ""}</button>`).join("")}</div><div id="pfCorpo">${corpo()}</div>`;
    const rec = () => perfil(v, id, ro);
    $("#pfImp").onclick = () => docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b><br>Ficha do colaborador — ${esc(p.nome)}</div>
      <p>${esc(nomeCargo(p.cargo))} · ${APLICA[p.vinc] || ""} · Admissão ${ficha.admissao ? esc(br(ficha.admissao)) : "—"}</p>
      <h3>Documentos</h3>${modelosDe(mods, p).map((m) => { const a = ass.find((x) => x.modeloId === m.id); return `<div>${a ? "☑" : "☐"} ${esc(m.nome)}${a ? " — assinado em " + esc(br(a.data)) : ""}</div>`; }).join("") || "—"}
      <h3>Exames médicos (ASO)</h3>${mine("aso").map((r) => `<div>${R.aso.linha(r).replace(/<[^>]+>/g, "")}</div>`).join("") || "—"}
      <h3>Atestados</h3>${mine("atestado").map((r) => `<div>${R.atestado.linha(r).replace(/<[^>]+>/g, "")}</div>`).join("") || "—"}
      <h3>Férias</h3>${mine("ferias").map((r) => `<div>${R.ferias.linha(r).replace(/<[^>]+>/g, "")}</div>`).join("") || "—"}
      <h3>EPI</h3>${mine("epi").map((r) => `<div>${R.epi.linha(r).replace(/<[^>]+>/g, "")}</div>`).join("") || "—"}`, "a4", "Ficha — " + p.nome);
    v.querySelectorAll("[data-aba]").forEach((b) => (b.onclick = () => { aba = b.dataset.aba; rec(); }));
    if (ro) return;
    const novoReg = (t) => abrirModal("Registrar — " + R[t].tit, R[t].campos.map(([n, l, ty, req]) => Array.isArray(ty) ? `<label>${l}<select name="${n}">${ty.map((o) => `<option>${esc(o)}</option>`).join("")}</select></label>` : `<label>${l}<input name="${n}" type="${ty}" ${req ? "required" : ""} ${ty === "date" && n === "data" ? `value="${hoje()}"` : ""}></label>`).join(""),
      async (f) => { const d = { ...f, tipo: t, pessoaId: id, pessoaNome: p.nome, criadoPor: eu().nome, criadoEm: serverTimestamp() }; if (t === "banco") { d.horasN = Number(String(f.horas).replace(",", ".")); if (isNaN(d.horasN)) throw new Error("Horas inválidas."); } if (t === "atestado" || t === "ferias" || t === "epi") d.dias = f.dias ?? ""; await addDoc(collection(db, "rhRegistros"), d); toast("Registrado."); });
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.novo) return novoReg(b.dataset.novo);
      if (b.dataset.delr) { if (confirm("Apagar este registro?")) { await deleteDoc(doc(db, "rhRegistros", b.dataset.delr)); rec(); } return; }
      if (b.id === "ctEd") return abrirModal("Contrato e admissão", `<div class="duas"><label>Data de admissão<input type="date" name="admissao" value="${esc(ficha.admissao || "")}"></label><label>Tipo de contrato<select name="tipoContrato">${["", "CLT — experiência", "CLT — prazo indeterminado", "PJ — prazo determinado", "PJ — prazo indeterminado", "Estágio"].map((o) => `<option ${o === ficha.tipoContrato ? "selected" : ""}>${o}</option>`).join("")}</select></label></div><label>Fim do contrato / experiência (deixe vazio se não tem)<input type="date" name="fimContrato" value="${esc(ficha.fimContrato || "")}"></label><label>Observações<textarea name="obs" rows="2">${esc(ficha.obs || "")}</textarea></label>`,
        async (f) => { await setDoc(doc(db, "rhFicha", id), { admissao: f.admissao, tipoContrato: f.tipoContrato, fimContrato: f.fimContrato, obs: f.obs }, { merge: true }); toast("Salvo."); });
      const eEnt = (x) => ents.find((y) => y.id === x);
      if (b.dataset.em) { const m = mods.find((x) => x.id === b.dataset.em), txt = String(m.texto || "").replace(/{{nome}}/g, p.nome).replace(/{{cpf}}/g, p.cpf || "_______________").replace(/{{cargo}}/g, nomeCargo(p.cargo)).replace(/{{clinica}}/g, CLINICA_NOME).replace(/{{data}}/g, br(hoje())); return docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b></div><div style="white-space:pre-wrap;line-height:1.6;margin-top:20px">${esc(txt)}</div>`, "a4", m.nome + " — " + p.nome); }
      if (b.dataset.rn) { const m = mods.find((x) => x.id === b.dataset.rn); await setDoc(doc(db, "timeDocAssin", id + "_" + m.id), { pessoaId: id, modeloId: m.id, data: hoje(), prox: addM(hoje(), m.renovaMeses), marcadoPor: eu().nome, marcadoEm: serverTimestamp() }); toast("Renovado."); return rec(); }
      const formEnt = (base = {}) => abrirModal("Novo prazo — " + p.nome, `<label>O que precisa ser feito / entregue<input name="titulo" required value="${esc(base.titulo || "")}"></label><div class="duas"><label>Prazo<input type="date" name="prazo" value="${esc(base.prazo || "")}"></label><label>Repete a cada (meses; 0 = não)<input type="number" name="repete" min="0" value="${esc(base.repete || 0)}"></label></div>`,
        async (f) => { await addDoc(collection(db, "docEntregas"), { pessoaId: id, pessoaNome: p.nome, tipo: "colaborador", titulo: f.titulo.trim(), prazo: f.prazo, repete: Number(f.repete) || 0, obs: "", feito: false, criadoPor: eu().nome, criadoEm: serverTimestamp() }); toast("Prazo salvo."); });
      if (b.id === "enNova") return formEnt();
      if (b.dataset.sg) { const [n, m] = b.dataset.sg.split("|"); return formEnt({ titulo: n, repete: Number(m), prazo: Number(m) ? addM(hoje(), Number(m)) : "" }); }
      if (b.dataset.ex) { if (confirm("Excluir este prazo?")) { await deleteDoc(doc(db, "docEntregas", b.dataset.ex)); rec(); } return; }
      if (b.dataset.ok) { const en = eEnt(b.dataset.ok); await updateDoc(doc(db, "docEntregas", en.id), { feito: true, feitoEm: hoje(), feitoPor: eu().nome });
        if (en.repete) await addDoc(collection(db, "docEntregas"), { pessoaId: id, pessoaNome: p.nome, tipo: "colaborador", titulo: en.titulo, prazo: addM(en.prazo || hoje(), en.repete), repete: en.repete, obs: "", feito: false, criadoPor: eu().nome, criadoEm: serverTimestamp() });
        toast(en.repete ? "Feito. Próximo prazo criado." : "Feito."); rec(); } };
    v.onchange = async (e) => { const ck = e.target.closest("[data-m]"); if (!ck) return; const m = mods.find((x) => x.id === ck.dataset.m), sid = id + "_" + m.id;
      if (ck.checked) await setDoc(doc(db, "timeDocAssin", sid), { pessoaId: id, modeloId: m.id, data: hoje(), prox: m.renovaMeses ? addM(hoje(), m.renovaMeses) : "", marcadoPor: eu().nome, marcadoEm: serverTimestamp() });
      else { if (!confirm("Desmarcar? (a pessoa ainda não assinou)")) { ck.checked = true; return; } await deleteDoc(doc(db, "timeDocAssin", sid)); } rec(); };
  }

  const perfilGestao = async (v) => { if (!podeAcessar()) { v.innerHTML = `<p>Time VetPlus: somente Chefe/CEO e Gerente.</p>`; return; } const id = new URLSearchParams(location.hash.split("?")[1] || "").get("id"); if (!id) { location.hash = "#docs-colab"; return; } await perfil(v, id, false); };
  const meuPerfil = async (v) => perfil(v, eu().uid, true);
  return { "docs-colab": listaColab, "docs-perfil": perfilGestao, "meu-perfil": meuPerfil };
}
