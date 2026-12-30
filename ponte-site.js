// Ponte com o site "Agendamento VetPlus" (projeto Firebase SEPARADO). O VetControl entra lá com uma conta técnica ("ponte"),
// lê os pedidos em tempo real e, ao CONFIRMAR, copia tutor, animal e horário para o banco do VetControl (agenda + pré-cadastro).
// Dados do cliente só passam para cá quando a equipe confirma. Configuração (chaves públicas do site + conta ponte) em `ponteSite/config`.
const V = "10.12.2";
const SERV = { micro: "Microchip", vac: "Protocolo vacinal", clin: "Clínico geral", ret: "Retorno clínico", perio: "Periodontal", castra: "Castração", preop: "Pré-operatória", onco: "Consulta oncológica", geri: "Geriatria", reto: "Retorno oncológico / especialista", rx: "Raio-X", us: "Ultrassom", volante: "Especialista volante", exame_externo: "Exame externo" };
const SALA = { sala1: "Consultório 1", sala2: "Consultório 2", sala3: "Consultório 3", coleta: "Sala de coleta", sala4: "Sala de imagem" };
export function iniciarPonte(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, hoje, render, soDig, cpfValido, podeConfigurar } = c;
  const { doc, getDoc, setDoc, getDocs, addDoc, updateDoc, collection, query, where, serverTimestamp } = fb;
  let M = null, sdb = null, sauth = null, cfg = null, pedidos = [], unsub = null, estado = "", aba = "pendente";
  const br = (d) => (d ? d.split("-").reverse().join("/") : "—");
  const norm = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const servTxt = (p) => (p.servicos || []).map((s) => SERV[s] || s).join(", ") || "—";

  async function conectar(v) {
    const s = await getDoc(doc(db, "ponteSite", "config")); cfg = s.exists() ? s.data() : null;
    if (!cfg || !cfg.projectId || !cfg.email) return false;
    if (!M) {
      const [a, au, fs] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)]);
      M = { a, au, fs };
    }
    const conf = { apiKey: cfg.apiKey, authDomain: `${cfg.projectId}.firebaseapp.com`, projectId: cfg.projectId, storageBucket: `${cfg.projectId}.firebasestorage.app`, messagingSenderId: cfg.messagingSenderId || "", appId: cfg.appId || "" };
    const app = M.a.getApps().find((x) => x.name === "site") || M.a.initializeApp(conf, "site");
    sauth = M.au.getAuth(app); sdb = M.fs.getFirestore(app);
    if (!sauth.currentUser) await M.au.signInWithEmailAndPassword(sauth, cfg.email, cfg.senha);
    return true;
  }
  function ouvir(v) {
    if (unsub) unsub();
    unsub = M.fs.onSnapshot(M.fs.collection(sdb, "pedidos"), (snap) => { pedidos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.criadoEm?.seconds || 0) - (a.criadoEm?.seconds || 0)); estado = "ok"; if (location.hash.startsWith("#pedidos-site")) desenhar(v); },
      (e) => { estado = "erro:" + e.message; if (location.hash.startsWith("#pedidos-site")) desenhar(v); });
  }
  function modalConfig() {
    abrirModal("⚙ Ponte com o site (Agendamento VetPlus)", `<p class="muted small">Dados do projeto <b>agendamento-vetplus</b> (Firebase → Configurações do projeto → Seus apps) e da conta técnica criada em Authentication. Só o Chefe altera.</p>
      <label>apiKey<input name="apiKey" required value="${esc(cfg?.apiKey || "")}"></label>
      <label>projectId<input name="projectId" required value="${esc(cfg?.projectId || "agendamento-vetplus")}"></label>
      <label>appId<input name="appId" value="${esc(cfg?.appId || "")}"></label>
      <label>messagingSenderId<input name="messagingSenderId" value="${esc(cfg?.messagingSenderId || "")}"></label>
      <label>E-mail da conta ponte<input name="email" type="email" required value="${esc(cfg?.email || "")}"></label>
      <label>Senha da conta ponte<input name="senha" type="password" required value="${esc(cfg?.senha || "")}"></label>
      <p class="muted small">A conta ponte só mexe em pedidos, reservas e horários do site. A senha fica guardada no VetControl, visível só para quem está logado na equipe.</p>`,
      async (f) => { await setDoc(doc(db, "ponteSite", "config"), { apiKey: f.apiKey.trim(), projectId: f.projectId.trim(), appId: (f.appId || "").trim(), messagingSenderId: (f.messagingSenderId || "").trim(), email: f.email.trim(), senha: f.senha, atualizadoPor: eu()?.nome || "", atualizadoEm: serverTimestamp() });
        if (unsub) { unsub(); unsub = null; } if (sauth) { try { await M.au.signOut(sauth); } catch (e) { /* segue */ } } estado = ""; toast("Salvo. Abrindo a conexão…"); }, "Salvar");
  }
  const dados = (p) => p.tutor || {};
  function card(p) {
    const t = dados(p), h = p.horario, sala = p.pedidoDeSala, hojeIso = hoje();
    const quando = h ? `<b>${br(h.data)}</b> às <b>${esc(h.inicio)}</b> (${h.duracao} min) · ${esc(SALA[h.sala] || h.sala || "")}` : sala ? `Pedido de sala — opções: ${(sala.opcoes || []).map((o) => esc(typeof o === "string" ? o : JSON.stringify(o))).join(" · ") || (sala.qualquer ? "qualquer horário" : "—")}` : "Exame externo / outro pedido";
    const pets = (p.pacientes || []).map((x) => `${esc(x.nome || "?")} <span class="muted small">(${esc(x.especie || "")}${x.raca ? ", " + esc(x.raca) : ""}${x.peso ? ", " + esc(x.peso) + " kg" : ""}${x.novo ? ", novo" : ""})</span>`).join("; ");
    const mesmoDia = h && h.data === hojeIso && p.status === "pendente";
    return `<div class="req-card"><div class="barra"><span>${quando}</span><span class="tag${p.status === "pendente" ? " alerta" : ""}">${esc(p.status || "")}</span></div>
      ${mesmoDia ? `<p style="color:#b42318;font-weight:700">⚠ Pedido para HOJE: confirme com a recepção antes de aceitar.</p>` : ""}
      <p><b>Serviço:</b> ${esc(servTxt(p))} · <b>Plano:</b> ${esc(p.plano || "particular")}</p>
      <p><b>Tutor:</b> ${esc(t.nome || "—")} · CPF ${esc(t.cpf || "—")} · ${esc(t.tel || "—")} ${p.clienteExistenteId ? '<span class="tag">cliente do site</span>' : '<span class="tag alerta">1ª vez</span>'}</p>
      <p><b>Paciente(s):</b> ${pets || "—"}</p>
      ${p.estimativa?.texto ? `<p class="muted small">Estimativa mostrada ao cliente: ${esc(p.estimativa.texto)}</p>` : ""}
      ${p.motivoRecusa ? `<p class="muted small">Motivo: ${esc(p.motivoRecusa)}</p>` : ""}
      ${p.status === "pendente" ? `<div class="acoes-linha"><button class="btn primary small" data-conf="${p.id}">✅ Confirmar</button> <button class="btn small" data-rec="${p.id}">✖ Recusar</button></div>` : `<p class="muted small">${esc(p.confirmadoPor || "")}</p>`}</div>`;
  }
  function desenhar(v) {
    const L = (s) => pedidos.filter((p) => (p.status || "pendente") === s);
    const lista = L(aba).slice(0, aba === "pendente" ? 200 : 40);
    v.innerHTML = `<div class="barra"><h2>📥 Pedidos do site (Agendamento VetPlus)</h2><span>${podeConfigurar() ? `<button class="btn" id="ptCfg">⚙ Configurar ponte</button>` : ""}</span></div>
      <p class="muted small">Conectado como ${esc(sauth?.currentUser?.email || "—")} · ${pedidos.length} pedido(s) lido(s) do site · UID ${esc(sauth?.currentUser?.uid || "—")}.${estado.startsWith("erro") ? ` <b style="color:#b42318">ERRO ao ler: ${esc(estado.slice(5))}</b>` : ""} Pedidos feitos pelo cliente no site. Ao confirmar, o horário entra na Agenda de consultas e o tutor/animal entram em Pré-cadastrados. Quem confirmar não precisa abrir o Firebase.</p>
      <div class="tabs">${[["pendente", "Pendentes"], ["confirmado", "Confirmados"], ["recusado", "Recusados"]].map(([k, n]) => `<button class="${aba === k ? "ativo" : ""}" data-ab="${k}">${n} (${L(k).length})</button>`).join("")}</div>
      ${lista.map((p)=>{ try { return card(p); } catch (e) { return `<div class="req-card"><p class="aviso">Pedido ${esc(p.id)}: não consegui mostrar (${esc(e.message)})</p></div>`; } }).join("") || `<p class="muted">Nenhum pedido ${aba === "pendente" ? "pendente" : "aqui"}.</p>`}`;
    if ($("#ptCfg")) $("#ptCfg").onclick = modalConfig;
    v.querySelectorAll("[data-ab]").forEach((b) => (b.onclick = () => { aba = b.dataset.ab; desenhar(v); }));
    v.querySelectorAll("[data-conf]").forEach((b) => (b.onclick = () => modalConfirmar(pedidos.find((x) => x.id === b.dataset.conf))));
    v.querySelectorAll("[data-rec]").forEach((b) => (b.onclick = () => recusar(pedidos.find((x) => x.id === b.dataset.rec))));
  }
  async function garantirCadastro(p) {
    const t = dados(p), cpf = soDig(t.cpf), ids = [];
    if (cpfValido(cpf)) await setDoc(doc(db, "tutores", cpf), { cpf, nome: (t.nome || "").trim(), telefone: t.tel || "", whatsapp: t.tel || "", email: t.email || "", endereco: t.end || "", origemSite: true }, { merge: true });
    const existentes = cpfValido(cpf) ? (await getDocs(query(collection(db, "pets"), where("tutorCpf", "==", cpf)))).docs.map((d) => ({ id: d.id, ...d.data() })) : [];
    for (const x of p.pacientes || []) {
      const ja = existentes.find((e) => norm(e.nome) === norm(x.nome));
      if (ja) { ids.push(ja.id); continue; }
      const r = await addDoc(collection(db, "pets"), { nome: (x.nome || "").trim(), especie: x.especie || "", raca: x.raca || "", peso: x.peso || "", nascimento: x.nasc || "", temperamentoSite: x.temp || "", tutorNome: (t.nome || "").trim(), tutorCpf: cpf, telefone: t.tel || "", whatsapp: t.tel || "", tutorUid: "", ativo: true, precadastro: true, origemSite: true, criadoEm: serverTimestamp() });
      ids.push(r.id);
    }
    return ids;
  }
  function modalConfirmar(p) {
    if (!p) return; const h = p.horario || {}, pedSala = !!p.pedidoDeSala;
    abrirModal(pedSala ? "Confirmar pedido de sala" : "Confirmar agendamento", `${pedSala ? `<p class="muted small">Opções do cliente: ${(p.pedidoDeSala.opcoes || []).map((o) => esc(typeof o === "string" ? o : JSON.stringify(o))).join(" · ") || "qualquer horário"}. Escolha o dia, o horário e quem atende.</p>` : ""}
      <div class="duas"><label>Data<input type="date" name="data" required value="${esc(h.data || "")}"></label><label>Hora<input type="time" name="hora" required value="${esc(h.inicio || "")}"></label></div>
      <div class="duas"><label>Duração (min)<input type="number" name="dur" min="5" step="5" required value="${esc(h.duracao || 30)}"></label><label>Sala<input name="sala" value="${esc(SALA[h.sala] || (pedSala ? "Consultório 3" : ""))}"></label></div>
      <label>Profissional<input name="profissional" required value="${h.sala === "sala1" ? "Dr. Hernani Bezerra" : ""}" placeholder="quem vai atender"></label>
      <p class="muted small">Serviço: ${esc(servTxt(p))}. Ao confirmar, o tutor e o animal entram em <b>Pré-cadastrados</b> (se ainda não existirem).</p>`,
      async (f) => {
        const ids = await garantirCadastro(p), t = dados(p), nomes = (p.pacientes || []).map((x) => x.nome).join(" + ");
        await addDoc(collection(db, "agendaAtend"), { tipo: "Atendimento", data: f.data, hora: f.hora, dur: Number(f.dur) || 30, status: "Agendado", profissional: f.profissional.trim(), sala: (f.sala || "").trim(), pet: nomes, tutor: t.nome || "", telefone: t.tel || "", procedimento: servTxt(p), obs: `Pedido do site · plano ${p.plano || "particular"}${p.estimativa?.texto ? " · estimativa: " + p.estimativa.texto : ""}`, pedidoSiteId: p.id, petIds: ids, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() });
        await M.fs.updateDoc(M.fs.doc(sdb, "pedidos", p.id), { status: "confirmado", confirmadoPor: eu()?.nome || "", atualizadoEm: M.fs.serverTimestamp() });
        toast("Confirmado e colocado na agenda."); render();
      }, "Confirmar");
  }
  async function recusar(p) {
    if (!p) return; const motivo = prompt("Motivo (opcional). O horário volta a ficar livre no site:", ""); if (motivo === null) return;
    try {
      const b = M.fs.writeBatch(sdb);
      (p.reservaIds || []).forEach((id) => b.delete(M.fs.doc(sdb, "reservas", id)));
      b.update(M.fs.doc(sdb, "pedidos", p.id), { status: "recusado", motivoRecusa: motivo, confirmadoPor: eu()?.nome || "", atualizadoEm: M.fs.serverTimestamp() });
      await b.commit(); toast("Pedido recusado e horário liberado."); render();
    } catch (e) { toast("Erro: " + e.message); }
  }
  async function tela(v) {
    v.innerHTML = `<p class="muted">Conectando ao site…</p>`;
    try {
      const ok = await conectar(v);
      if (!ok) { v.innerHTML = `<div class="barra"><h2>📥 Pedidos do site</h2></div><p class="aviso">A ponte com o site ainda não foi configurada.</p>${podeConfigurar() ? `<button class="btn primary" id="ptCfg">⚙ Configurar ponte</button>` : `<p class="muted">Peça ao Chefe para configurar.</p>`}`; if ($("#ptCfg")) $("#ptCfg").onclick = modalConfig; return; }
      if (!unsub) ouvir(v); else desenhar(v);
      if (estado.startsWith("erro")) v.insertAdjacentHTML("afterbegin", `<p class="aviso">Não consegui ler os pedidos: ${esc(estado.slice(5))}</p>`);
    } catch (e) {
      const msg = /invalid-credential|wrong-password|user-not-found|invalid-login/.test(e.code || e.message) ? "E-mail ou senha da conta ponte não conferem." : e.message;
      v.innerHTML = `<div class="barra"><h2>📥 Pedidos do site</h2></div><p class="aviso">Não consegui entrar no site: ${esc(msg)}</p>${podeConfigurar() ? `<button class="btn" id="ptCfg">⚙ Configurar ponte</button>` : ""}`; if ($("#ptCfg")) $("#ptCfg").onclick = modalConfig;
    }
  }
  async function pendentes() {
    try {
      if (!sdb || !sauth?.currentUser) { const ok = await conectar(); if (!ok) return []; }
      const snap = await M.fs.getDocs(M.fs.collection(sdb, "pedidos"));
      pedidos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return pedidos.filter((p) => (p.status || "pendente") === "pendente");
    } catch (e) { return []; }
  }
  return { telas: { "pedidos-site": tela }, abrirConfig: modalConfig, pendentes, confirmar: modalConfirmar, recusar, salaNome: (p) => SALA[p.horario?.sala] || "", servico: servTxt };
}
