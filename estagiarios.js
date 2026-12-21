// Relatórios e histórico do time — ESTAGIÁRIOS. Só CEO/Master e Gerente veem e preenchem (o estagiário não acessa).
// Coleção única `timeEstagio`: tipo "registro" (dia), "avaliacao", e docs por pessoa `ficha_<uid>` e `hab_<uid>`.
export function iniciarEstagiarios(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, podeAcessar, docImpressao, hoje, CLINICA_NOME } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, serverTimestamp } = fb;
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (n) => (await getDocs(collection(db, n))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const SETORES_EST = ["Consulta", "Internamento", "Cirurgia / centro cirúrgico", "Ambulatório", "Laboratório / coleta", "Imagem (US / Raio-X)", "Recepção", "Estoque / farmácia", "Outro"];
  const PRES = [["presente", "Presente"], ["falta", "Falta"], ["justificada", "Falta justificada"]];
  const NIVEIS = ["Ainda não viu", "Observou", "Auxiliou", "Fez com supervisão", "Faz sozinho(a)"];
  const HAB_PADRAO = ["Contenção de cães e gatos", "Aferir temperatura / FC / FR", "Aferir pressão arterial", "Coleta de sangue (venopunção)", "Colocar acesso venoso (cateter)", "Administração de medicações (VO / SC / IM / IV)", "Preparo de fluidoterapia", "Tricotomia e antissepsia", "Preparo do paciente para cirurgia", "Auxiliar em cirurgia (instrumentação)", "Monitorar anestesia", "Sondagem uretral / coleta de urina", "Curativos", "Posicionamento para raio-x", "Auxiliar em ultrassom", "Preparo de amostras (citologia, lâminas)", "Atendimento ao tutor / orientações", "Preenchimento de prontuário e fichas"];
  const CRIT = ["Pontualidade e assiduidade", "Postura e ética", "Comunicação com equipe e tutores", "Iniciativa e interesse em aprender", "Conhecimento técnico", "Trabalho em equipe", "Cuidado com o paciente", "Organização e higiene", "Segue orientações e protocolos"];
  const CONC = { A: 100, B: 75, C: 50, D: 25 };
  let sel = "", aba = "registros", de = "", ate = "";

  async function tela(v) {
    if (!podeAcessar()) { v.innerHTML = `<p>Estagiários: somente CEO/Master e Gerente.</p>`; return; }
    const us = (await lista("users")).filter((u) => u.ativo && u.cargo === "estagiario").sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    if (!us.length) { v.innerHTML = `<div class="barra"><h2>Relatórios e histórico do time — Estagiários</h2></div><p class="muted">Nenhum usuário ativo com o cargo <b>Estagiário(a)</b>. Cadastre em <b>Usuários e acessos</b> e escolha esse cargo.</p>`; return; }
    if (!us.some((u) => u.id === sel)) sel = us[0].id;
    const p = us.find((u) => u.id === sel);
    const todos = (await lista("timeEstagio")).filter((x) => x.pessoaId === sel);
    const regs = todos.filter((x) => x.tipo === "registro").sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const avs = todos.filter((x) => x.tipo === "avaliacao").sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const ficha = todos.find((x) => x.id === "ficha_" + sel) || {}, hab = todos.find((x) => x.id === "hab_" + sel) || { itens: [] };
    const noPeriodo = (x) => (!de || x.data >= de) && (!ate || x.data <= ate);
    const horasTot = (l) => l.filter((x) => x.presenca === "presente").reduce((s, x) => s + (Number(x.horas) || 0), 0);
    const meta = Number(ficha.metaHoras) || 0, feitas = horasTot(regs);
    const falt = regs.filter((x) => x.presenca === "falta").length, just = regs.filter((x) => x.presenca === "justificada").length;
    const abas = [["registros", "📒 Registro diário / semanal"], ["habilidades", "🛠 Procedimentos e habilidades"], ["avaliacoes", "⭐ Avaliações"], ["horas", "⏱ Horas e frequência"], ["final", "📄 Relatório final (A4)"]];
    const tabela = (cab, linhas, vazio) => linhas.length ? `<div class="tabela-wrap"><table><thead><tr>${cab.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table></div>` : `<p class="muted">${vazio}</p>`;
    let corpo = "";
    if (aba === "registros") {
      corpo = `<div class="barra"><button class="btn primary" id="esNovoReg">+ Novo registro</button><span class="muted small">Anote o dia (ou a semana) do estagiário. Só você e o gerente veem.</span></div>` +
        tabela(["Data", "Setor", "Horas", "Presença", "Atividades / casos", "Obs. do supervisor", ""], regs.map((x) => `<tr><td>${esc(br(x.data))}</td><td>${esc(x.setor || "")}</td><td>${esc(x.horas || "")}</td><td>${esc((PRES.find((q) => q[0] === x.presenca) || [])[1] || "")}</td><td style="white-space:pre-wrap">${esc(x.atividades || "")}${x.casos ? `<div class="small muted"><b>Casos:</b> ${esc(x.casos)}</div>` : ""}</td><td style="white-space:pre-wrap">${esc(x.obs || "")}</td><td class="acoes-linha"><button class="btn small" data-er="${x.id}">Editar</button><button class="btn small danger" data-xr="${x.id}">Excluir</button></td></tr>`), "Nenhum registro ainda.");
    } else if (aba === "habilidades") {
      const itens = hab.itens?.length ? hab.itens : HAB_PADRAO.map((nome) => ({ nome, nivel: NIVEIS[0], data: "", obs: "" }));
      corpo = `<div class="barra"><button class="btn" id="esAddHab">+ Outra habilidade</button><span class="muted small">Escolha o nível de cada procedimento; salva ao mudar.</span></div>` +
        tabela(["Procedimento / habilidade", "Nível", "Data", "Observação"], itens.map((h, i) => `<tr><td>${esc(h.nome)}</td><td><select data-hn="${i}">${NIVEIS.map((n) => `<option ${n === h.nivel ? "selected" : ""}>${n}</option>`).join("")}</select></td><td><input type="date" data-hd="${i}" value="${esc(h.data || "")}"></td><td><input data-ho="${i}" value="${esc(h.obs || "")}" style="min-width:160px"></td></tr>`), "");
    } else if (aba === "avaliacoes") {
      corpo = `<div class="barra"><button class="btn primary" id="esNovaAv">+ Nova avaliação</button><span class="muted small">Conceitos A (ótimo), B (bom), C (regular), D (insatisfatório).</span></div>` +
        tabela(["Data", "Período", "Resultado", "Pontos fortes", "A melhorar", "Metas", ""], avs.map((x) => `<tr><td>${esc(br(x.data))}</td><td>${esc(x.periodo || "")}</td><td><b>${x.pct ?? "—"}%</b></td><td style="white-space:pre-wrap">${esc(x.fortes || "")}</td><td style="white-space:pre-wrap">${esc(x.melhorar || "")}</td><td style="white-space:pre-wrap">${esc(x.metas || "")}</td><td class="acoes-linha"><button class="btn small" data-ea="${x.id}">Ver / editar</button><button class="btn small danger" data-xa="${x.id}">Excluir</button></td></tr>`), "Nenhuma avaliação ainda.");
    } else if (aba === "horas") {
      const porSetor = {}; regs.filter((x) => x.presenca === "presente").forEach((x) => (porSetor[x.setor || "—"] = (porSetor[x.setor || "—"] || 0) + (Number(x.horas) || 0)));
      corpo = `<div class="card"><h3 style="margin-top:0">Ficha do estágio</h3><button class="btn small" id="esFicha">✏ Editar ficha</button>
        <p>Faculdade/curso: <b>${esc(ficha.faculdade || "—")}</b> · Orientador(a): <b>${esc(ficha.orientador || "—")}</b> · Supervisor(a) na clínica: <b>${esc(ficha.supervisor || "—")}</b><br>Início: <b>${esc(br(ficha.inicio) || "—")}</b> · Fim previsto: <b>${esc(br(ficha.fim) || "—")}</b> · Carga horária total (meta): <b>${meta || "—"} h</b></p></div>
        <div class="card"><h3 style="margin-top:0">Horas e frequência</h3><p style="font-size:1.1em"><b>${feitas.toFixed(1).replace(".0", "")} h</b> cumpridas${meta ? ` de ${meta} h (${Math.min(100, Math.round((feitas / meta) * 100))}%) — faltam <b>${Math.max(0, meta - feitas).toFixed(1).replace(".0", "")} h</b>` : ""} · Faltas: <b>${falt}</b> · Justificadas: <b>${just}</b></p>
        ${tabela(["Setor", "Horas"], Object.entries(porSetor).sort((a, b) => b[1] - a[1]).map(([s, h]) => `<tr><td>${esc(s)}</td><td>${h}</td></tr>`), "Sem horas registradas (use o Registro diário com presença “Presente” e as horas).")}</div>`;
    } else {
      corpo = `<div class="card"><h3 style="margin-top:0">Relatório final do estágio (A4)</h3><div class="duas"><label>De<input type="date" id="esDe" value="${esc(de)}"></label><label>Até<input type="date" id="esAte" value="${esc(ate)}"></label></div>
        <p class="muted small">Sem datas = todo o período. Traz ficha, horas por setor, habilidades, avaliações e espaço para assinaturas.</p><button class="btn primary" id="esImp">🖨 Gerar relatório final</button></div>`;
    }
    v.innerHTML = `<div class="barra"><h2>Relatórios e histórico do time — Estagiários</h2><select id="esPes">${us.map((u) => `<option value="${u.id}" ${u.id === sel ? "selected" : ""}>${esc(u.nome)}</option>`).join("")}</select></div>
      <p class="muted small">🔒 Só CEO e Gerente veem e preenchem. O estagiário não tem acesso a esta tela.</p>
      <div class="tabs">${abas.map(([k, n]) => `<button class="btn ${aba === k ? "primary" : ""}" data-aba="${k}">${n}</button>`).join("")}</div>${corpo}`;

    $("#esPes").onchange = (e) => { sel = e.target.value; tela(v); };
    const salvaHab = async (itens) => { await setDoc(doc(db, "timeEstagio", "hab_" + sel), { tipo: "habilidades", pessoaId: sel, itens, atualizadoPor: eu().nome, atualizadoEm: serverTimestamp() }); };
    const hItens = () => (hab.itens?.length ? hab.itens : HAB_PADRAO.map((nome) => ({ nome, nivel: NIVEIS[0], data: "", obs: "" }))).map((h) => ({ ...h }));
    v.onchange = async (e) => { const t = e.target, m = (a) => t.dataset[a] !== undefined;
      if (m("hn") || m("hd") || m("ho")) { const it = hItens(), i = Number(t.dataset.hn ?? t.dataset.hd ?? t.dataset.ho); if (m("hn")) { it[i].nivel = t.value; if (!it[i].data) it[i].data = hoje(); } if (m("hd")) it[i].data = t.value; if (m("ho")) it[i].obs = t.value; await salvaHab(it); hab.itens = it; toast("Salvo."); if (m("hn")) tela(v); }
      if (t.id === "esDe") de = t.value; if (t.id === "esAte") ate = t.value; };
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.aba) { aba = b.dataset.aba; return tela(v); }
      if (b.id === "esNovoReg") return formReg(null, p, () => tela(v));
      if (b.dataset.er) return formReg(regs.find((x) => x.id === b.dataset.er), p, () => tela(v));
      if (b.dataset.xr && confirm("Excluir este registro?")) { await deleteDoc(doc(db, "timeEstagio", b.dataset.xr)); return tela(v); }
      if (b.id === "esAddHab") { const n = prompt("Nome do procedimento / habilidade:"); if (n && n.trim()) { const it = hItens(); it.push({ nome: n.trim(), nivel: NIVEIS[0], data: "", obs: "" }); await salvaHab(it); tela(v); } return; }
      if (b.id === "esNovaAv") return formAv(null, p, () => tela(v));
      if (b.dataset.ea) return formAv(avs.find((x) => x.id === b.dataset.ea), p, () => tela(v));
      if (b.dataset.xa && confirm("Excluir esta avaliação?")) { await deleteDoc(doc(db, "timeEstagio", b.dataset.xa)); return tela(v); }
      if (b.id === "esFicha") return abrirModal("Ficha do estágio — " + p.nome, `<label>Faculdade / curso<input name="faculdade" value="${esc(ficha.faculdade || "")}"></label><div class="duas"><label>Orientador(a) da faculdade<input name="orientador" value="${esc(ficha.orientador || "")}"></label><label>Supervisor(a) na clínica<input name="supervisor" value="${esc(ficha.supervisor || "")}"></label></div><div class="duas"><label>Início<input type="date" name="inicio" value="${esc(ficha.inicio || "")}"></label><label>Fim previsto<input type="date" name="fim" value="${esc(ficha.fim || "")}"></label></div><label>Carga horária total do estágio (horas)<input type="number" name="metaHoras" min="0" value="${esc(ficha.metaHoras || "")}"></label>`,
        async (f) => { await setDoc(doc(db, "timeEstagio", "ficha_" + sel), { tipo: "ficha", pessoaId: sel, faculdade: f.faculdade.trim(), orientador: f.orientador.trim(), supervisor: f.supervisor.trim(), inicio: f.inicio, fim: f.fim, metaHoras: Number(f.metaHoras) || 0 }); }) ;
      if (b.id === "esImp") return final(p, ficha, regs.filter(noPeriodo), hab, avs.filter(noPeriodo)); };
  }

  function formReg(r, p, depois) {
    abrirModal(r ? "Editar registro" : "Novo registro — " + p.nome, `
      <div class="duas"><label>Data<input type="date" name="data" required value="${esc(r?.data || hoje())}"></label><label>Presença<select name="presenca">${PRES.map(([k, n]) => `<option value="${k}" ${(r?.presenca || "presente") === k ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>
      <div class="duas"><label>Setor onde ficou<select name="setor">${SETORES_EST.map((s) => `<option ${s === r?.setor ? "selected" : ""}>${s}</option>`).join("")}</select></label><label>Horas no dia<input type="number" name="horas" min="0" max="24" step="0.5" value="${esc(r?.horas ?? "")}"></label></div>
      <label>O que fez / acompanhou<textarea name="atividades" rows="4">${esc(r?.atividades || "")}</textarea></label>
      <label>Casos acompanhados (opcional)<textarea name="casos" rows="2" placeholder="ex.: Rex (cão) — gastroenterite; Mimi (gata) — castração">${esc(r?.casos || "")}</textarea></label>
      <label>Observação do supervisor<textarea name="obs" rows="2">${esc(r?.obs || "")}</textarea></label>`,
      async (f) => { const d = { tipo: "registro", pessoaId: p.id, pessoaNome: p.nome, data: f.data, presenca: f.presenca, setor: f.setor, horas: Number(f.horas) || 0, atividades: f.atividades.trim(), casos: f.casos.trim(), obs: f.obs.trim() };
        if (r) await updateDoc(doc(db, "timeEstagio", r.id), { ...d, editadoPor: eu().nome }); else await addDoc(collection(db, "timeEstagio"), { ...d, criadoPor: eu().nome, criadoEm: serverTimestamp() }); toast("Registro salvo."); depois(); });
  }

  function formAv(a, p, depois) {
    abrirModal(a ? "Avaliação" : "Nova avaliação — " + p.nome, `
      <div class="duas"><label>Data<input type="date" name="data" required value="${esc(a?.data || hoje())}"></label><label>Período avaliado<input name="periodo" value="${esc(a?.periodo || "")}" placeholder="ex.: Out–Dez/2026"></label></div>
      ${CRIT.map((n, i) => `<label style="flex-direction:row;gap:8px;align-items:center;justify-content:space-between">${esc(n)}<select name="c${i}">${["", "A", "B", "C", "D"].map((k) => `<option value="${k}" ${(a?.notas || [])[i] === k ? "selected" : ""}>${k || "—"}</option>`).join("")}</select></label>`).join("")}
      <label>Pontos fortes<textarea name="fortes" rows="2">${esc(a?.fortes || "")}</textarea></label><label>O que melhorar<textarea name="melhorar" rows="2">${esc(a?.melhorar || "")}</textarea></label><label>Metas para o próximo período<textarea name="metas" rows="2">${esc(a?.metas || "")}</textarea></label>`,
      async (f) => { const notas = CRIT.map((_, i) => f["c" + i] || ""), val = notas.filter(Boolean).map((k) => CONC[k]), pct = val.length ? Math.round(val.reduce((s, x) => s + x, 0) / val.length) : null;
        const d = { tipo: "avaliacao", pessoaId: p.id, pessoaNome: p.nome, data: f.data, periodo: f.periodo.trim(), notas, pct, fortes: f.fortes.trim(), melhorar: f.melhorar.trim(), metas: f.metas.trim() };
        if (a) await updateDoc(doc(db, "timeEstagio", a.id), { ...d, editadoPor: eu().nome }); else await addDoc(collection(db, "timeEstagio"), { ...d, criadoPor: eu().nome, criadoEm: serverTimestamp() }); toast("Avaliação salva."); depois(); });
  }

  function final(p, ficha, regs, hab, avs) {
    const pres = regs.filter((x) => x.presenca === "presente"), horas = pres.reduce((s, x) => s + (Number(x.horas) || 0), 0), por = {};
    pres.forEach((x) => (por[x.setor || "—"] = (por[x.setor || "—"] || 0) + (Number(x.horas) || 0)));
    const falt = regs.filter((x) => x.presenca === "falta").length, just = regs.filter((x) => x.presenca === "justificada").length;
    const hs = (hab.itens || []).filter((h) => h.nivel && h.nivel !== NIVEIS[0]);
    const ult = avs[0];
    docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b></div><h1>Relatório final de estágio</h1>
      <p><b>Estagiário(a):</b> ${esc(p.nome)}<br><b>Faculdade / curso:</b> ${esc(ficha.faculdade || "—")}<br><b>Orientador(a):</b> ${esc(ficha.orientador || "—")} · <b>Supervisor(a) na clínica:</b> ${esc(ficha.supervisor || "—")}<br><b>Período:</b> ${esc(br(ficha.inicio) || "—")} a ${esc(br(ficha.fim) || "—")}${ficha.metaHoras ? ` · <b>Carga horária prevista:</b> ${esc(ficha.metaHoras)} h` : ""}</p>
      <h3>Horas e frequência</h3><p><b>${horas} h</b> cumpridas · Faltas: ${falt} · Faltas justificadas: ${just}</p>
      <table style="width:100%;border-collapse:collapse" border="1" cellpadding="4"><tr><th align="left">Setor</th><th>Horas</th></tr>${Object.entries(por).map(([s, h]) => `<tr><td>${esc(s)}</td><td align="center">${h}</td></tr>`).join("") || `<tr><td colspan="2">—</td></tr>`}</table>
      <h3>Procedimentos e habilidades</h3><table style="width:100%;border-collapse:collapse" border="1" cellpadding="4"><tr><th align="left">Procedimento</th><th>Nível alcançado</th></tr>${hs.map((h) => `<tr><td>${esc(h.nome)}</td><td>${esc(h.nivel)}</td></tr>`).join("") || `<tr><td colspan="2">—</td></tr>`}</table>
      <h3>Avaliações</h3>${avs.length ? avs.map((x) => `<p><b>${esc(br(x.data))}${x.periodo ? " · " + esc(x.periodo) : ""}</b> — ${x.pct ?? "—"}%<br>${x.fortes ? "Pontos fortes: " + esc(x.fortes) + "<br>" : ""}${x.melhorar ? "A melhorar: " + esc(x.melhorar) + "<br>" : ""}${x.metas ? "Metas: " + esc(x.metas) : ""}</p>`).join("") : "<p>—</p>"}
      <br><br><p>_________________________________ Supervisor(a)</p><br><p>_________________________________ Estagiário(a)</p>`, "a4", "Relatório final de estágio");
  }

  return { estagiarios: tela };
}
