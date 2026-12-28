// Quimioterapia e Imunoterapia: LÊ (só leitura) pacientes e sessões do sistema OnkoVet (outro projeto Firebase).
// Nada do OnkoVet é copiado para o banco do VetControl: os dados são lidos na hora e ficam só na tela.
// Quem entra precisa ter o mesmo e-mail Google cadastrado na equipe do OnkoVet (Admin > Equipe). Não muda regra nenhuma.
const V = "10.12.2";
const CFG = {
  apiKey: "AIzaSyAepqVZhC5KXzhbHI9UpnJ4ZJCggiqmqc4",
  authDomain: "onkovet---dr-hernani-bezerra.firebaseapp.com",
  projectId: "onkovet---dr-hernani-bezerra",
  storageBucket: "onkovet---dr-hernani-bezerra.firebasestorage.app",
  messagingSenderId: "262424688516",
  appId: "1:262424688516:web:a04de633402f0a9fc28fd1"
};
export function iniciarOnko(c) {
  const { $, esc, toast, hoje, render } = c;
  let M = null, auth = null, fdb = null, user = null, dados = null, erro = "", carregando = false;
  let vis = "sessoes", faixa = "7", busca = "";
  const dia = (d) => (d || "").slice(0, 10);
  const br = (d) => (d ? d.split("-").reverse().join("/") : "—");
  const dsem = (d) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(d + "T12:00:00").getDay()];
  const somaDias = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const fora = (p) => p.status === "obito" || p.status === "abandono" || p.archived;

  async function pronto() {
    if (M) return;
    const [a, au, fs] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)]);
    M = { au, fs };
    const app = a.getApps().find((x) => x.name === "onkovet") || a.initializeApp(CFG, "onkovet");
    auth = au.getAuth(app); fdb = fs.getFirestore(app);
    await new Promise((ok) => au.onAuthStateChanged(auth, (u) => { user = u; ok(); }));
  }
  async function carregar() {
    carregando = true; erro = "";
    try {
      const [p, s] = await Promise.all([M.fs.getDocs(M.fs.collection(fdb, "patients")), M.fs.getDocs(M.fs.collection(fdb, "sessions"))]);
      dados = { pacientes: p.docs.map((d) => ({ id: d.id, ...d.data() })), sessoes: s.docs.map((d) => ({ id: d.id, ...d.data() })), em: new Date() };
    } catch (e) { dados = null; erro = /permission/i.test(e.message) ? "Este e-mail Google não está na equipe do OnkoVet. Peça para incluir em OnkoVet → Admin → Equipe." : e.message; }
    carregando = false;
  }
  async function entrar() {
    try { await M.au.signInWithPopup(auth, new M.au.GoogleAuthProvider()); } catch (e) { if (e.code !== "auth/popup-closed-by-user") toast("Não entrou: " + e.message); return; }
    user = auth.currentUser; await carregar(); render();
  }

  async function tela(v) {
    v.innerHTML = `<p class="muted">Conectando ao OnkoVet…</p>`;
    try { await pronto(); } catch (e) { v.innerHTML = `<p class="muted">Não consegui conectar: ${esc(e.message)}</p>`; return; }
    if (!user) {
      v.innerHTML = `<div class="barra"><h2>💊 Quimioterapia e Imunoterapia</h2></div>
        <p class="muted">As sessões vêm direto do <b>OnkoVet</b>, só para consulta (nada é copiado nem alterado lá). Entre com o e-mail Google que você usa no OnkoVet.</p>
        <button class="btn" id="onLogin">Entrar com Google (OnkoVet)</button>`;
      $("#onLogin").onclick = entrar; return;
    }
    if (!dados && !carregando && !erro) { v.innerHTML = `<p class="muted">Lendo sessões do OnkoVet…</p>`; await carregar(); }
    if (erro || !dados) {
      v.innerHTML = `<div class="barra"><h2>💊 Quimioterapia e Imunoterapia</h2></div><p class="aviso">${esc(erro || "Sem dados.")}</p><button class="btn" id="onTent">Tentar de novo</button> <button class="btn sec" id="onSai">Trocar de conta Google</button>`;
      $("#onTent").onclick = async () => { erro = ""; dados = null; render(); };
      $("#onSai").onclick = async () => { await M.au.signOut(auth); user = null; dados = null; erro = ""; render(); };
      return;
    }
    const t = hoje(), pac = Object.fromEntries(dados.pacientes.map((p) => [p.id, p]));
    const ativos = dados.pacientes.filter((p) => !fora(p) && p.status !== "concluido" && p.status !== "remissao");
    const pend = dados.sessoes.filter((s) => s.status === "agendado" && s.plannedDate && pac[s.patientId] && !fora(pac[s.patientId])).sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
    const limite = faixa === "atr" ? null : faixa === "todas" ? "9999-12-31" : somaDias(t, Number(faixa));
    const nb = busca.toLowerCase();
    const lista = pend.filter((s) => (faixa === "atr" ? s.plannedDate < t : s.plannedDate >= t && s.plannedDate <= limite)).filter((s) => { const p = pac[s.patientId]; return !nb || ((p.name || "") + " " + (p.tutor || "")).toLowerCase().includes(nb); });
    const nAtr = pend.filter((s) => s.plannedDate < t).length;
    const faixas = [["atr", `Atrasadas (${nAtr})`], ["0", "Hoje"], ["3", "3 dias"], ["7", "7 dias"], ["30", "30 dias"], ["todas", "Todas"]];
    const cabec = `<div class="barra"><h2>💊 Quimioterapia e Imunoterapia</h2><input id="onB" placeholder="🔎 Paciente ou tutor" value="${esc(busca)}"><button class="btn sec" id="onAtu">↻ Atualizar</button></div>
      <p class="muted small">Dados do OnkoVet lidos em ${dados.em.toLocaleString("pt-BR")} (${esc(user.email)}). Só leitura: para alterar uma sessão, use o OnkoVet. <a href="#" id="onSai">trocar conta</a></p>
      <div class="tabs"><button class="${vis === "sessoes" ? "ativo" : ""}" data-vis="sessoes">📅 Próximas sessões</button><button class="${vis === "pacientes" ? "ativo" : ""}" data-vis="pacientes">🐾 Pacientes em tratamento (${ativos.length})</button></div>`;
    let corpo = "";
    if (vis === "sessoes") {
      corpo = `<div class="tabs">${faixas.map(([k, n]) => `<button class="${faixa === k ? "ativo" : ""}" data-fx="${k}">${n}</button>`).join("")}</div>
      <table><thead><tr><th>Data</th><th>Paciente</th><th>Tutor</th><th>Protocolo</th><th>Sessão</th><th>Medicamentos</th></tr></thead><tbody>${lista.map((s) => { const p = pac[s.patientId]; const dr = (s.drugs || []).map((d) => d.name).filter(Boolean).join(", ");
        return `<tr${s.plannedDate < t ? ' style="background:#fdecec"' : s.plannedDate === t ? ' style="background:#e8f3ff"' : ""}><td><b>${br(s.plannedDate)}</b> <span class="muted small">${dsem(s.plannedDate)}</span></td><td>${esc(p.name || "")}</td><td>${esc(p.tutor || "—")}</td><td>${esc(s.protocolName || "—")}</td><td>${esc(s.stepLabel || "")}</td><td>${esc(dr || "—")}</td></tr>`; }).join("") || `<tr><td colspan="6" class="muted">Nenhuma sessão nesta faixa.</td></tr>`}</tbody></table>`;
    } else {
      const cards = ativos.filter((p) => !nb || ((p.name || "") + " " + (p.tutor || "")).toLowerCase().includes(nb)).map((p) => {
        const ss = dados.sessoes.filter((s) => s.patientId === p.id && s.status !== "pausado"), feitas = ss.filter((s) => s.status === "realizado").length;
        const prox = pend.filter((s) => s.patientId === p.id).slice(0, 3), ult = ss.filter((s) => s.status === "realizado").sort((a, b) => b.plannedDate.localeCompare(a.plannedDate))[0];
        return { p, feitas, total: ss.length, prox, ult };
      }).sort((a, b) => (a.prox[0]?.plannedDate || "9999").localeCompare(b.prox[0]?.plannedDate || "9999"));
      corpo = `<table><thead><tr><th>Paciente</th><th>Tutor</th><th>Protocolo atual</th><th>Feitas</th><th>Última</th><th>Próximas sessões</th></tr></thead><tbody>${cards.map(({ p, feitas, total, prox, ult }) => `<tr><td><b>${esc(p.name || "")}</b> <span class="muted small">${esc(p.species === "gato" ? "gato" : "cão")}</span></td><td>${esc(p.tutor || "—")}</td><td>${esc(p.currentProtocolName || "—")}</td><td>${feitas}/${total}</td><td>${ult ? br(ult.plannedDate) : "—"}</td><td>${prox.map((s) => `<div class="${s.plannedDate < t ? "tag-atr" : ""}">${br(s.plannedDate)} <span class="muted small">${dsem(s.plannedDate)} · ${esc(s.stepLabel || "")}</span></div>`).join("") || '<span class="muted">sem sessão agendada</span>'}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nenhum paciente.</td></tr>`}</tbody></table>`;
    }
    v.innerHTML = cabec + corpo;
    $("#onB").oninput = (e) => { busca = e.target.value; const pos = busca.length; tela(v).then(() => { const i = $("#onB"); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }); };
    $("#onAtu").onclick = () => { dados = null; render(); };
    $("#onSai").onclick = async (e) => { e.preventDefault(); await M.au.signOut(auth); user = null; dados = null; render(); };
    v.querySelectorAll("[data-vis]").forEach((b) => (b.onclick = () => { vis = b.dataset.vis; tela(v); }));
    v.querySelectorAll("[data-fx]").forEach((b) => (b.onclick = () => { faixa = b.dataset.fx; tela(v); }));
  }
  return { telas: { "onko-sessoes": tela } };
}
