import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, limit, setDoc, addDoc, updateDoc, deleteDoc, query, where, orderBy, runTransaction, writeBatch, serverTimestamp, Timestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { cartaoHtml, CARTAO_CSS, rotulo } from "./cartao.js";
import { protocolosDaEspecie, escolhasPadrao, montarCronograma, TIPOS_NOTIFICACAO, sessoes, somaDias, lembreteDevido, textoGrupo, reguaDe } from "./vacinas-protocolos.js";
import { MODELOS_LAUDO, CATEGORIAS_LAUDO } from "./modelos-laudo.js";
import { iniciarTime } from "./time.js";
import { CATALOGO_BASE } from "./catalogo-base.js";
import { slugId, lerCatalogo, prazoDe, tubosPorLab, tipoOutro, COR_TUBO } from "./solic-util.js";
import { iniciarEntrevista } from "./entrevista.js";
import { iniciarReunioes } from "./reunioes.js";
import { iniciarEstagiarios } from "./estagiarios.js";
import { iniciarDocs } from "./documentacao.js";
import { NOTAS_EXAMES } from "./notas-exames.js";
import { iniciarFornCat } from "./fornecedores-cat.js";
import { iniciarBanco } from "./banco-servicos.js";
import { iniciarTokens } from "./tokens.js";
import { iniciarPonte } from "./ponte-site.js";
import { iniciarMaquininhas, textoPagamento } from "./maquininhas.js";
import { iniciarAgendaAtend } from "./agenda-atend.js";
import { iniciarPerfil } from "./perfil-colab.js";
import { CARGOS, CRITERIOS_AVALIACAO } from "./firebase-config.js";
import { PROCEDIMENTOS_MANUAL } from "./procedimentos-manual.js";
import { REGRAS_RECEBIMENTO } from "./firebase-config.js";
import { GRUPOS_MERCADO } from "./equivalencias-mercado.js";
import { lerPlanilhaClinica, COLUNAS_MODELO, COLUNAS_SALAS, NOME_ABA } from "./importar-planilha.js";
import { resolverCombinacoes } from "./busca-exames.js";
import { montarBusca } from "./busca-catalogo.js";
import { IMAGEM_TABELA, LAB_VETPLUS } from "./servicos-tabela.js";
import { chave } from "./busca-catalogo.js";
import { PRAZOS_LAUDO, EXECUTORES_IMAGEM, PROFISSIONAIS_IMAGEM, EXAMES_IMAGEM, EMAIL_ATENDIMENTO, LABS_PLANO } from "./firebase-config.js";
import { firebaseConfig, MASTER_EMAIL, DISTRIBUIDORAS, MEDIDAS, SALAS, DIAS_ALERTA_VALIDADE, EXAMES, STATUS_EXAME, STATUS_REPOSICAO, INV_CATEGORIAS, INV_LOCAIS, INV_ESTADO, LABORATORIOS, CONVENIOS, ORIGENS, CLINICA, DIAS_SEM_USO, VACINAS, VACINAS_COMERCIAIS, DIAS_A_VENCER, DOMINIO_TUTOR, TIPOS_AMBULATORIO, TABELAS_PRECO, CATEGORIAS_SERVICO, VALIDADE_ORCAMENTO_DIAS, CATALOGO_INICIAL, GEMINI_API_KEY, GEMINI_MODEL, DIAS_ANALISE, DIAS_COBERTURA_MINIMO, DIAS_COBERTURA_IDEAL, GOOGLE_CSE_KEY, GOOGLE_CSE_CX, QUIMIOTERAPICOS } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (s) => document.querySelector(s);

let usuario = null;      // {uid, nome, email, role}
let produtos = [];       // cache
let pedidoAtual = {};    // produtoId -> qtd (tela de pedido)
let pedidoAberto = {};   // pedido acumulado e compartilhado pela equipe (config/pedidoAberto)

/* ================= UTILITÁRIOS ================= */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
// Regra da clínica: validade 01/03 vale até o último dia de março. Depois disso -> limbo.
const fimMes = (iso) => { if (!iso) return ""; const [y, m] = iso.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const vencido = (iso) => !!iso && fimMes(iso) < hoje();
const fmtData = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const total = (lotes = []) => lotes.reduce((s, l) => s + Number(l.qtd || 0), 0);
const proxValidade = (lotes = []) => lotes.filter((l) => l.qtd > 0).map((l) => l.validade).sort()[0];
const nomeSala = (id) => SALAS.find((s) => s.id === id)?.nome || id;
const isMaster = () => usuario?.role === "master" || usuario?.cargo === "proprietario"; // CEO (proprietário) = nível máximo, mexe em tudo
// Níveis: Chefe (master) 100 · Proprietário 90 · Gerente (RH) 80 · Auxiliar administrativo 60 · demais 10
const nivelDe = (u) => (u?.role === "master" || u?.cargo === "proprietario" ? 100 : { gerente: 80, auxadm: 60 }[u?.cargo] || 10);
const podeUsuarios = () => nivelDe(usuario) >= 60;
const podeConfirmar = () => ["master", "estoquista"].includes(usuario?.role) || ["gerente", "auxadm", "proprietario"].includes(usuario?.cargo); // gerente também cuida do estoque
const podeGerente = () => isMaster() || usuario?.cargo === "gerente";
const fotoSrc = (p) => p.foto || p.fotoUrl || "";
const fotoTag = (p) => fotoSrc(p) ? `<img class="foto" ${p.id ? `data-pid="${p.id}" title="Clique para trocar a foto"` : ""} src="${esc(fotoSrc(p))}" loading="lazy" onerror="this.replaceWith(document.createElement('div'));">` : `<div class="foto" ${p.id ? `data-pid="${p.id}" title="Clique para escolher uma foto"` : ""}></div>`;
const googleImg = (q) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`;

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); setTimeout(() => t.classList.add("hidden"), 3000); }

function addLote(lotes = [], qtd, validade) {
  const l = lotes.map((x) => ({ ...x }));
  const e = l.find((x) => x.validade === validade);
  if (e) e.qtd = Number(e.qtd) + Number(qtd); else l.push({ qtd: Number(qtd), validade });
  return l.sort((a, b) => a.validade.localeCompare(b.validade));
}
// Retira pela regra "primeiro que vence, primeiro que sai" (FEFO)
function retirarFEFO(lotes = [], qtd) {
  let resta = Number(qtd); const retirados = [];
  const l = lotes.map((x) => ({ ...x })).sort((a, b) => a.validade.localeCompare(b.validade));
  for (const x of l) { if (resta <= 0) break; const t = Math.min(x.qtd, resta); if (t > 0) { x.qtd -= t; resta -= t; retirados.push({ qtd: t, validade: x.validade }); } }
  if (resta > 0) throw new Error(`Quantidade insuficiente (faltam ${resta}).`);
  return { lotes: l.filter((x) => x.qtd > 0), retirados };
}
function lotesHtml(lotes = []) {
  if (!lotes.length) return "";
  return `<div class="lotes">${lotes.map((l) => `<span class="${vencido(l.validade) ? "vencido" : ""}">${l.qtd} × ${fmtData(l.validade)}</span>`).join(" · ")}</div>`;
}
function statusEstoque(p) {
  const t = total(p.lotesEstoque), v = proxValidade(p.lotesEstoque);
  if (v && vencido(v)) return `<span class="tag critico">Vencido no estoque</span>`;
  if (t <= Number(p.minimo || 0)) return `<span class="tag critico">Abaixo do mínimo</span>`;
  if (v && v <= addDias(DIAS_ALERTA_VALIDADE)) return `<span class="tag alerta">Vence em breve</span>`;
  if (t < Number(p.ideal || 0)) return `<span class="tag alerta">Abaixo do ideal</span>`;
  return `<span class="tag ok">OK</span>`;
}
function statusSala(it) {
  if (it.avulso) { const q = Number(it.qtd || 0); if (q <= Number(it.critico || 0)) return `<span class="tag critico">Repor (crítico)</span>`; if (q < Number(it.ideal || 0)) return `<span class="tag alerta">Abaixo do ideal</span>`; return `<span class="tag ok">OK</span>`; }
  const t = total(it.lotes), v = proxValidade(it.lotes);
  if (v && vencido(v)) return `<span class="tag critico">Trocar (vencido)</span>`;
  if (t <= Number(it.critico || 0)) return `<span class="tag critico">Repor (crítico)</span>`;
  if (v && v <= addDias(DIAS_ALERTA_VALIDADE)) return `<span class="tag alerta">Vence em breve</span>`;
  if (t < Number(it.ideal || 0)) return `<span class="tag alerta">Abaixo do ideal</span>`;
  return `<span class="tag ok">OK</span>`;
}
async function log(mov) {
  await addDoc(collection(db, "movimentos"), { ...mov, usuarioUid: usuario.uid, usuarioNome: usuario.nome, data: serverTimestamp() });
}
async function carregarProdutos() {
  const s = await getDocs(query(collection(db, "produtos"), orderBy("nome")));
  produtos = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  return produtos;
}
// Reduz a foto para ~400px e guarda como texto (não precisa do Firebase Storage pago)
function comprimirFoto(file) {
  return new Promise((res, rej) => {
    const img = new Image(); const r = new FileReader();
    r.onload = () => { img.src = r.result; }; r.onerror = rej;
    img.onload = () => { const m = 400, k = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.75)); };
    r.readAsDataURL(file);
  });
}

/* ================= MODAL ================= */
function abrirModal(titulo, corpo, onSubmit, okTxt = "Salvar") {
  $("#modal").classList.remove("modal-cheio"); $("#modalTitulo").textContent = titulo; $("#modalCorpo").innerHTML = corpo; $("#modalErro").textContent = ""; $("#modalOk").textContent = okTxt;
  $("#modal").classList.remove("hidden");
  $("#modalForm").onsubmit = async (e) => {
    e.preventDefault(); $("#modalOk").disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(e.target)), e.target); fecharModal(); render(); }
    catch (err) { $("#modalErro").textContent = err.message; }
    finally { $("#modalOk").disabled = false; }
  };
}
function fecharModal() { $("#modal").classList.add("hidden"); $("#modal").classList.remove("modal-cheio"); }
$("#modalCancelar").onclick = fecharModal;
const opts = (arr, sel) => arr.map((o) => { const v = typeof o === "string" ? o : o.id, t = typeof o === "string" ? o : o.nome; return `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(t)}</option>`; }).join("");

const TIME = iniciarTime({ db, fb: { collection, doc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, opts, hoje, eu: () => usuario, isMaster: () => isMaster(), docImpressao: (...a) => docImpressao(...a), sha256: (t) => sha256(t), entrarComSenha: (e, s) => signInWithEmailAndPassword(auth, e, s), CRITERIOS: CRITERIOS_AVALIACAO, cltDe: (u) => !!CARGOS.find((x) => x.id === u.cargo)?.clt, CLINICA_NOME: CLINICA.nome });

const podeDocs = () => isMaster() || ["gerente", "auxadm"].includes(usuario?.cargo);
const podeEntrevista = () => isMaster() || usuario?.cargo === "gerente";
const ENTREVISTA = iniciarEntrevista({ db, fb: { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, orderBy, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, opts, eu: () => usuario, podeAcessar: () => podeEntrevista(), docImpressao: (...x) => docImpressao(...x), comprimirImagem: (...x) => comprimirImagem(...x), CLINICA_NOME: CLINICA.nome });
const DOCS = iniciarDocs({ db, fb: { collection, doc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, podeAcessar: () => podeDocs(), docImpressao: (...x) => docImpressao(...x), hoje, CLINICA_NOME: CLINICA.nome, cltDe: (u) => !!CARGOS.find((x) => x.id === u.cargo)?.clt, CARGOS, profissionais: () => carregarProfissionais(), telaEmpresa: (v) => TIME["time-clinica"](v) });
const ESTAGIARIOS = iniciarEstagiarios({ db, fb: { collection, doc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, podeAcessar: () => podeEntrevista(), docImpressao: (...x) => docImpressao(...x), hoje, CLINICA_NOME: CLINICA.nome });
const REUNIOES = iniciarReunioes({ db, fb: { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, podeAcessar: () => podeEntrevista(), docImpressao: (...x) => docImpressao(...x), hoje, CLINICA_NOME: CLINICA.nome });

const FORNCAT = iniciarFornCat({ produtos: () => produtos, clinica: CLINICA.nome, db, fb: { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, hoje, render: () => render(), norm: (t) => norm(t) });
const PERFIL = iniciarPerfil({ db, fb: { collection, doc, getDoc, getDocs, addDoc, updateDoc, setDoc, deleteDoc, query, where, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, hoje, podeAcessar: () => podeDocs(), podeRH: () => podeEntrevista(), docImpressao: (...x) => docImpressao(...x), CLINICA_NOME: CLINICA.nome, cltDe: (u) => !!CARGOS.find((x) => x.id === u.cargo)?.clt, CARGOS });
const AGATEND = iniciarAgendaAtend({ db, fb: { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, hoje, eu: () => usuario, render: () => render(), carregarPets: () => carregarPets(), carregarProfissionais: () => carregarProfissionais(), ponte: () => PONTE });
const PONTE = iniciarPonte({ db, fb: { doc, getDoc, setDoc, getDocs, addDoc, updateDoc, collection, query, where, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, hoje, render: () => render(), soDig: (t) => String(t || "").replace(/\D/g, ""), cpfValido: (c) => cpfValido(c), podeConfigurar: () => isMaster() });
const TOKENS = iniciarTokens({ db, fb: { collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, podeAcessar: () => podeEntrevista(), render: () => render() });
const MAQUIN = iniciarMaquininhas({ $, esc, toast: (t) => toast(t), abrirModal });
const BANCO = iniciarBanco({ db, fb: { collection, doc, getDocs, writeBatch, setDoc, deleteDoc }, $, esc, toast: (t) => toast(t), abrirModal, eu: () => usuario, render: () => render(), norm: (t) => norm(t), carregarXLSX: () => carregarXLSX() });

/* ================= AUTENTICAÇÃO ================= */
$("#loginForm").onsubmit = async (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  $("#loginErro").textContent = "Entrando…";
  try { await signInWithEmailAndPassword(auth, f.get("email").trim(), f.get("senha")); }
  catch (err) { $("#loginErro").textContent = erroLogin(err.code); console.error(err); }
};
$("#esqueci").onclick = async (e) => {
  e.preventDefault(); const em = $("#loginForm").email.value;
  if (!em) return ($("#loginErro").textContent = "Digite seu e-mail acima.");
  await sendPasswordResetEmail(auth, em).catch(() => {}); $("#loginErro").textContent = "Se o e-mail existir, enviamos um link.";
};
$("#sair").onclick = () => signOut(auth);
// Traduz os erros do Firebase para algo que a equipe entende
function erroLogin(code = "") {
  return ({
    "auth/invalid-credential": "E-mail ou senha incorretos (ou este usuário não existe no projeto vetcontrol-2026).",
    "auth/wrong-password": "Senha incorreta.", "auth/user-not-found": "Este e-mail não está cadastrado no Firebase (Authentication → Usuários).",
    "auth/invalid-email": "E-mail em formato inválido.", "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos ou redefina a senha.",
    "auth/user-disabled": "Este usuário está desativado no Firebase.",
    "auth/unauthorized-domain": "Este endereço não está autorizado. No Firebase: Authentication → Configurações → Domínios autorizados → adicionar omnivet.github.io.",
    "auth/operation-not-allowed": "O login por e-mail/senha não está ativado. No Firebase: Authentication → Método de login → E-mail/senha.",
    "auth/network-request-failed": "Sem conexão com o Firebase. Verifique a internet.",
    "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "A chave do Firebase no arquivo firebase-config.js está errada.",
    "permission-denied": "O Firebase bloqueou o acesso: as REGRAS de segurança não foram publicadas (Firestore Database → Regras → colar o firestore.rules → Publicar) ou o e-mail nelas está diferente.",
  })[code] || `Não foi possível entrar (código: ${code || "desconhecido"}).`;
}

onAuthStateChanged(auth, async (u) => {
  window.__vcPronto = true; $("#semConexao")?.classList.add("hidden");
  if (!u) { usuario = null; $("#app").classList.add("hidden"); $("#login").classList.remove("hidden"); return; }
  let snap;
  try {
    const ref = doc(db, "users", u.uid); snap = await getDoc(ref);
    if (!snap.exists() && u.email.toLowerCase() === MASTER_EMAIL.toLowerCase()) {
      await setDoc(ref, { nome: "Master", email: u.email, role: "master", ativo: true, criadoEm: serverTimestamp() });
      snap = await getDoc(ref);
    }
  } catch (err) {
    console.error(err); await signOut(auth);
    $("#loginErro").textContent = err.code === "failed-precondition" || /database.*not.*exist|NOT_FOUND/i.test(err.message)
      ? "O banco de dados ainda não foi criado. No Firebase: Firestore Database → Criar banco de dados." : erroLogin(err.code);
    return;
  }
  if (!snap.exists() || snap.data().ativo === false) {
    await signOut(auth);
    $("#loginErro").textContent = u.email.toLowerCase() === MASTER_EMAIL.toLowerCase() ? "Não foi possível criar o perfil master." : "Usuário sem acesso ao VetControl. Peça ao master para cadastrar você em ⚙️ Usuários.";
    return;
  }
  usuario = { uid: u.uid, ...snap.data() };
  $("#userNome").textContent = `${usuario.nome} (${usuario.role})`;
  document.querySelectorAll(".so-master").forEach((el) => el.classList.toggle("hidden", !isMaster()));
  $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
  if (!location.hash) location.hash = "#painel"; else render();
});

/* ================= ROTEADOR ================= */
window.addEventListener("hashchange", render);
// Setores do Início (quadrados grandes). abas: [rota, nome]
const SETORES = [
  { id: "solic", mod: "exames", n: "1.1", titulo: "Requisição de exames", icone: "🧪", abas: [["nova-solicitacao", "1.1.1 Criar requisição de exames"], ["exames-executar", "1.1.2 Esteira de requisição de exames"], ["exames-andamento", "1.1.3 Requisições aguardando laudos (laboratórios, LAB VETPLUS e médicos volantes)"], ["exames-concluidas", "1.1.4 Consulta de requisições realizadas"]] },
  { id: "busca", mod: "exames", n: "1.2", titulo: "Buscador de exames inteligente", icone: "💡", abas: [["busca-exames", "1.2 Buscador de exames inteligente (menor preço e combinações)"]] },
  { id: "hist-req", mod: "exames", n: "1.3", titulo: "Histórico de requisições", icone: "📅", abas: [["exames-historico", "1.3 Histórico de requisições (mês, com cores)"]] },
  { id: "laudos", mod: "exames", n: "1.4", titulo: "Laudos", icone: "📝", abas: [["laudos-pendentes", "1.4.1 Liberar laudos"], ["modelos", "1.4.2 Modelos de laudos"], ["laudos-liberados", "1.4.3 Consultar laudos liberados"]] },
  { id: "financeiro", mod: "financeiro", n: "8.1", titulo: "Histórico de pagamentos", icone: "💵", abas: [["planilha", "8.1 Histórico de pagamentos — exames laboratoriais"], ["prestadores", "8.1 Histórico de pagamentos — imagem e prestadores"], ["producao", "Produção por médico (semana)"], ["comparativo", "Comparativo com laboratório"], ["exportar-exames", "Exportar relatórios de pagamentos"]] },
  { id: "compras", mod: "estoque", n: "4", titulo: "Solicitação de compras", icone: "🛒", abas: [["solicitacoes", "Pedir algo ao estoquista"]] },
  { id: "forn-cat", mod: "estoque", n: "", titulo: "Fornecedores", icone: "🏷️", abas: [["forn-cat", "Fornecedores por categoria (preços e comparação)"]] },
  { id: "repasse", mod: "estoque", n: "", titulo: "Repasse ou venda", icone: "🤝", abas: [["repasses", "Empréstimos e vendas (pessoa ou empresa)"]] },
  { id: "relatorios", mod: "geral", n: "5", titulo: "Relatórios gerais", icone: "📈", gestao: true, abas: [["relatorios", "Gerador de relatórios"]] },
  { id: "estoque", mod: "estoque", n: "9", titulo: "Estoque", icone: "📦", abas: [["produtos", "9.1 Estoque geral"], ["validades", "Validades (vencendo / vencidos)"], ["limbo", "9.2 Limbo"], ["pedido", "9.3 Detalhes de pedido"], ["pendencias", "Pendências"], ["nfe", "Receber nota (XML)"], ["alertas", "Alertas"], ["equivalentes", "Medicamentos equivalentes"], ["cotacao", "Cotação"]] },
  { id: "reposicao", mod: "estoque", n: "", titulo: "Reposição por setor", icone: "🏥", abas: [["ficha", "Ficha da sala (quantidades, validades e ações)"], ["semanal", "Relatório semanal de reposição"]] },
  { id: "inventario", mod: "estoque", n: "", titulo: "Inventário (patrimônio)", icone: "🪑", abas: [["inventario", "Equipamentos e móveis"]] },
  { id: "config", mod: "geral", n: "", titulo: "Configurações", icone: "⚙️", master: true, abas: [["usuarios", "Usuários"], ["fornecedores", "Fornecedores"], ["profissionais", "Profissionais"], ["catalogo", "Catálogo de exames"]] },
  { id: "tokens", mod: "gestao", n: "", titulo: "Tokens (senhas)", icone: "🔐", entrevista: true, abas: [["tokens", "Tokens e senhas guardadas"]] },
  { id: "usuarios-gestao", mod: "geral", n: "", titulo: "Usuários e acessos", icone: "👥", usuarios: true, abas: [["usuarios", "Usuários"]] },
  // Módulos que vão virar um sistema próprio (continuam funcionando aqui enquanto isso)
  { id: "taxas", mod: "financeiro", n: "8.2", titulo: "Taxas de maquininha", icone: "💳", abas: [["taxas", "8.2 Maquininhas: regras, taxas, realizar venda e descontos"]] },
  { id: "agenda", mod: "crm", n: "7", titulo: "Agenda Geral - CRM", icone: "📅", abas: [["agenda-atend", "7.1 Agenda de consultas (semana, profissional e sala)"], ["pedidos-site", "Pedidos do site (agendamento do cliente)"], ["escala-prof", "Escala de profissionais (especialidade e dias)"], ["agenda", "7.2 Análise da agenda (atrasos, faltas e retornos)"], ["amb-paciente", "Programar atendimento (medicação, quimio, exames, mensagens do dia)"], ["cobranca-laudos", "Lembretes para profissionais (laudos atrasados)"], ["lembretes-forn", "Lembretes a fornecedores (certificados, notas…)"]], ocultas: ["relatorio-dia", "mensagens"] },
  { id: "tutores", mod: "crm", n: "", titulo: "Tutores e animais", icone: "👥", abas: [["tutores", "Cadastrados (tutores e animais)"], ["tutores-pre", "Pré-cadastrados (marcaram pelo site, a validar)"]] },
  { id: "vacinas", mod: "ambul", n: "6", titulo: "Vacinas", icone: "💉", abas: [["protocolos", "Pacientes e protocolos (aplicar)"], ["protocolos-cad", "Protocolos (criar e editar)"], ["vacinas", "Situação das vacinas"], ["vencimentos", "Vencimentos"], ["pets", "Pets e cartões"]] },
  { id: "quimio", mod: "ambul", n: "", titulo: "Quimioterapia e Imunoterapia", icone: "💊", abas: [["quimio", "Pacientes e próximas sessões"]] },
  { id: "ambulatorio", mod: "ambul", n: "", titulo: "Ambulatório", icone: "🩺", abas: [["ambulatorio", "Roteiro programado"]] },
  { id: "listagem", mod: "ambul", n: "", titulo: "Listagem de serviços", icone: "📋", abas: [["banco-servicos", "Listagem de serviços VetPlus (importar / exportar)"], ["servicos", "Tabela por peso e plano (antiga)"]] },
  { id: "orcamentos", mod: "ambul", n: "", titulo: "Orçamentos", icone: "💰", abas: [["orcamentos", "Histórico de orçamentos"], ["orcamento", "Novo orçamento"], ["pacotes", "Pacotes (o que cada procedimento engloba)"], ["roteiros", "Roteiros de explicação (áudio)"], ["docs-modelos", "TCLE e contratos"]] },
  { id: "time-agenda", mod: "time", n: "", titulo: "Agenda de atividades do time", icone: "📋", abas: [["time-agenda", "Agenda de atividades"]] },
  { id: "reunioes", mod: "time", n: "", titulo: "Reuniões", icone: "🤝", entrevista: true, abas: [["reunioes", "Reuniões, combinados e prazos"]] },
  { id: "estagiarios", mod: "time", n: "", titulo: "Relatórios do time — Estagiários", icone: "🎓", entrevista: true, abas: [["estagiarios", "Relatórios e histórico do estagiário"]] },
  { id: "time-notas", mod: "time", n: "", titulo: "Apontamentos do time", icone: "📝", entrevista: true, abas: [["time-notas", "Apontamentos por colaborador"]] },
  { id: "time-relatorios", mod: "time", n: "", titulo: "Relatórios e histórico do time", icone: "📑", abas: [["time-relatorios", "Relatórios, avaliações e assinaturas"]] },
  { id: "meu-perfil", mod: "time", n: "", titulo: "Meu perfil (RH)", icone: "🙋", abas: [["meu-perfil", "Meu perfil: documentos, prazos, atestados e presença"]] },
  { id: "docs", mod: "time", n: "", titulo: "Documentação", icone: "🗂️", docs: true, abas: [["docs", "Documentação"]], ocultas: ["docs-banco", "docs-colab", "docs-perfil", "docs-prest", "docs-empresa", "time-docs", "time-check", "time-clinica"] },
  { id: "time-presenca", mod: "time", n: "", titulo: "Presença do time", icone: "⏱", abas: [["time-presenca", "Registro e espelho de presença"]] },
  { id: "entrevista", mod: "time", n: "", titulo: "Entrevista e descrição de cargo", icone: "🗣️", entrevista: true, abas: [["entrevista", "Entrevistas por tipo de vaga (ficha com o nome do candidato)"], ["time-cargos", "Descrição de cargo (imprimir com o nome)"]] },
];
const MODULOS = [
  { id: "exames", titulo: "Módulo Exames", sub: "Requisição de exames, Buscador inteligente, Histórico de requisições e Laudos", icone: "🧪" },
  { id: "estoque", titulo: "Módulo Estoque e Compras", sub: "Estoque, Inventário, Compras e Reposição por setor", icone: "📦" },
  { id: "ambul", titulo: "Módulo Ambulatorial e Recepção", sub: "Vacinação, Ambulatorial e Orçamentos", icone: "🩺" },
  { id: "crm", titulo: "Módulo 7 · Agenda Geral - CRM", sub: "Agenda geral, mensagens aos clientes, lembretes e tutores", icone: "📅" },
  { id: "financeiro", titulo: "Módulo 8 · Financeiro", sub: "Histórico de pagamentos, produção por médico, comparativos e taxas de maquininha", icone: "💵" },
  { id: "time", titulo: "Módulo Nosso time", sub: "Agenda de atividades, relatórios/avaliações e presença", icone: "👥" },
  { id: "gestao", titulo: "Módulo Gestão", sub: "Tokens: senhas e acessos guardados (só Chefe e Gerente)", icone: "🗂️" },
  { id: "geral", titulo: "Geral", sub: "Relatórios gerais e configurações", icone: "⚙️" }
];
async function render() {
  if (!usuario) return;
  const rota = location.hash.slice(1).split("?")[0] || "painel";
  const sec = SETORES.find((x) => x.abas.some(([r]) => r === rota) || (x.ocultas || []).includes(rota));
  const ehCrm = sec?.mod === "crm"; $("#app").classList.toggle("crm-on", !!ehCrm);
  if (ehCrm) {
    const ICO = { tokens: "🔐", "pedidos-site": "📥", quimio: "💊", "tutores-pre": "📝", "escala-prof": "👩‍⚕️", "agenda-atend": "🗓️", agenda: "🔎", "amb-paciente": "💉", "relatorio-dia": "📋", mensagens: "💬", "cobranca-laudos": "🔔", "lembretes-forn": "🚚", tutores: "👥" };
    const itens = SETORES.filter((x) => x.mod === "crm").flatMap((x) => x.abas.map(([r, nm]) => [r, nm.replace(/^[\d.]+\s*/, "").replace(/\s*\(.*$/, "")]));
    $("#subnav").innerHTML = `<nav class="crm-lat"><a class="crm-voltar" href="#painel">← Início</a><div class="crm-tit">📅 Agenda Geral<br><span>CRM</span></div>
      ${itens.map(([r, nm]) => `<a href="#${r}" class="${r === rota ? "ativo" : ""}"><span>${ICO[r] || "•"}</span>${esc(nm)}</a>`).join("")}</nav>`;
  } else
  $("#subnav").innerHTML = sec ? `<div class="setor-titulo"><span>${sec.icone}</span> ${sec.n ? sec.n + " · " : ""}${esc(sec.titulo)}</div>
    <div class="setor-abas">${sec.abas.map(([r, n]) => `<a href="#${r}" class="${r === rota ? "ativo" : ""}">${n}</a>`).join("")}</div>` : "";
  atualizarBadge();
  const v = $("#view"); v.innerHTML = `<p class="muted">Carregando…</p>`;
  const telas = { "nova-solicitacao": telaNovaSolicitacao, validades: telaValidades, "exames-executar": (v) => telaEsteira(v, "executar"), "exames-andamento": (v) => telaEsteira(v, "andamento"), "exames-historico": (v) => telaEsteira(v, "historico"), "exames-concluidas": (v) => telaExames(v, "concluidas"), "busca-exames": telaBuscaExames, repasses: telaRepasses, "laudos-pendentes": telaLaudosPendentes, "laudos-liberados": telaLaudosLiberados, producao: telaProducao, "exportar-exames": (v) => telaRelatorios(v, "exames"),
    quimio: telaQuimio, ...TIME, ...ENTREVISTA, ...REUNIOES, ...ESTAGIARIOS, ...DOCS, ...PERFIL, ...FORNCAT, ...BANCO.telas, agenda: telaAgenda, "relatorio-dia": telaRelatorioDia, "cobranca-laudos": telaCobrancaLaudos, roteiros: telaRoteiros, "docs-modelos": telaDocsModelos, ...MAQUIN.telas, ...PONTE.telas, ...TOKENS.telas, ...AGATEND.telas, tutores: (v) => telaTutores(v, "completos"), "tutores-pre": (v) => telaTutores(v, "pre"), "protocolos-cad": telaProtoCad, equivalentes: telaEquivalentes, vencimentos: telaVencimentos, vacinas: telaVacinas, protocolos: telaProtocolos, mensagens: telaMensagens, pets: telaPets, ambulatorio: telaAmbulatorio, orcamento: telaOrcamento, orcamentos: telaOrcamentos, servicos: telaServicos, pacotes: telaPacotes, prestadores: (v) => telaPlanilha(v, "prest"), comparativo: telaComparativo, modelos: telaModelos, limbo: telaLimbo, pendencias: telaPendencias, planilha: telaPlanilha, catalogo: telaCatalogo, painel: telaPainel, alertas: telaAlertas, profissionais: telaProfissionais, cotacao: telaCotacao, inventario: telaInventario, nfe: telaNfe, solicitacoes: telaSolicitacoes, exames: telaExames, produtos: telaProdutos, salas: telaSalas, "amb-paciente": telaProgramar, ficha: telaFicha, semanal: telaSemanal, pedido: telaPedido, relatorios: telaRelatorios, fornecedores: telaFornecedores, usuarios: telaUsuarios };
  try { if (rota === "relatorios" && !podeGerente()) { v.innerHTML = `<p>Relatórios: somente Master e Gerente.</p>`; return; } await (telas[rota] || telaPainel)(v); } catch (e) { v.innerHTML = `<p class="erro">Erro: ${esc(e.message)}</p>`; console.error(e); }
  window.scrollTo(0, 0);
}

/* ================= ESTOQUE / PRODUTOS ================= */
async function telaProdutos(v) {
  await Promise.all([carregarProdutos(), carregarPedidoAberto(), carregarEquivalencias()]); await carregarSugestoes().catch((e) => console.warn("Sugestões indisponíveis:", e));
  v.innerHTML = `
  <div class="barra"><h2>Estoque central</h2>
    <input id="busca" placeholder="Buscar nome, princípio ativo, código…" />
    <select id="fCat"><option value="">Todas as distribuidoras</option>${opts(DISTRIBUIDORAS)}</select>
    ${podeConfirmar() ? `<button class="btn" id="btnVencidos">Mover vencidos ao limbo</button>` : ""}
    <button class="btn verde-claro" id="btnBaixarEst">⬇ Baixar estoque (Excel)</button><button class="btn verde-escuro" id="btnEnviarEst">📤 Enviar planilha de estoque</button>
    ${podeConfirmar() ? `<button class="btn" id="btnPlan">📥 Importar planilha</button>` : ""}${isMaster() ? `<button class="btn" id="btnImport">Colar lista</button>` : ""}
    ${podeConfirmar() ? `<button class="btn" id="btnFotos">🖼 Buscar fotos</button><button class="btn" id="btnSug" title="Aplica o mínimo e o ideal sugeridos nos produtos com histórico suficiente">📊 Aplicar sugestões</button>` : ""}
    <button class="btn verde" id="btnNovo">+ Novo produto</button></div>
  <p class="muted small">Contagem do <b>estoque central</b> apenas. As salas/setores e o limbo têm contagens próprias nas outras abas.</p>
  <div class="tabela-wrap"><table><thead><tr><th></th><th>Produto</th><th>Distribuidora</th><th>Medida</th><th>Tipo</th><th>No estoque / validade</th><th>Ideal</th><th>Mín.</th><th>Sugestão (últimos ${DIAS_ANALISE} dias)</th><th>Status</th><th>Ações</th></tr></thead><tbody id="tb"></tbody></table></div>`;
  const desenhar = () => {
    const b = $("#busca").value.toLowerCase(), c = $("#fCat").value;
    $("#tb").innerHTML = produtos.filter((p) => (!b || `${p.nome} ${p.marca || ""} ${p.principio || ""} ${p.codigo || ""} ${p.subcategoria || ""} ${textoEquiv(p)}`.toLowerCase().includes(b)) && (!c || p.categoria === c)).map((p) => `
      <tr><td>${fotoTag(p)}</td>
      <td><b>${esc(p.nome)}</b>${p.controlado ? ` <span class="tag critico">🔒 Controlado</span>` : ""}${p.naoComprar ? ` <span class="tag critico" title="${esc(p.naoComprarMotivo || "")}">🚫 Não comprar</span>` : ""}<div class="muted small">${esc([p.codigo, p.principio, p.marca, p.subcategoria].filter(Boolean).join(" · "))}</div>${p.naoComprar && p.naoComprarMotivo ? `<div class="small" style="color:var(--vermelho)">${esc(p.naoComprarMotivo)}</div>` : ""}${equivResumo(p)}</td>
      <td>${esc(p.categoria)}</td><td>${esc(p.medida)}</td>
      <td>${p.tipo === "consumo" ? `<span class="tag neutro">Setor (consumo)</span>` : `<span class="tag neutro">Estoque</span>`}</td>
      <td><b>${total(p.lotesEstoque)}</b>${lotesHtml(p.lotesEstoque)}</td>
      <td>${p.ideal ?? ""}</td><td>${p.minimo ?? ""}</td><td class="sug">${sugestaoHtml(p)}</td><td>${p.naoComprar ? `<span class="tag neutro">Não repor</span>` : statusEstoque(p)}</td>
      <td class="acoes-linha">
        <button class="btn small" data-a="entrada" data-id="${p.id}">+ Entrada</button>
        <button class="btn small" data-a="baixa" data-id="${p.id}">Retirar p/ setor</button>
        ${podeConfirmar() ? `<button class="btn small" data-a="limbo" data-id="${p.id}">Limbo</button>` : ""}
        ${p.naoComprar ? "" : `<button class="btn small" data-a="pedir" data-id="${p.id}">🛒 Incluir no pedido${pedidoAberto[p.id] ? ` <b>(${pedidoAberto[p.id]})</b>` : ""}</button>`}
        ${podeConfirmar() ? `<button class="btn small" data-a="editar" data-id="${p.id}">Editar</button>` : ""}
        ${isMaster() ? `<button class="btn small danger" data-a="excluir" data-id="${p.id}">Excluir</button>` : ""}
      </td></tr>`).join("") || `<tr><td colspan="11" class="muted">Nenhum produto.</td></tr>`;
  };
  desenhar(); $("#busca").oninput = desenhar; $("#fCat").onchange = desenhar;
  $("#btnNovo").onclick = () => modalProduto();
  $("#btnVencidos") && ($("#btnVencidos").onclick = moverVencidosLimbo);
  $("#btnImport") && ($("#btnImport").onclick = modalImportarProdutos);
  $("#btnPlan") && ($("#btnPlan").onclick = modalImportarPlanilhaClinica);
  $("#btnBaixarEst").onclick = baixarEstoqueXlsx; $("#btnEnviarEst").onclick = modalEnviarEstoque;
  $("#btnFotos") && ($("#btnFotos").onclick = modalBuscarFotos);
  $("#btnSug") && ($("#btnSug").onclick = aplicarSugestoesEmLote);
  $("#tb").onclick = (e) => {
    const eq = e.target.closest("[data-eq]"); if (eq) return verGrupoEquiv(eq.dataset.eq);
    const b = e.target.closest("button"); if (!b) return; const p = produtos.find((x) => x.id === b.dataset.id);
    ({ entrada: modalEntrada, baixa: modalBaixa, limbo: modalLimbo, editar: modalProduto, excluir: excluirProduto,
       pedir: modalIncluirPedido, aplicarSug: aplicarSugestao })[b.dataset.a](p);
  };
}

function modalProduto(p = {}) {
  abrirModal(p.id ? "Editar produto" : "Novo produto", `
    <div class="duas"><label>Foto (arquivo ou câmera)<input type="file" name="foto" accept="image/*" capture="environment"></label>
    <label>…ou link da imagem <a href="#" id="buscaFoto" class="small">🔎 Buscar foto no Google</a><input name="fotoUrl" id="fotoUrl" value="${esc(p.fotoUrl)}" placeholder="Cole aqui o endereço da imagem"></label></div>
    <img id="fotoPrev" class="foto ${fotoSrc(p) ? "" : "hidden"}" src="${esc(fotoSrc(p))}" style="width:80px;height:80px">
    ${p.fotoAuto ? `<p class="small muted">📷 Foto sugerida automaticamente: confira se é o produto certo (marca e apresentação).</p>` : ""}
    <label>Nome do produto<input name="nome" required value="${esc(p.nome)}" placeholder="Ex.: Cateter Nº 22 (Azul)"></label>
    <div class="duas">
      <label>Categoria (distribuidora)<select name="categoria">${opts(DISTRIBUIDORAS, p.categoria)}</select></label>
      <label>Medida<select name="medida">${opts(MEDIDAS, p.medida)}</select></label>
    </div>
    <label>Marca / apresentação (opcional)<input name="marca" value="${esc(p.marca)}"></label>
    <label>Tipo<select name="tipo">
      <option value="estoque" ${p.tipo !== "consumo" ? "selected" : ""}>Estoque — fica contado na sala após a baixa</option>
      <option value="consumo" ${p.tipo === "consumo" ? "selected" : ""}>Setor — considerado consumido ao dar baixa</option></select></label>
    <div class="duas">
      <label>Quantidade ideal no estoque<input type="number" min="0" name="ideal" required value="${p.ideal ?? ""}"></label>
      <label>Quantidade mínima<input type="number" min="0" name="minimo" required value="${p.minimo ?? ""}"></label>
    </div>
    <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="controlado" ${p.controlado ? "checked" : ""}> 🔒 Medicamento controlado (opioide / anestésico — Portaria 344): registrar no livro a cada retirada</label>
    <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="naoComprar" ${p.naoComprar ? "checked" : ""}> 🚫 Não comprar mais este produto</label>
    <label>Motivo (opcional)<input name="naoComprarMotivo" value="${esc(p.naoComprarMotivo)}" placeholder="Ex.: substituído pelo cateter da marca X"></label>
    ${p.id ? "" : `<div class="duas"><label>Qtd. inicial no estoque<input type="number" min="0" name="qtdInicial" value="0"></label>
      <label>Validade (obrigatória se qtd &gt; 0)<input type="date" name="valInicial"></label></div>`}`,
  async (f, form) => {
    const dados = { nome: f.nome.trim(), categoria: f.categoria, medida: f.medida, marca: f.marca.trim(), tipo: f.tipo, ideal: Number(f.ideal), minimo: Number(f.minimo),
      fotoUrl: f.fotoUrl.trim(), controlado: !!f.controlado, naoComprar: !!f.naoComprar, naoComprarMotivo: f.naoComprar ? f.naoComprarMotivo.trim() : "", atualizadoEm: serverTimestamp() };
    const arq = form.foto.files[0]; if (arq) dados.foto = await comprimirFoto(arq); else if (dados.fotoUrl) dados.foto = "";
    if (arq || dados.fotoUrl !== (p.fotoUrl || "")) dados.fotoAuto = false;
    if (p.id) { await updateDoc(doc(db, "produtos", p.id), dados); toast("Produto atualizado."); return; }
    const q = Number(f.qtdInicial || 0);
    if (q > 0 && !f.valInicial) throw new Error("Informe a validade da quantidade inicial.");
    const direto = q > 0;
    dados.lotesEstoque = direto ? [{ qtd: q, validade: f.valInicial }] : []; dados.lotesLimbo = []; dados.criadoEm = serverTimestamp();
    const ref = await addDoc(collection(db, "produtos"), dados);
    if (direto) await log({ tipo: "entrada", produtoId: ref.id, produtoNome: dados.nome, qtd: q, validade: f.valInicial, local: "estoque" });
    if (q > 0 && !direto) await criarPendencia({ tipo: "entrada", produtoId: ref.id, produtoNome: dados.nome, qtd: q, validade: f.valInicial, obs: "Cadastro de produto novo" });
    toast(q > 0 && !direto ? "Produto cadastrado. Entrada pendente de confirmação da estoquista." : "Produto cadastrado.");
  });
  $("#buscaFoto").onclick = (e) => { e.preventDefault(); window.open(googleImg($("#modalCorpo [name=nome]").value + " " + $("#modalCorpo [name=marca]").value), "_blank"); };
  $("#fotoUrl").oninput = (e) => { const i = $("#fotoPrev"); i.src = e.target.value; i.classList.toggle("hidden", !e.target.value); };
}

async function criarPendencia(d) {
  await addDoc(collection(db, "pendencias"), { ...d, status: "Pendente", solicitanteUid: usuario.uid, solicitanteNome: usuario.nome, criadoEm: serverTimestamp() });
}

function modalEntrada(p) {
  abrirModal(`Entrada — ${p.nome}`, `
    <div class="duas"><label>Quantidade (${esc(p.medida)})<input type="number" min="1" name="qtd" required></label>
    <label>Validade<input type="date" name="validade" required></label></div>
    <label>Nota fiscal / observação<input name="obs"></label>`,
  async (f) => {
    if (false) { await criarPendencia({ tipo: "entrada", produtoId: p.id, produtoNome: p.nome, qtd: Number(f.qtd), validade: f.validade, obs: f.obs }); return toast("Entrada enviada. Fica pendente até a estoquista confirmar."); }
    await darEntrada(p, f.qtd, f.validade, f.obs);
    toast("Entrada registrada.");
  }, "Lançar");
}

async function darEntrada(p, qtd, validade, obs = "") {
  await runTransaction(db, async (t) => {
    const ref = doc(db, "produtos", p.id); const d = (await t.get(ref)).data();
    t.update(ref, { lotesEstoque: addLote(d.lotesEstoque, qtd, validade) });
  });
  await log({ tipo: "entrada", produtoId: p.id, produtoNome: p.nome, qtd: Number(qtd), validade, local: "estoque", obs });
}

function modalBaixa(p) {
  abrirModal(`Retirar do estoque para setor — ${p.nome}`, `
    <p class="muted small">Disponível: <b>${total(p.lotesEstoque)}</b> ${lotesHtml(p.lotesEstoque)}<br>Sai primeiro o lote que vence antes.
    ${p.tipo === "consumo" ? "<br><b>Produto de setor:</b> será lançado como CONSUMIDO na sala." : ""}</p>
    <label>O que aconteceu com o item?<select name="destino" id="bxDest"><option value="setor">Repor em um setor / sala</option><option value="consumido">Consumido</option><option value="limbo">Enviar ao limbo (vencido / separado)</option><option value="descartado">Descartado</option></select></label>
    <div class="duas"><label id="bxSalaL">Sala / armário<select name="sala">${opts(SALAS)}</select></label>
    <label>Quantidade<input type="number" min="1" name="qtd" required></label></div>
    <label>Quem fez<input name="responsavel" required value="${esc(usuario.nome)}"></label>
    ${p.controlado ? `<div class="aviso-ctrl">🔒 <b>Medicamento controlado.</b> Registre obrigatoriamente no <b>livro de controle</b>.
      <label style="flex-direction:row;gap:6px;align-items:center;margin:6px 0 0"><input type="checkbox" name="livro" required> Já anotei no livro de registro</label>
      <label>Paciente / nº da receita<input name="receita" required></label></div>` : ""}
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    if (p.controlado) f.obs = `[CONTROLADO · livro ✓ · ${f.receita}] ${f.obs || ""}`;
    if (false) { await criarPendencia({ tipo: "saida", produtoId: p.id, produtoNome: p.nome, qtd: Number(f.qtd), sala: f.sala, responsavel: f.responsavel, obs: f.obs }); return toast("Retirada enviada. Fica pendente até a estoquista dar baixa."); }
    if (f.destino !== "setor") { // consumido / limbo / descartado: sai do estoque central, primeiro o que vence antes
      const { retirados } = retirarFEFO(p.lotesEstoque, Number(f.qtd));
      for (const r of retirados) await destinarLote({ prod: p, local: "estoque", validade: r.validade, qtd: r.qtd, destino: f.destino, resp: f.responsavel, obs: f.obs });
      return toast({ consumido: "Lançado como consumido.", limbo: "Enviado ao limbo.", descartado: "Lançado como descartado." }[f.destino]);
    }
    await darBaixa(p, f.sala, f.qtd, f.responsavel, f.obs);
    toast(p.tipo === "consumo" ? "Baixa lançada como consumo." : `Reposto em ${nomeSala(f.sala)}.`);
  }, "Dar baixa");
  $("#bxDest").onchange = (e) => { $("#bxSalaL").style.display = e.target.value === "setor" ? "" : "none"; };
}

async function darBaixa(p, sala, qtdTxt, responsavel, obs = "") {
    const f = { sala, responsavel, obs };
    const qtd = Number(qtdTxt); let retirados;
    await runTransaction(db, async (t) => {
      const pref = doc(db, "produtos", p.id), sref = doc(db, "salas", f.sala, "itens", p.id);
      const pd = (await t.get(pref)).data(); const sd = (await t.get(sref)).data();
      const r = retirarFEFO(pd.lotesEstoque, qtd); retirados = r.retirados;
      t.update(pref, { lotesEstoque: r.lotes });
      if (pd.tipo !== "consumo") {
        let lotes = sd?.lotes || []; retirados.forEach((x) => (lotes = addLote(lotes, x.qtd, x.validade)));
        t.set(sref, { nome: pd.nome, medida: pd.medida, controlado: !!pd.controlado, lotes, ideal: sd?.ideal ?? 0, critico: sd?.critico ?? 0, ultimaReposicao: { por: f.responsavel, em: hoje() } }, { merge: true });
      }
    });
    for (const x of retirados) {
      await log({ tipo: p.tipo === "consumo" ? "consumo" : "reposicao", produtoId: p.id, produtoNome: p.nome, qtd: x.qtd, validade: x.validade, local: f.sala, responsavel: f.responsavel, obs: f.obs });
    }
}

function modalLimbo(p) {
  abrirModal(`Limbo — ${p.nome}`, `
    <p class="muted small">Estoque: ${total(p.lotesEstoque)} ${lotesHtml(p.lotesEstoque)}<br>Limbo: ${total(p.lotesLimbo)} ${lotesHtml(p.lotesLimbo)}</p>
    <label>Ação<select name="acao">
      <option value="enviar">Enviar do estoque para o limbo</option>
      <option value="adicionar">Adicionar direto no limbo (item vencido avulso)</option>
      <option value="descartar">Descartar do limbo (sai do sistema)</option></select></label>
    <div class="duas"><label>Quantidade<input type="number" min="1" name="qtd" required></label>
    <label>Validade do lote<input type="date" name="validade" required></label></div>
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    const qtd = Number(f.qtd);
    await runTransaction(db, async (t) => {
      const ref = doc(db, "produtos", p.id); const d = (await t.get(ref)).data();
      const tirar = (lotes) => { const l = (lotes || []).map((x) => ({ ...x })); const e = l.find((x) => x.validade === f.validade);
        if (!e || e.qtd < qtd) throw new Error("Não há essa quantidade com essa validade."); e.qtd -= qtd; return l.filter((x) => x.qtd > 0); };
      if (f.acao === "enviar") t.update(ref, { lotesEstoque: tirar(d.lotesEstoque), lotesLimbo: addLote(d.lotesLimbo, qtd, f.validade) });
      if (f.acao === "adicionar") t.update(ref, { lotesLimbo: addLote(d.lotesLimbo, qtd, f.validade) });
      if (f.acao === "descartar") t.update(ref, { lotesLimbo: tirar(d.lotesLimbo) });
    });
    await log({ tipo: f.acao === "descartar" ? "descarte" : "limbo", produtoId: p.id, produtoNome: p.nome, qtd, validade: f.validade, local: "limbo", obs: f.obs });
    toast("Limbo atualizado.");
  });
}

async function moverVencidosLimbo() {
  if (!confirm("Mover todos os lotes vencidos do estoque central para o limbo?")) return;
  let n = 0;
  for (const p of produtos) {
    const venc = (p.lotesEstoque || []).filter((l) => vencido(l.validade)); if (!venc.length) continue;
    let limbo = p.lotesLimbo || []; venc.forEach((l) => (limbo = addLote(limbo, l.qtd, l.validade)));
    await updateDoc(doc(db, "produtos", p.id), { lotesEstoque: p.lotesEstoque.filter((l) => !vencido(l.validade)), lotesLimbo: limbo });
    for (const l of venc) await log({ tipo: "limbo", produtoId: p.id, produtoNome: p.nome, qtd: l.qtd, validade: l.validade, local: "limbo", obs: "Vencido (automático)" });
    n++;
  }
  toast(n ? `${n} produto(s) com vencidos movidos ao limbo.` : "Nenhum lote vencido."); render();
}

async function excluirProduto(p) {
  if (!confirm(`Excluir "${p.nome}"? O histórico de movimentos é mantido.`)) return;
  await deleteDoc(doc(db, "produtos", p.id)); toast("Produto excluído."); render();
}

/* ================= SALAS ================= */
let salaAtual = SALAS[0].id;
async function telaSalas(v) {
  const s = await getDocs(collection(db, "salas", salaAtual, "itens"));
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.nome.localeCompare(b.nome));
  const cs = await getDocs(query(collection(db, "contagens"), where("sala", "==", salaAtual)));
  const ultCont = cs.docs.map((d) => d.data()).sort((a, b) => (b.em?.seconds || 0) - (a.em?.seconds || 0))[0];
  await carregarProdutos();
  itens.forEach((it) => { const p = produtos.find((x) => x.id === it.id); it.prod = p || {}; it.controlado = !!(p?.controlado ?? it.controlado); });
  v.innerHTML = `
  <div class="barra"><h2>Salas e setores</h2>${ultCont ? `<span class="muted small">Última contagem: ${fmtTs(ultCont.em)} por ${esc(ultCont.por)}</span>` : `<span class="muted small">Nenhuma contagem ainda</span>`}
    <button class="btn primary" id="btnContar">📋 Fazer contagem</button>${podeConfirmar() ? `<button class="btn" id="btnAddItem">+ Item que este setor deve ter</button><button class="btn" id="btnLista">📝 Lista rápida (ditar itens)</button><button class="btn" id="btnSaldo">📥 Saldo inicial</button>` : ""}</div>
  <p class="muted small">Contagem própria deste setor. Cada setor tem sua lista de itens com quantidade ideal e alerta crítico.</p>
  ${regrasContagemHtml(salaAtual)}
  <div class="tabs">${SALAS.map((x) => `<button class="btn ${x.id === salaAtual ? "ativo" : ""}" data-s="${x.id}">${x.nome}</button>`).join("")}</div>
  <div class="tabela-wrap"><table><thead><tr><th></th><th>Produto</th><th>Quantidade / validade</th><th>Ideal</th><th>Crítico</th><th>Última reposição</th><th>Status</th><th>Ações</th></tr></thead><tbody>
  ${itens.map((it) => `<tr><td>${fotoTag(it.prod).replace('class="foto"', 'class="foto foto-g"')}</td><td><b>${esc(it.nome)}</b>${it.controlado ? ` <span class="tag critico">🔒 Controlado</span>` : ""}<div class="muted small">${esc(it.medida || "")}</div></td>
    <td><b>${total(it.lotes)}</b>${lotesHtml(it.lotes)}${salaAtual === "geladeira_vacina" ? ordemGeladeira(it.lotes) : ""}</td><td>${it.ideal ?? 0}</td><td>${it.critico ?? 0}</td>
    <td class="small">${it.ultimaReposicao ? `${esc(it.ultimaReposicao.por)}<br>${fmtData(it.ultimaReposicao.em)}` : "—"}</td>
    <td>${statusSala(it)}</td>
    <td class="acoes-linha"><button class="btn small" data-a="consumo" data-id="${it.id}">Registrar uso</button>
      ${podeConfirmar() ? `<button class="btn small" data-a="vencidos" data-id="${it.id}">Vencidos → limbo</button>` : ""}
      <button class="btn small" data-a="config" data-id="${it.id}">Ideal/crítico</button></td></tr>`).join("") || `<tr><td colspan="8" class="muted">Nenhum item nesta sala. Dê baixa pelo Estoque ou configure um item.</td></tr>`}
  </tbody></table></div>`;
  v.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { salaAtual = b.dataset.s; render(); }));
  $("#btnAddItem") && ($("#btnAddItem").onclick = async () => { await carregarProdutos(); modalConfigSala(null); });
  $("#btnLista") && ($("#btnLista").onclick = modalListaRapida); $("#btnSaldo") && ($("#btnSaldo").onclick = () => modalSaldoInicial(itens));
  $("#btnContar").onclick = () => { modalContagem(itens); $("#modal .modal-card").style.width = "min(760px,100%)"; };
  v.querySelector("tbody").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; const it = itens.find((x) => x.id === b.dataset.id);
    ({ consumo: modalConsumoSala, vencidos: vencidosSalaLimbo, config: modalConfigSala })[b.dataset.a](it);
  };
}

// Foto fixa do produto: clicar na imagem (estoque, salas, ficha) abre a escolha. A foto fica gravada no produto.
document.addEventListener("click", (e) => { const el = e.target.closest("[data-pid]"); if (!el || !podeConfirmar?.() || el.closest("#modal")) return; const p = produtos.find((x) => x.id === el.dataset.pid); if (p) modalFotoProduto(p); });
function modalFotoProduto(p) {
  abrirModal(`Foto — ${p.nome}`, `<div style="text-align:center;margin-bottom:8px">${fotoSrc(p) ? `<img src="${esc(fotoSrc(p))}" style="max-width:160px;max-height:160px;border-radius:8px">` : `<span class="muted">Sem foto ainda.</span>`}</div>
    <label>Escolher arquivo ou tirar foto<input type="file" name="arq" accept="image/*" capture="environment"></label>
    <label>…ou colar o link de uma imagem <a href="#" id="fpBusca" class="small">🔎 Procurar no Google</a><input name="url" placeholder="https://…"></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="tirar"> Remover a foto atual</label>
    <p class="muted small">A foto escolhida fica fixa neste produto (aparece no estoque, nas salas e nas fichas).</p>`,
  async (f, form) => { const arq = form.arq.files[0];
    if (f.tirar) await updateDoc(doc(db, "produtos", p.id), { foto: "", fotoUrl: "", fotoAuto: false });
    else if (arq) await updateDoc(doc(db, "produtos", p.id), { foto: await comprimirFoto(arq), fotoUrl: "", fotoAuto: false });
    else if (f.url.trim()) await updateDoc(doc(db, "produtos", p.id), { foto: "", fotoUrl: f.url.trim(), fotoAuto: false });
    else throw new Error("Escolha um arquivo, cole um link ou marque “Remover”.");
    await carregarProdutos(true); toast("Foto salva."); }, "Salvar foto");
  $("#fpBusca").onclick = (e) => { e.preventDefault(); window.open(googleImg(p.nome + " " + (p.marca || "")), "_blank"); };
}

// Lista rápida: dita um item por linha ("Dexametasona; 10; 3") e o sistema liga ao produto do estoque e coloca na sala
function modalListaRapida() {
  abrirModal(`Lista rápida — ${nomeSala(salaAtual)}`, `
    <p class="small">Um item por linha: <b>nome; quantidade ideal; alerta crítico</b> (o crítico é opcional — se faltar, uso cerca de 30% do ideal). Exemplo:<br><code>Seringa 3 mL; 60; 20</code><br><code>Dexametasona; 10</code></p>
    <textarea name="lista" rows="10" required placeholder="Seringa 3 mL; 60; 20&#10;Dexametasona; 10"></textarea>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="criar"> Se o produto não existir no estoque, cadastrar como produto novo (sem quantidade)</label>`,
  async (f) => {
    await carregarProdutos(true);
    const cand = produtos.filter((p) => p.tipo !== "consumo"); let ok = 0; const nao = [], amb = [];
    for (const linha of f.lista.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const [nomeTxt, idealTxt, critTxt] = linha.split(/[;\t]/).map((x) => x.trim()); const ideal = Number(String(idealTxt || "").replace(",", ".")); if (!nomeTxt || !(ideal >= 0) || idealTxt === undefined) { nao.push(linha + " (faltou a quantidade)"); continue; }
      const n = norm(nomeTxt); let ach = cand.filter((p) => norm(p.nome) === n);
      if (!ach.length) ach = cand.filter((p) => norm(p.nome).includes(n) || n.includes(norm(p.nome)));
      if (ach.length > 1) { amb.push(`${nomeTxt}: ${ach.slice(0, 4).map((p) => p.nome).join(" | ")}`); continue; }
      let p = ach[0];
      if (!p) { if (!f.criar) { nao.push(nomeTxt); continue; }
        const dados = { nome: nomeTxt, categoria: DISTRIBUIDORAS[0], medida: MEDIDAS[0], marca: "", tipo: "estoque", ideal: 0, minimo: 0, fotoUrl: "", controlado: false, naoComprar: false, lotesEstoque: [], lotesLimbo: [], atualizadoEm: serverTimestamp(), criadoEm: serverTimestamp() };
        p = { id: (await addDoc(collection(db, "produtos"), dados)).id, ...dados }; }
      const crit = critTxt !== undefined && critTxt !== "" ? Number(critTxt) : Math.max(ideal ? 1 : 0, Math.round(ideal * 0.3));
      await setDoc(doc(db, "salas", salaAtual, "itens", p.id), { ideal, critico: crit, nome: p.nome, medida: p.medida, ...((await getDoc(doc(db, "salas", salaAtual, "itens", p.id))).exists() ? {} : { lotes: [] }) }, { merge: true }); ok++;
    }
    await carregarProdutos(true);
    toast(`${ok} item(ns) na ficha de ${nomeSala(salaAtual)}.`);
    if (nao.length || amb.length) alert(`${nao.length ? "Não encontrei no estoque (marque “cadastrar como novo” para criar):\n• " + nao.join("\n• ") + "\n\n" : ""}${amb.length ? "Mais de um produto parecido — escreva o nome completo:\n• " + amb.join("\n• ") : ""}`);
  }, "Adicionar à ficha");
}

function modalConfigSala(it) {
  abrirModal(`${nomeSala(salaAtual)} — quantidades desejadas`, `
    ${it ? `<p><b>${esc(it.nome)}</b></p>` : `<label>Produto<select name="pid">${produtos.filter((p) => p.tipo !== "consumo").map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select></label>`}
    <div class="duas"><label>Quantidade ideal na sala<input type="number" min="0" name="ideal" required value="${it?.ideal ?? ""}"></label>
    <label>Alerta crítico (repor quando ≤)<input type="number" min="0" name="critico" required value="${it?.critico ?? ""}"></label></div>`,
  async (f) => {
    const id = it?.id || f.pid; if (!id) throw new Error("Cadastre um produto do tipo Estoque primeiro.");
    const p = produtos.find((x) => x.id === id);
    await setDoc(doc(db, "salas", salaAtual, "itens", id), { ideal: Number(f.ideal), critico: Number(f.critico), ...(it ? {} : { nome: p.nome, medida: p.medida, lotes: [] }) }, { merge: true });
    toast("Configuração salva.");
  });
}

function modalConsumoSala(it) {
  abrirModal(`Registrar uso — ${it.nome}`, `
    <p class="muted small">${nomeSala(salaAtual)} · disponível: <b>${total(it.lotes)}</b> ${lotesHtml(it.lotes)}</p>
    <label>Quantidade usada<input type="number" min="1" name="qtd" required></label>
    <label>Observação (paciente, procedimento…)<input name="obs"></label>
    ${it.controlado ? `<div class="aviso-ctrl">🔒 <b>Medicamento controlado.</b> Registre obrigatoriamente no <b>livro de controle</b>.
      <label style="flex-direction:row;gap:6px;align-items:center;margin:6px 0 0"><input type="checkbox" name="livro" required> Já anotei no livro de registro</label>
      <label>Paciente / nº da receita<input name="receita" required></label></div>` : ""}`,
  async (f) => {
    if (it.controlado) f.obs = `[CONTROLADO · livro ✓ · ${f.receita}] ${f.obs || ""}`;
    let retirados;
    await runTransaction(db, async (t) => {
      const ref = doc(db, "salas", salaAtual, "itens", it.id); const d = (await t.get(ref)).data();
      const r = retirarFEFO(d.lotes, f.qtd); retirados = r.retirados; t.update(ref, { lotes: r.lotes });
    });
    for (const x of retirados) await log({ tipo: "consumo", produtoId: it.id, produtoNome: it.nome, qtd: x.qtd, validade: x.validade, local: salaAtual, obs: f.obs });
    toast("Uso registrado.");
  }, "Lançar");
}

async function vencidosSalaLimbo(it) {
  const venc = (it.lotes || []).filter((l) => vencido(l.validade));
  if (!venc.length) return toast("Nenhum lote vencido neste item.");
  if (!confirm(`Retirar ${total(venc)} vencido(s) da sala e enviar ao limbo?`)) return;
  await runTransaction(db, async (t) => {
    const sref = doc(db, "salas", salaAtual, "itens", it.id), pref = doc(db, "produtos", it.id);
    const sd = (await t.get(sref)).data(); const ps = await t.get(pref);
    t.update(sref, { lotes: sd.lotes.filter((l) => !vencido(l.validade)) });
    if (ps.exists()) { let limbo = ps.data().lotesLimbo || []; venc.forEach((l) => (limbo = addLote(limbo, l.qtd, l.validade))); t.update(pref, { lotesLimbo: limbo }); }
  });
  for (const l of venc) await log({ tipo: "limbo", produtoId: it.id, produtoNome: it.nome, qtd: l.qtd, validade: l.validade, local: salaAtual, obs: "Vencido retirado da sala" });
  toast("Vencidos enviados ao limbo."); render();
}

function regrasContagemHtml(sala) {
  return `<details class="regras" ${sala === "geladeira_vacina" || sala === "geladeira_especiais" ? "open" : ""}><summary>📌 Regras para quem conta (leia antes)</summary><ul>
    <li>🔒 <b>Controlados (opioides e anestésicos)</b> devem ser contados um a um e <b>toda retirada é anotada no livro de registro</b>, obrigatoriamente. O sistema só deixa retirar depois de confirmar o livro.</li>
    <li>📅 <b>Validade 01/março = pode usar até o último dia de março.</b> No mês seguinte, o produto <b>vai para o limbo</b>.</li>
    <li>💉 <b>Vacinas:</b> as de <b>validade mais curta em cima</b> e as de <b>validade mais longa embaixo</b>. Na Geladeira de Vacina, cada item mostra a ordem certa.</li>
    <li>🔎 Conte pela foto: confira se o produto na prateleira é o mesmo da imagem (marca e apresentação).</li></ul></details>`;
}
function ordemGeladeira(lotes = []) {
  const l = [...lotes].filter((x) => x.qtd > 0).sort((a, b) => a.validade.localeCompare(b.validade)); if (l.length < 2) return "";
  return `<div class="ordem-gel">${l.map((x, i) => `<div>${i === 0 ? "⬆ em cima" : i === l.length - 1 ? "⬇ embaixo" : "↕ meio"}: <b>${x.qtd}</b> · val. ${fmtData(x.validade)}</div>`).join("")}</div>`;
}

/* ================= SUGESTÃO DE ESTOQUE MÍNIMO / IDEAL (últimos 90 dias) ================= */
// Conta simples e conferível, sem IA: consumo médio por dia × dias de cobertura (ajuste em firebase-config.js).
// "Saída" do estoque central = reposição para uma sala (produto de estoque) ou consumo (produto de setor).
let sugestoes = {}, sugestoesEm = 0;
async function carregarSugestoes(forcar = false) {
  if (!forcar && Date.now() - sugestoesEm < 10 * 60 * 1000) return sugestoes;
  const ini = Timestamp.fromDate(new Date(Date.now() - DIAS_ANALISE * 864e5));
  const movs = (await getDocs(query(collection(db, "movimentos"), where("data", ">=", ini)))).docs.map((d) => d.data());
  const porProd = {}; movs.forEach((m) => { if (m.produtoId) (porProd[m.produtoId] ??= []).push(m); });
  sugestoes = {};
  for (const p of produtos) {
    const saidas = (porProd[p.id] || []).filter((m) => m.tipo === "reposicao" || (m.tipo === "consumo" && p.tipo === "consumo"));
    const qtd = saidas.reduce((t, m) => t + Number(m.qtd || 0), 0); if (!qtd) continue;
    const vida = p.criadoEm?.toDate ? Math.ceil((Date.now() - p.criadoEm.toDate()) / 864e5) : DIAS_ANALISE;
    const janela = Math.min(DIAS_ANALISE, Math.max(30, vida)), diario = qtd / janela, min = Math.max(1, Math.ceil(diario * DIAS_COBERTURA_MINIMO));
    sugestoes[p.id] = { qtd, janela, diario, min, ideal: Math.max(min + 1, Math.ceil(diario * DIAS_COBERTURA_IDEAL)), confiavel: janela >= 60 && saidas.length >= 4 };
  }
  sugestoesEm = Date.now(); return sugestoes;
}
function sugestaoHtml(p) {
  const g = sugestoes[p.id]; if (!g) return `<span class="muted small">sem saídas registradas</span>`;
  const dif = !p.minimo || Math.abs(g.min - p.minimo) / p.minimo > 0.3;
  const seta = p.minimo && g.min > p.minimo * 1.3 ? ` <span class="tag alerta">↑ subir</span>` : p.minimo && g.min < p.minimo * 0.7 ? ` <span class="tag neutro">↓ reduzir</span>` : "";
  return `<div>mín. <b>${g.min}</b> · ideal <b>${g.ideal}</b>${seta}</div><div class="muted small">saíram ${g.qtd} em ${g.janela} dias (${g.diario.toFixed(1).replace(".", ",")}/dia)${g.confiavel ? "" : " · poucos dados"}</div>${podeConfirmar() && dif ? `<button class="btn small" data-a="aplicarSug" data-id="${p.id}">Aplicar</button>` : ""}`;
}
async function aplicarSugestao(p) {
  const g = sugestoes[p.id]; if (!g) return;
  await updateDoc(doc(db, "produtos", p.id), { minimo: g.min, ideal: g.ideal, sugestaoAplicadaEm: serverTimestamp() });
  sugestoesEm = 0; toast(`${p.nome}: mínimo ${g.min}, ideal ${g.ideal}.`); render();
}
async function aplicarSugestoesEmLote() {
  const alvo = produtos.filter((p) => sugestoes[p.id]?.confiavel && !p.naoComprar && sugestoes[p.id].min !== Number(p.minimo || 0));
  if (!alvo.length) return toast("Nenhum produto com histórico suficiente (60+ dias e 4+ saídas) para ajustar.");
  if (!confirm(`Ajustar mínimo e ideal de ${alvo.length} produto(s) que têm histórico suficiente?`)) return;
  for (const p of alvo) await updateDoc(doc(db, "produtos", p.id), { minimo: sugestoes[p.id].min, ideal: sugestoes[p.id].ideal, sugestaoAplicadaEm: serverTimestamp() });
  sugestoesEm = 0; toast(`${alvo.length} produto(s) ajustados.`); render();
}

/* ================= FOTOS AUTOMÁTICAS DOS PRODUTOS (Google Programmable Search, imagens) ================= */
function modalBuscarFotos() {
  const sem = produtos.filter((p) => !fotoSrc(p) && !p.fotoTentada);
  if (!GOOGLE_CSE_KEY || !GOOGLE_CSE_CX) return abrirModal("🖼 Buscar fotos automaticamente", `<p><b>${sem.length}</b> produto(s) sem foto. Para o sistema buscar sozinho falta ligar a busca de imagens do Google (grátis, 100 buscas por dia): preencha <code>GOOGLE_CSE_KEY</code> e <code>GOOGLE_CSE_CX</code> no <b>firebase-config.js</b> (passo a passo no README).</p>
    <p class="small muted">Enquanto isso, dentro de cada produto existe o botão <b>🔎 Buscar foto no Google</b>.</p>`, async () => {}, "Entendi");
  abrirModal("🖼 Buscar fotos automaticamente", `<p><b>${sem.length}</b> produto(s) ainda sem foto. O Google libera cerca de 100 buscas grátis por dia: se tiver mais, repita amanhã.</p>
    <label>Quantos buscar agora<input type="number" name="n" min="1" max="100" value="${Math.min(90, sem.length) || 1}"></label>
    <p id="fotoProg" class="small"></p><p class="small muted">A busca pode errar marca ou apresentação: as fotos automáticas ficam marcadas em "Editar produto" para você conferir.</p>`,
  async (f) => { if (!sem.length) throw new Error("Todos os produtos já têm foto."); await buscarFotosAuto(sem.slice(0, Math.max(1, Number(f.n)))); }, "Buscar");
}
async function buscarFotosAuto(lista) {
  let ok = 0, vazio = 0;
  for (const [i, p] of lista.entries()) {
    $("#fotoProg") && ($("#fotoProg").textContent = `Buscando ${i + 1} de ${lista.length}: ${p.nome}`);
    const q = [p.nome, p.marca].filter(Boolean).join(" ");
    const r = await fetch(`https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(GOOGLE_CSE_KEY)}&cx=${encodeURIComponent(GOOGLE_CSE_CX)}&searchType=image&num=1&safe=active&imgSize=medium&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    if (r.status === 429) throw new Error(`Limite diário do Google atingido. ${ok} foto(s) já salvas; continue amanhã.`);
    if (!r.ok) throw new Error(j.error?.message || `Erro ${r.status}`);
    const it = j.items?.[0], url = it?.image?.thumbnailLink || it?.link || "";
    await updateDoc(doc(db, "produtos", p.id), { fotoUrl: url, fotoAuto: !!url, fotoTentada: true });
    url ? ok++ : vazio++;
  }
  toast(`${ok} foto(s) encontrada(s)${vazio ? `, ${vazio} sem resultado` : ""}. Confira: a busca automática pode errar a marca.`);
}

/* ================= MODELO DE PLANILHA DO VETCONTROL ================= */
async function baixarModeloPlanilha() {
  await carregarXLSX();
  const wb = XLSX.utils.book_new();
  const leia = [["MODELO DE ESTOQUE DO VETCONTROL"], [""],
    ["• Uma aba por categoria. NÃO mude o nome das abas: o nome da aba define a categoria (distribuidora) do produto."],
    ["• Só \"Nome comercial\" é obrigatório. O código é opcional, mas evita duplicar o produto numa nova importação."],
    ["• A linha de exemplo (Observações = EXEMPLO) é ignorada: pode apagar."],
    ["• Validade no formato DD/MM/AAAA. Mesmo produto com validade diferente = uma linha para cada."],
    ["• Estoque mínimo: quando a quantidade chega nele, aparece REPOR. Estoque ideal é opcional (vazio = o dobro do mínimo)."],
    [`• Depois de alguns dias de uso, o VetControl sugere o mínimo e o ideal certos pelas saídas dos últimos ${DIAS_ANALISE} dias.`],
    ["• Aba \"Salas\": o que cada setor deve ter. Se o produto ainda não existe no cadastro, ele é criado (saldo zero) com a Categoria e a Unidade da linha. \"Evitar comprar\" nas Observações marca o produto como não comprar."],
    ["• Na aba \"Salas\", a coluna Sala deve ser igual a uma destas:"], ...SALAS.map((x) => ["      - " + x.nome])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(leia), "LEIA-ME");
  const exemplo = ["EX001", "Insumo", "Cateter", "Cateter intravenoso 22G azul", "", "", "BD", "Unidade", "22G", "", "un", 10, 5, 10, "", "", "Armário 1", "EXEMPLO – apague esta linha"];
  for (const cat of DISTRIBUIDORAS) {
    const ws = XLSX.utils.aoa_to_sheet([COLUNAS_MODELO, exemplo]); ws["!cols"] = COLUNAS_MODELO.map((c) => ({ wch: Math.max(14, c.length + 2) })); ws["!cols"][3] = { wch: 40 };
    XLSX.utils.book_append_sheet(wb, ws, NOME_ABA[cat] || cat);
  }
  const wsS = XLSX.utils.aoa_to_sheet([COLUNAS_SALAS, [SALAS[0].nome, "EX001", "Cateter intravenoso 22G azul", 10, 3, "Hospitalar Humano", "Unidade", "", "EXEMPLO – apague esta linha", 6]]); wsS["!cols"] = [{ wch: 34 }, { wch: 12 }, { wch: 44 }, { wch: 14 }, { wch: 24 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 40 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsS, "Salas");
  XLSX.writeFile(wb, "Modelo_Estoque_VetControl.xlsx");
}

/* ================= ESTOQUE EM EXCEL (qualquer usuário: baixar a lista e enviar a planilha preenchida) ================= */
// Baixar: uma aba por distribuidora, uma linha por lote/validade (mesmo formato do modelo de importação).
// Enviar: "Somar" soma as quantidades ao estoque; "Substituir" troca o estoque dos itens que estão na planilha (os que não estão ficam como estão).
const dataBR = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
async function baixarEstoqueXlsx() {
  await Promise.all([carregarXLSX(), carregarProdutos()]);
  const wb = XLSX.utils.book_new();
  const leia = [["ESTOQUE CENTRAL DO VETCONTROL — " + fmtData(hoje())], [""],
    ["• Uma aba por distribuidora, uma linha por validade. Para corrigir a contagem, mude a coluna \"Qtd. em estoque\"."],
    ["• Para um produto novo, acrescente uma linha (só o Nome comercial é obrigatório)."],
    ["• Mesmo produto com validades diferentes = uma linha para cada validade. Validade no formato DD/MM/AAAA."],
    ["• Coluna \"Link da foto\": cole o endereço (https://…) de uma imagem do produto e a foto aparece no sistema."],
    ["• Não mude o nome das abas nem o cabeçalho. Ao enviar, escolha: SOMAR ao estoque ou SUBSTITUIR o estoque dos itens da planilha."]];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(leia), "LEIA-ME");
  for (const cat of DISTRIBUIDORAS) {
    const linhas = [];
    produtos.filter((p) => p.categoria === cat).forEach((p) => {
      const lotes = (p.lotesEstoque || []).filter((l) => Number(l.qtd) > 0);
      const base = (qtd, val) => [p.codigo || "", p.tipoItem || "", p.subcategoria || "", p.nome, p.principio || "", p.especie || "", p.marca || "", p.medida || "", p.concentracao || "", p.conteudo || "", "", qtd, p.minimo || 0, p.ideal || 0, val, "", p.localizacao || "", p.obs || "", /^https?:/.test(p.fotoUrl || "") ? p.fotoUrl : ""];
      if (!lotes.length) linhas.push(base(0, "")); else lotes.forEach((l) => linhas.push(base(Number(l.qtd), dataBR(l.validade))));
    });
    const ws = XLSX.utils.aoa_to_sheet([COLUNAS_MODELO, ...linhas]); ws["!cols"] = COLUNAS_MODELO.map((c) => ({ wch: Math.max(14, c.length + 2) })); ws["!cols"][3] = { wch: 40 };
    XLSX.utils.book_append_sheet(wb, ws, NOME_ABA[cat] || cat);
  }
  XLSX.writeFile(wb, `Estoque_VetControl_${hoje()}.xlsx`);
}
function modalEnviarEstoque() {
  let lido = null, modo = "somar", plano = null;
  const chaveP = (x) => (x.codigo ? "c:" + x.codigo : "n:" + norm(x.nome));
  const achar = (x) => produtos.find((p) => (x.codigo && p.codigo === x.codigo) || norm(p.nome) === norm(x.nome));
  const monta = () => { // agrupa as linhas por produto e calcula o que vai mudar
    const grupos = new Map();
    lido.produtos.forEach((x) => { const k = chaveP(x); const g = grupos.get(k) || { dados: x, lotes: [] }; if (Number(x.qtdInicial) > 0) g.lotes = addLote(g.lotes, x.qtdInicial, x.validadeInicial || ""); grupos.set(k, g); });
    plano = { novos: [], mudam: [], zeram: [], iguais: 0 };
    for (const g of grupos.values()) {
      const p = achar(g.dados), novoTotal = total(g.lotes);
      if (!p) { plano.novos.push(g); continue; }
      g.p = p; const antes = total(p.lotesEstoque);
      if (modo === "somar") { if (novoTotal > 0) plano.mudam.push({ ...g, antes, depois: antes + novoTotal }); else plano.iguais++; }
      else { const depois = novoTotal; if (depois === antes && JSON.stringify(g.lotes) === JSON.stringify((p.lotesEstoque || []).filter((l) => l.qtd > 0))) plano.iguais++; else { plano.mudam.push({ ...g, antes, depois }); if (depois === 0 && antes > 0) plano.zeram.push(p.nome); } }
    }
  };
  const avisosEs = () => lido.avisos.filter((x) => !/aparece duas vezes/.test(x)); // várias validades do mesmo produto não são erro aqui
  const mostra = () => {
    monta();
    $("#esPrev").innerHTML = `<div class="grid"><div class="card kpi"><span class="muted">Produtos novos</span><b>${plano.novos.length}</b></div><div class="card kpi"><span class="muted">${modo === "somar" ? "Recebem entrada" : "Estoque trocado"}</span><b>${plano.mudam.length}</b></div><div class="card kpi"><span class="muted">Sem mudança</span><b>${plano.iguais}</b></div></div>
      ${plano.zeram.length ? `<div class="aviso-ctrl" style="margin-top:8px">⚠️ <b>${plano.zeram.length} item(ns) vão ficar com estoque ZERO</b> (quantidade vazia ou 0 na planilha): ${plano.zeram.slice(0, 8).map(esc).join(", ")}${plano.zeram.length > 8 ? "…" : ""}. Se não era isso, confira a coluna "Qtd. em estoque".</div>` : ""}
      ${plano.mudam.length ? `<details class="regras" open><summary>O que vai mudar (${plano.mudam.length})</summary><ul>${plano.mudam.slice(0, 40).map((m) => `<li>${esc(m.p.nome)}: ${m.antes} → <b>${m.depois}</b></li>`).join("")}${plano.mudam.length > 40 ? `<li>… e mais ${plano.mudam.length - 40}</li>` : ""}</ul></details>` : ""}
      ${plano.novos.length ? `<details class="regras"><summary>Produtos novos (${plano.novos.length})</summary><ul>${plano.novos.slice(0, 40).map((g) => `<li>${esc(g.dados.nome)} (${esc(g.dados.categoria)}) — ${total(g.lotes)}</li>`).join("")}</ul></details>` : ""}
      ${avisosEs().length ? `<details class="regras"><summary>Avisos (${avisosEs().length})</summary><ul>${avisosEs().map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : ""}`;
    $("#modalOk").disabled = !(plano.novos.length || plano.mudam.length);
  };
  abrirModal("📤 Enviar planilha de estoque", `<p class="small">Envie a planilha do estoque (baixe em <b>⬇ Baixar estoque (Excel)</b>, preencha e envie de volta). Produtos que não existem são <b>criados</b>.</p>
    <input type="file" id="esArq" accept=".xlsx,.xls">
    <div style="margin:10px 0"><label><input type="radio" name="esModo" value="somar" checked> <b>Somar ao estoque</b> — as quantidades da planilha entram como nova entrada (use para o que chegou).</label><br>
    <label><input type="radio" name="esModo" value="substituir"> <b>Substituir o estoque dos itens da planilha</b> — o estoque desses itens passa a ser exatamente o da planilha (use para contagem/inventário). Itens que não estão na planilha não mudam.</label></div>
    <div id="esPrev"></div>`, async () => {
    if (!plano) throw new Error("Escolha a planilha primeiro.");
    const ok = podeConfirmar(); let n = 0;
    for (const g of plano.novos) {
      const { qtdInicial, validadeInicial, loteInicial, ...dados } = g.dados;
      const ref = await addDoc(collection(db, "produtos"), { ...dados, fotoUrl: dados.fotoUrl || "", lotesEstoque: g.lotes, lotesLimbo: [], criadoEm: serverTimestamp() });
      for (const l of g.lotes) await log({ tipo: "entrada", produtoId: ref.id, produtoNome: dados.nome, qtd: l.qtd, validade: l.validade || "", local: "estoque", obs: "Planilha de estoque (produto novo)" });
      n++;
    }
    for (const m of plano.mudam) {
      let lotes = m.p.lotesEstoque || [];
      if (modo === "somar") { m.lotes.forEach((l) => (lotes = addLote(lotes, l.qtd, l.validade || ""))); }
      else lotes = m.lotes;
      const upd = { lotesEstoque: lotes };
      if (ok) { if (/^https?:/.test(m.dados.fotoUrl || "") && m.dados.fotoUrl !== m.p.fotoUrl) { upd.fotoUrl = m.dados.fotoUrl; upd.fotoAuto = false; } if (Number(m.dados.minimo) > 0) upd.minimo = Number(m.dados.minimo); if (Number(m.dados.ideal) > 0) upd.ideal = Number(m.dados.ideal); } // só estoquista/master mexe em mínimo e ideal
      await updateDoc(doc(db, "produtos", m.p.id), upd);
      if (modo === "somar") for (const l of m.lotes) await log({ tipo: "entrada", produtoId: m.p.id, produtoNome: m.p.nome, qtd: l.qtd, validade: l.validade || "", local: "estoque", obs: "Planilha de estoque (somou)" });
      else await log({ tipo: "ajuste", produtoId: m.p.id, produtoNome: m.p.nome, qtd: m.depois - m.antes, local: "estoque", obs: `Planilha de estoque (substituiu): era ${m.antes}, ficou ${m.depois}` });
      if (++n % 20 === 0) $("#esPrev").insertAdjacentHTML("afterbegin", `<p class="small">${n}…</p>`);
    }
    await carregarProdutos(); toast(`Estoque atualizado: ${plano.novos.length} novo(s), ${plano.mudam.length} alterado(s).`);
  }, "Aplicar");
  $("#modalOk").disabled = true;
  document.querySelectorAll('input[name="esModo"]').forEach((r) => (r.onchange = () => { modo = r.value; if (lido) mostra(); }));
  $("#esArq").onchange = async (e) => {
    const arq = e.target.files[0]; if (!arq) return; $("#esPrev").innerHTML = "Lendo…";
    try {
      await Promise.all([carregarXLSX(), carregarProdutos()]); const wb = XLSX.read(await arq.arrayBuffer(), { type: "array", cellDates: true });
      lido = lerPlanilhaClinica(Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" })])));
      if (!lido.produtos.length) { $("#esPrev").innerHTML = `<p class="small">Nenhum produto encontrado. Use a planilha baixada em "Baixar estoque (Excel)".</p>`; return; }
      mostra();
    } catch (er) { $("#esPrev").innerHTML = `<p class="small">Não consegui ler a planilha: ${esc(er.message)}</p>`; }
  };
}

/* ================= FICHA DE REPOSIÇÃO DA SALA ================= */
// Lista o que a sala deve ter (ideal) e, ao lado, a coluna para lançar quanto foi reposto. Cada lançamento vira uma
// reposição (sai do estoque central e entra na sala), e é isso que alimenta o relatório semanal.
async function telaFicha(v) {
  await carregarProdutos();
  const s = await getDocs(collection(db, "salas", salaAtual, "itens"));
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((it) => it.avulso || Number(it.ideal) > 0 || total(it.lotes) > 0).sort((a, b) => a.nome.localeCompare(b.nome));
  itens.forEach((it) => { it.prod = it.avulso ? null : produtos.find((x) => x.id === it.id); it.controlado = !it.avulso && !!(it.prod?.controlado ?? it.controlado);
    it.agora = it.avulso ? Number(it.qtd || 0) : total(it.lotes); it.falta = Math.max(0, Number(it.ideal || 0) - it.agora); it.central = it.prod ? total(it.prod.lotesEstoque) : 0; });
  const cs = await getDocs(query(collection(db, "contagens"), where("sala", "==", salaAtual)));
  const ultCont = cs.docs.map((d) => d.data()).sort((a, b) => (b.em?.seconds || 0) - (a.em?.seconds || 0))[0];
  v.innerHTML = `
  <div class="barra no-print"><h2>Reposição por setor</h2></div>
  <div class="tabs no-print">${SALAS.map((x) => `<button class="btn ${x.id === salaAtual ? "ativo" : ""}" data-s="${x.id}">${x.nome}</button>`).join("")}</div>
  <div class="sala-painel no-print" style="border:2px solid #1565c0;border-radius:12px;padding:10px 14px;margin:8px 0;background:#f3f8ff"><h3 style="margin:0 0 8px">📍 ${esc(nomeSala(salaAtual))}</h3>
    <div class="barra" style="margin:0;flex-wrap:wrap;gap:8px"><button class="btn" onclick="print()">🖨 1º Imprimir a lista desta sala</button>${podeConfirmar() ? `<button class="btn" id="fAdd">➕ 2º Incluir item do estoque (ex.: luvas, avental)</button>` : ""}${podeConfirmar() ? `<button class="btn" id="fSaldo">📥 3º Saldo inicial (o que já tem na sala)</button><button class="btn primary" id="fLivre">✍ 4º Escrever item específico (com foto)</button>` : ""}<button class="btn" id="fContar">📋 Fazer contagem</button>${podeConfirmar() ? `<button class="btn" id="fLista">📝 Lista rápida (ditar itens)</button>` : ""}</div>
    <p class="muted small" style="margin:6px 0 0">Para <b>excluir</b> um item da lista, use o 🗑 da linha. Kits, instrumentais e campos operatórios são escritos aqui, com foto, e <b>não mexem no estoque</b>; luvas e avental entram pelo botão “Incluir item do estoque”.</p></div>
  <div class="ficha-cab"><h2>${esc(CLINICA.nome)} · Ficha — ${esc(nomeSala(salaAtual))}</h2><p>Data: ____/____/________ &nbsp;&nbsp; Responsável: ______________________________</p></div>
  <p class="muted small no-print">Tudo desta sala numa tela só: o que deve ter (<b>ideal</b>), o que tem agora com as <b>validades</b>, e ao lado o que fazer com cada item — <b>➕ Repor</b> (puxa do estoque central), <b>➖ Tirar</b> (usado, descartado ou perdido/limbo), <b>✏</b> (mudar ideal/crítico) e <b>🗑</b> (tirar da ficha).${ultCont ? ` Última contagem: ${fmtTs(ultCont.em)} por ${esc(ultCont.por)}.` : ""}${podeConfirmar() ? "" : " Seus lançamentos ficam <b>pendentes</b> até a estoquista confirmar."}</p>
  ${regrasContagemHtml(salaAtual)}
  <div class="tabela-wrap"><table class="ficha"><thead><tr><th></th><th>Item</th><th>Ideal</th><th>Tem agora (validades)</th><th>Falta</th><th>Situação</th><th>No estoque central</th><th class="no-print">O que fazer</th></tr></thead><tbody>
  ${itens.map((it) => `<tr><td>${fotoTag(it.avulso ? { foto: it.foto, fotoUrl: it.fotoUrl } : (it.prod || {})).replace('class="foto"', 'class="foto foto-g"')}</td><td><b>${esc(it.nome)}</b>${it.controlado ? ` <span class="tag critico">🔒 Controlado</span>` : ""}${it.avulso ? ` <span class="tag">sem estoque</span>` : ""}<div class="muted small">${esc(it.medida || "")}</div></td>
    <td>${it.ideal ?? 0}${Number(it.critico) ? `<div class="muted small">crítico ${it.critico}</div>` : ""}</td><td><b>${it.agora}</b>${it.avulso ? "" : lotesHtml(it.lotes)}${!it.avulso && salaAtual === "geladeira_vacina" ? ordemGeladeira(it.lotes) : ""}</td><td>${it.falta ? `<b>${it.falta}</b>` : "—"}</td><td>${statusSala(it)}</td><td>${it.prod ? `<b>${it.central}</b>${lotesHtml(it.prod.lotesEstoque)}` : "—"}</td>
    <td class="no-print acoes-linha">${it.prod ? `<button class="btn small primary" data-inc="${it.id}">➕ Repor</button>` : ""}${it.agora && !it.avulso ? `<button class="btn small" data-tir="${it.id}">➖ Tirar</button>` : ""}${podeConfirmar() ? `<button class="btn small" data-edi="${it.id}" title="${it.avulso ? "Mudar nome, foto e quantidades" : "Mudar quantidade ideal / crítico"}">✏</button><button class="btn small" data-tira="${it.id}" title="Tirar esta linha da ficha">🗑</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Nenhum item nesta sala ainda. Use <b>📝 Lista rápida</b> para ditar os itens ou <b>+ Adicionar item</b>.</td></tr>`}
  </tbody></table></div>`;
  v.querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { salaAtual = b.dataset.s; render(); }));
  v.insertAdjacentHTML("beforeend", `<div id="fHist" class="no-print"></div>`);
  v.querySelectorAll("[data-inc]").forEach((b) => (b.onclick = () => modalIncluirSala(itens.find((x) => x.id === b.dataset.inc))));
  v.querySelectorAll("[data-tir]").forEach((b) => (b.onclick = () => modalTirarSala(itens.find((x) => x.id === b.dataset.tir))));
  historicoReposicao();
  $("#fContar").onclick = () => { modalContagem(itens); $("#modal .modal-card").style.width = "min(760px,100%)"; };
  $("#fSaldo") && ($("#fSaldo").onclick = () => modalSaldoInicial(itens)); $("#fAdd") && ($("#fAdd").onclick = () => { modalConfigSala(null); }); $("#fLista") && ($("#fLista").onclick = modalListaRapida); $("#fLivre") && ($("#fLivre").onclick = () => modalItemLivre(null));
  v.querySelectorAll("[data-edi]").forEach((b) => (b.onclick = () => { const it = itens.find((x) => x.id === b.dataset.edi); it.avulso ? modalItemLivre(it) : modalConfigSala(it); }));
  v.querySelectorAll("[data-tira]").forEach((b) => (b.onclick = async () => { const it = itens.find((x) => x.id === b.dataset.tira); if (it.avulso) { if (!confirm(`Excluir “${it.nome}” da lista de ${nomeSala(salaAtual)}?`)) return; await deleteDoc(doc(db, "salas", salaAtual, "itens", it.id)); toast("Item excluído da lista."); return render(); } if (!confirm(`Tirar “${it.nome}” da ficha de ${nomeSala(salaAtual)}? (a quantidade que está na sala continua guardada)`)) return; await setDoc(doc(db, "salas", salaAtual, "itens", it.id), { ideal: 0 }, { merge: true }); render(); }));
}

// ✍ Item específico da sala (kit de instrumental, instrumental, campo operatório…): escrito à mão, com foto, SEM ligação com o estoque central
const TIPOS_LIVRES = ["Kit de instrumental", "Instrumental", "Campo operatório", "Outro"];
function modalItemLivre(it) {
  abrirModal(it ? `Editar item — ${it.nome}` : `Novo item — ${nomeSala(salaAtual)}`, `
    <p class="muted small">Este item <b>não mexe no estoque</b>. Serve para controlar o que deve ter na sala (com foto). Luvas e avental entram pelo botão “Incluir item do estoque”.</p>
    <label>Nome do item<input name="nome" required value="${esc(it?.nome || "")}" placeholder="Ex.: Kit de instrumental de castração"></label>
    <label>Tipo<select name="tipo">${TIPOS_LIVRES.map((t) => `<option ${it?.medida === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <div class="duas"><label>Quantidade ideal<input type="number" min="0" name="ideal" required value="${it?.ideal ?? ""}"></label><label>Alerta crítico (≤)<input type="number" min="0" name="critico" value="${it?.critico ?? 0}"></label></div>
    <label>Quantidade que tem agora<input type="number" min="0" name="qtd" required value="${it?.qtd ?? 0}"></label>
    <label>Foto (escolher arquivo ou tirar foto)<input type="file" name="arq" accept="image/*" capture="environment"></label>
    <label>…ou link de uma imagem<input name="url" placeholder="https://…" value="${esc(it?.fotoUrl || "")}"></label>
    ${it && (it.foto || it.fotoUrl) ? `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="tirar"> Remover a foto atual</label>` : ""}`,
  async (f, form) => {
    const arq = form.arq.files[0]; let foto = it?.foto || "", fotoUrl = it?.fotoUrl || "";
    if (f.tirar) { foto = ""; fotoUrl = ""; }
    if (arq) { foto = await comprimirFoto(arq); fotoUrl = ""; }
    else if (f.url && f.url.trim() && f.url.trim() !== (it?.fotoUrl || "")) { if (!/^https?:\/\//i.test(f.url.trim())) throw new Error("O link da imagem deve começar com http:// ou https://"); fotoUrl = f.url.trim(); foto = ""; }
    const id = it?.id || "x_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await setDoc(doc(db, "salas", salaAtual, "itens", id), { nome: f.nome.trim(), medida: f.tipo, ideal: Number(f.ideal), critico: Number(f.critico || 0), qtd: Number(f.qtd || 0), avulso: true, foto, fotoUrl, lotes: [] }, { merge: true });
    toast("Item salvo.");
  }, "Salvar item");
}

// ➖ Tirar da sala: escolhe o lote (validade), a quantidade e o destino — consumido, descartado ou perdido (limbo)
function modalTirarSala(it) {
  const lotes = (it.lotes || []).filter((l) => Number(l.qtd) > 0).sort((a, b) => a.validade.localeCompare(b.validade));
  abrirModal(`Tirar da sala — ${it.nome}`, `
    <p class="small">Sala: <b>${esc(nomeSala(salaAtual))}</b> · Tem agora: <b>${it.agora}</b></p>
    <label>De qual validade?<select name="val" required>${lotes.map((l) => `<option value="${esc(l.validade)}">${fmtData(l.validade)}${vencido(l.validade) ? " (vencido)" : ""} — ${l.qtd} un.</option>`).join("")}</select></label>
    <div class="duas"><label>Quantidade<input type="number" name="qtd" min="1" required></label>
    <label>O que houve?<select name="dest" required><option value="">— escolha —</option><option value="consumido">Consumido (uso normal)</option><option value="descartado">Descartado (não servia mais)</option><option value="limbo">Perdido / vencido (limbo)</option></select></label></div>
    <label>Quem fez<input name="resp" required value="${esc(usuario.nome)}"></label>`,
  async (f) => {
    if (!f.dest) throw new Error("Diga o que houve: consumido, descartado ou perdido.");
    await destinarLote({ prod: it.prod || { id: it.id, nome: it.nome }, local: salaAtual, validade: f.val, qtd: f.qtd, destino: f.dest, resp: f.resp, obs: "Ficha da sala (➖ Tirar)" });
    toast("Registrado.");
  }, "Registrar");
}

// Diferença entre o que o sistema tinha e o que você contou: sai da sala e vira consumido, descartado ou perdido (limbo) — assim dá para ver o que se perde e o que realmente se consome
async function ajusteSala({ prodId, nome, conta, destino, resp }) {
  let retirados = [];
  await runTransaction(db, async (t) => {
    const sref = doc(db, "salas", salaAtual, "itens", prodId), pref = doc(db, "produtos", prodId);
    const sd = (await t.get(sref)).data() || {}, ps = await t.get(pref); const dif = conta - total(sd.lotes); if (dif >= 0) return;
    const r = retirarFEFO(sd.lotes, -dif); retirados = r.retirados; t.update(sref, { lotes: r.lotes });
    if (destino === "limbo" && ps.exists()) { let l = ps.data().lotesLimbo || []; retirados.forEach((x) => (l = addLote(l, x.qtd, x.validade))); t.update(pref, { lotesLimbo: l }); }
  });
  for (const x of retirados) await log({ tipo: destino === "consumido" ? "consumo" : destino === "limbo" ? "limbo" : "descarte", produtoId: prodId, produtoNome: nome, qtd: x.qtd, validade: x.validade, local: salaAtual, responsavel: resp, obs: "Contagem na reposição" });
}

// Saldo inicial: lança o que já existe fisicamente na sala (quantidade + validade) SEM tirar do estoque central — para começar a usar o sistema
function modalSaldoInicial(itens) {
  if (!itens.length) return toast("Este setor ainda não tem itens. Use “+ Adicionar item” ou a Lista rápida primeiro.");
  abrirModal(`Saldo inicial — ${nomeSala(salaAtual)}`, `
    <p class="small">Digite o que <b>já está na sala</b> hoje, com a validade. Isto <b>não tira nada do estoque central</b> (serve para começar). Deixe em branco o que não quiser lançar. Se um item tem validades diferentes, use as duas colunas de lote.</p>
    <label>Como lançar<select name="modo"><option value="somar">Somar ao que o sistema já tem</option><option value="substituir">Substituir (vale o que eu contei agora)</option></select></label>
    <table class="tab-contagem"><thead><tr><th>Item</th><th>No sistema</th><th>Qtd.</th><th>Validade</th><th>2º lote: qtd.</th><th>validade</th></tr></thead><tbody>
    ${itens.map((it) => it.avulso ? `<tr><td><b>${esc(it.nome)}</b> <span class="tag">sem estoque</span></td><td>${Number(it.qtd || 0)}</td><td><input type="number" min="0" name="q_${it.id}" style="width:70px"></td><td class="muted small" colspan="3">sem validade</td></tr>` : `<tr><td><b>${esc(it.nome)}</b></td><td>${total(it.lotes)}</td><td><input type="number" min="0" name="q_${it.id}" style="width:70px"></td><td><input type="date" name="v_${it.id}"></td><td><input type="number" min="0" name="q2_${it.id}" style="width:70px"></td><td><input type="date" name="v2_${it.id}"></td></tr>`).join("")}</tbody></table>`,
  async (f) => {
    let n = 0;
    for (const it of itens) {
      if (it.avulso) { const q = f["q_" + it.id]; if (q === "" || q === undefined) continue; const novo = (f.modo === "substituir" ? 0 : Number(it.qtd || 0)) + Number(q); await setDoc(doc(db, "salas", salaAtual, "itens", it.id), { qtd: novo }, { merge: true }); await log({ tipo: "saldo_inicial", produtoId: it.id, produtoNome: it.nome, qtd: Number(q), local: salaAtual, responsavel: usuario.nome, obs: "Saldo inicial da sala (item sem estoque)" }); n++; continue; }
      const lots = [[f["q_" + it.id], f["v_" + it.id]], [f["q2_" + it.id], f["v2_" + it.id]]].map(([q, v]) => ({ qtd: Number(q || 0), validade: v })).filter((l) => l.qtd > 0);
      if (!lots.length) continue; if (lots.some((l) => !l.validade)) throw new Error(`Informe a validade de ${it.nome}.`);
      await runTransaction(db, async (t) => { const ref = doc(db, "salas", salaAtual, "itens", it.id), d = (await t.get(ref)).data() || {};
        let lotes = f.modo === "substituir" ? [] : d.lotes || []; lots.forEach((l) => (lotes = addLote(lotes, l.qtd, l.validade))); t.set(ref, { lotes }, { merge: true }); });
      for (const l of lots) await log({ tipo: "saldo_inicial", produtoId: it.id, produtoNome: it.nome, qtd: l.qtd, validade: l.validade, local: salaAtual, responsavel: usuario.nome, obs: "Saldo inicial da sala" }); n++;
    }
    if (!n) throw new Error("Digite a quantidade de pelo menos um item.");
    toast(`${n} item(ns) lançados na sala.`);
  }, "Lançar saldo");
  $("#modal .modal-card").style.width = "min(900px,100%)";
}

// Últimas reposições da sala (alimenta o relatório semanal)
async function historicoReposicao() {
  const box = $("#fHist"); if (!box) return;
  const s = await getDocs(query(collection(db, "movimentos"), where("local", "==", salaAtual), limit(300)));
  const ms = s.docs.map((d) => d.data()).filter((m) => ["reposicao", "ajuste"].includes(m.tipo) && m.data?.toDate).sort((a, b) => b.data.toDate() - a.data.toDate()).slice(0, 15);
  if ($("#fHist") !== box) return;
  box.innerHTML = `<h3>Últimas reposições — ${esc(nomeSala(salaAtual))}</h3><div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Item</th><th>Qtd.</th><th>Validade</th><th>Quem</th></tr></thead><tbody>${ms.map((m) => `<tr><td class="small">${m.data.toDate().toLocaleString("pt-BR")}</td><td>${esc(m.produtoNome)}${m.tipo === "ajuste" ? ' <span class="tag neutro">ajuste de contagem</span>' : ""}</td><td>${esc(m.qtd)}</td><td>${m.validade ? fmtData(m.validade) : "—"}</td><td>${esc(m.responsavel || m.usuarioNome || "")}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nenhuma ainda.</td></tr>`}</tbody></table></div><p class="muted small">O resumo por semana está em Relatórios → Relatório semanal de reposição.</p>`;
}

// ➕ Incluir numa linha da ficha: escolhe do estoque central qual lote (validade) e quanto vai para a sala; opcionalmente corrige a contagem
function modalIncluirSala(it) {
  if (it.controlado) return toast("Item controlado: use a Retirada do estoque (com receita/paciente).");
  const central = (it.prod.lotesEstoque || []).filter((l) => Number(l.qtd) > 0).sort((a, b) => a.validade.localeCompare(b.validade));
  abrirModal(`Incluir na sala — ${it.nome}`, `
    <p class="small">Sala: <b>${esc(nomeSala(salaAtual))}</b> · Ideal: <b>${it.ideal}</b> · No sistema: <b>${it.agora}</b> ${lotesHtml(it.lotes)}</p>
    <div class="duas"><label>Contei na sala agora<input type="number" min="0" id="icConta" required placeholder="${it.agora}"></label><label>Validade do que sobrou a mais (só se contou mais que o sistema)<input type="date" id="icValEx"></label></div>
    <label id="icDestL" class="hidden">O que houve com o que saiu da sala?<select id="icDest"><option value="">— o que houve? —</option><option value="consumido">Consumido (uso normal)</option><option value="descartado">Descartado (não servia mais)</option><option value="limbo">Perdido / vencido (limbo)</option></select></label>
    <p class="small" id="icFalta"></p>
    <h4 style="margin:6px 0">Do estoque central — escolha o lote (validade) e a quantidade</h4>
    <table style="width:100%"><thead><tr><th>Validade</th><th>Disponível</th><th>Levar para a sala</th></tr></thead><tbody>${central.map((l) => `<tr><td class="${vencido(l.validade) ? "vencido" : ""}">${fmtData(l.validade)}${vencido(l.validade) ? " (vencido)" : ""}</td><td>${l.qtd}</td><td><input type="number" min="0" max="${l.qtd}" data-lote="${esc(l.validade)}" data-disp="${l.qtd}" ${vencido(l.validade) ? "disabled" : ""}></td></tr>`).join("") || `<tr><td colspan="3" class="muted">Sem estoque central deste item.</td></tr>`}</tbody></table>
    <div class="barra"><button type="button" class="btn" id="icSug">Sugerir (vence primeiro)</button></div>
    <label>Quem fez<input name="resp" required value="${esc(usuario.nome)}"></label>`,
  async (f) => {
    const escolhas = [...$("#modalCorpo").querySelectorAll("input[data-lote]")].map((i) => [i.dataset.lote, Number(i.value || 0)]).filter(([, q]) => q > 0);
    const conta = $("#icConta").value === "" ? null : Number($("#icConta").value), valEx = $("#icValEx").value;
    if (conta === null) throw new Error("Digite quanto você contou na sala.");
    if (!escolhas.length && conta === it.agora) throw new Error("Informe a quantidade de pelo menos um lote para repor.");
    let ajuste = 0;
    if (conta !== null && conta < it.agora) { const dest = $("#icDest").value; if (!dest) throw new Error(`Faltam ${it.agora - conta} na sala: diga o que houve (consumido, descartado ou perdido).`); await ajusteSala({ prodId: it.prod.id, nome: it.nome, conta, destino: dest, resp: f.resp }); }
    await runTransaction(db, async (t) => {
      const pref = doc(db, "produtos", it.prod.id), sref = doc(db, "salas", salaAtual, "itens", it.prod.id);
      const pd = (await t.get(pref)).data(), sd = (await t.get(sref)).data() || {};
      let cen = (pd.lotesEstoque || []).map((x) => ({ ...x })), sala = sd.lotes || [];
      const atual = total(sala);
      if (conta !== null && conta !== atual) { ajuste = conta - atual;
        if (ajuste < 0) sala = retirarFEFO(sala, -ajuste).lotes; else { if (!valEx) throw new Error("Contou mais que o sistema: informe a validade do que sobrou a mais."); sala = addLote(sala, ajuste, valEx); } }
      for (const [val, q] of escolhas) { const l = cen.find((x) => x.validade === val); if (!l || Number(l.qtd) < q) throw new Error(`Estoque insuficiente no lote ${fmtData(val)}.`); l.qtd = Number(l.qtd) - q; if (pd.tipo !== "consumo") sala = addLote(sala, q, val); }
      t.update(pref, { lotesEstoque: cen.filter((x) => Number(x.qtd) > 0) });
      if (pd.tipo !== "consumo") t.set(sref, { nome: pd.nome, medida: pd.medida, controlado: !!pd.controlado, lotes: sala, ideal: sd.ideal ?? 0, critico: sd.critico ?? 0, ultimaReposicao: { por: f.resp, em: hoje() } }, { merge: true });
    });
    if (ajuste) await log({ tipo: "ajuste", produtoId: it.prod.id, produtoNome: it.nome, qtd: ajuste, local: salaAtual, responsavel: f.resp, obs: "Contagem da ficha de reposição" });
    for (const [val, q] of escolhas) await log({ tipo: it.prod.tipo === "consumo" ? "consumo" : "reposicao", produtoId: it.prod.id, produtoNome: it.nome, qtd: q, validade: val, local: salaAtual, responsavel: f.resp, obs: "Ficha de reposição (➕ Incluir)" });
    toast("Incluído na sala.");
  }, "Incluir na sala");
  const ins = () => [...$("#modalCorpo").querySelectorAll("input[data-lote]:not(:disabled)")];
  const faltaCalc = () => { $("#icDestL").classList.toggle("hidden", !($("#icConta").value !== "" && Number($("#icConta").value) < it.agora)); const c = $("#icConta").value === "" ? it.agora : Number($("#icConta").value); const falta = Math.max(0, Number(it.ideal) - c); const lev = ins().reduce((s, i) => s + Number(i.value || 0), 0);
    $("#icFalta").innerHTML = `Falta para o ideal: <b>${falta}</b> · Levando: <b>${lev}</b> · Ficará com <b>${c + lev}</b> na sala.`; return falta; };
  $("#icSug").onclick = () => { let resta = faltaCalc(); ins().forEach((i) => { const q = Math.min(resta, Number(i.dataset.disp)); i.value = q > 0 ? q : ""; resta -= Math.max(0, q); }); faltaCalc(); };
  $("#modalCorpo").oninput = faltaCalc; faltaCalc();
}

async function telaSemanal(v) {
  semRef ||= hoje();
  v.innerHTML = `<div class="card no-print" style="margin-bottom:14px"><h2 style="margin-top:0">Relatório semanal de reposição</h2>
    <p class="muted small">Soma tudo que foi reposto nos setores (pela Ficha de reposição ou pela retirada do estoque) na semana de segunda a domingo, comparada às 3 semanas anteriores.</p>
    <div class="duas"><label>Semana que contém o dia<input type="date" id="sRef" value="${semRef}"></label>
    <label>Setor<select id="sSala"><option value="">Todos os setores</option>${opts(SALAS, semSala)}</select></label></div>
    <div class="barra"><button class="btn primary" id="sGerar">Gerar</button><button class="btn" id="sCsv">Exportar CSV (Excel)</button><button class="btn" onclick="print()">Imprimir / PDF</button></div></div><div id="sRes"></div>`;
  let linhas = [], rotulos = [];
  const dm = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const gerar = async () => {
    semRef = $("#sRef").value || hoje(); semSala = $("#sSala").value;
    const ref = new Date(semRef + "T12:00:00"), seg = new Date(ref); seg.setDate(ref.getDate() - ((ref.getDay() + 6) % 7)); seg.setHours(0, 0, 0, 0);
    const base = new Date(seg); base.setDate(seg.getDate() - 21); const fim = new Date(seg); fim.setDate(seg.getDate() + 7);
    const snap = await getDocs(query(collection(db, "movimentos"), where("data", ">=", Timestamp.fromDate(base)), where("data", "<", Timestamp.fromDate(fim))));
    const movs = snap.docs.map((d) => d.data()).filter((m) => m.tipo === "reposicao" && m.data?.toDate && (!semSala || m.local === semSala));
    const ini = [0, 1, 2, 3].map((i) => { const a = new Date(base); a.setDate(base.getDate() + 7 * i); return a; });
    const domingo = new Date(seg); domingo.setDate(seg.getDate() + 6);
    rotulos = [`${dm(ini[0])}`, `${dm(ini[1])}`, `${dm(ini[2])}`, `${dm(seg)}–${dm(domingo)}`];
    const mp = {}, pessoas = {}, setores = {};
    movs.forEach((m) => { const i = Math.floor((m.data.toDate() - base) / (7 * 864e5)); if (i < 0 || i > 3) return; const q = Number(m.qtd || 0);
      const x = (mp[m.produtoId || m.produtoNome] ??= { nome: m.produtoNome, sem: [0, 0, 0, 0], salas: new Set() }); x.sem[i] += q; x.salas.add(nomeSala(m.local));
      if (i === 3) { const pe = m.responsavel || m.usuarioNome || "—"; pessoas[pe] = (pessoas[pe] || 0) + q; setores[nomeSala(m.local)] = (setores[nomeSala(m.local)] || 0) + q; } });
    linhas = Object.values(mp).map((x) => ({ ...x, media: (x.sem[0] + x.sem[1] + x.sem[2]) / 3 })).sort((a, b) => b.sem[3] - a.sem[3] || b.media - a.media);
    const totalSem = linhas.reduce((t, x) => t + x.sem[3], 0), top = linhas[0]?.sem[3] ? linhas[0] : null;
    const tend = (x) => (!x.media && x.sem[3] ? "novo" : x.media && x.sem[3] > x.media * 1.3 ? "↑ subiu" : x.media && x.sem[3] < x.media * 0.7 ? "↓ caiu" : "=");
    const mini = (obj, tit) => `<div class="card"><b>${tit}</b><table><tbody>${Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${esc(k)}</td><td><b>${n}</b></td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody></table></div>`;
    $("#sRes").innerHTML = `<h2>Reposição da semana ${esc(rotulos[3])}${semSala ? " · " + esc(nomeSala(semSala)) : ""}</h2>
      <p class="muted small">Gerado em ${new Date().toLocaleString("pt-BR")} por ${esc(usuario.nome)}</p>
      <div class="grid"><div class="card kpi"><span class="muted">Unidades repostas</span><b>${totalSem}</b></div><div class="card kpi"><span class="muted">Itens diferentes</span><b>${linhas.filter((x) => x.sem[3]).length}</b></div>
      <div class="card kpi"><span class="muted">Mais saiu</span><b style="font-size:1rem">${top ? esc(top.nome) : "—"}</b>${top ? `<span class="small">${top.sem[3]} un.</span>` : ""}</div></div>
      <div class="grid" style="margin:12px 0">${mini(setores, "Por setor (semana)")}${mini(pessoas, "Por pessoa (semana)")}</div>
      <div class="tabela-wrap"><table><thead><tr><th>Item</th><th>Setor(es)</th><th>Sem. ${esc(rotulos[0])}</th><th>Sem. ${esc(rotulos[1])}</th><th>Sem. ${esc(rotulos[2])}</th><th>Semana ${esc(rotulos[3])}</th><th>Média 3 sem.</th><th></th></tr></thead><tbody>
      ${linhas.map((x) => `<tr><td><b>${esc(x.nome)}</b></td><td class="small">${esc([...x.salas].join(", "))}</td><td>${x.sem[0]}</td><td>${x.sem[1]}</td><td>${x.sem[2]}</td><td><b>${x.sem[3]}</b></td><td>${x.media.toFixed(1).replace(".", ",")}</td><td>${tend(x)}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Nenhuma reposição registrada neste período.</td></tr>`}</tbody></table></div>`;
  };
  $("#sGerar").onclick = () => gerar().catch((e) => ($("#sRes").innerHTML = `<p class="erro">${esc(e.message)}</p>`));
  $("#sCsv").onclick = () => {
    if (!linhas.length) return toast("Gere o relatório primeiro.");
    const csv = [["Item", "Setores", ...rotulos.map((r, i) => (i < 3 ? "Sem. " : "Semana ") + r), "Média 3 sem."].join(";"), ...linhas.map((x) => [x.nome, [...x.salas].join(", "), ...x.sem, x.media.toFixed(1).replace(".", ",")].map((c) => String(c).replace(/;/g, ",")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `reposicao_semanal_${semRef}.csv`; a.click();
  };
  $("#sGerar").onclick();
}

/* ================= PEDIDO ACUMULADO ================= */
const refPedido = () => doc(db, "config", "pedidoAberto");
async function carregarPedidoAberto() { const d = await getDoc(refPedido()); pedidoAberto = d.exists() ? d.data().itens || {} : {}; return pedidoAberto; }
async function salvarPedidoAberto(mudar) {
  await runTransaction(db, async (t) => { const d = await t.get(refPedido()); const it = { ...(d.exists() ? d.data().itens || {} : {}) }; mudar(it);
    Object.keys(it).forEach((k) => !(it[k] > 0) && delete it[k]); t.set(refPedido(), { itens: it, atualizadoPor: usuario.nome, atualizadoEm: serverTimestamp() }); pedidoAberto = it; });
}
function modalIncluirPedido(p) {
  const sug = Math.max(1, Number(p.ideal || 0) - total(p.lotesEstoque));
  abrirModal(`🛒 Incluir no pedido — ${p.nome}`, `<p class="muted small">${esc(p.categoria)} · em estoque: <b>${total(p.lotesEstoque)}</b> · ideal: ${p.ideal ?? "—"}${pedidoAberto[p.id] ? ` · <b>já no pedido: ${pedidoAberto[p.id]}</b>` : ""}</p>
    <label>Quantidade a somar ao pedido (${esc(p.medida)})<input type="number" min="1" name="qtd" required value="${sug}"></label>`,
  async (f) => { await salvarPedidoAberto((it) => (it[p.id] = (Number(it[p.id]) || 0) + Number(f.qtd))); toast(`Somado ao pedido: ${pedidoAberto[p.id]} ${p.medida}.`); }, "Incluir");
}

/* ================= PEDIDO ================= */
async function telaPedido(v) {
  await Promise.all([carregarProdutos(), carregarPedidoAberto()]);
  pedidoAtual = { ...pedidoAberto };
  const sugeridos = new Set();
  produtos.filter((p) => !p.naoComprar && total(p.lotesEstoque) <= Number(p.minimo || 0) && !(p.id in pedidoAtual))
    .forEach((p) => { pedidoAtual[p.id] = Math.max(1, Number(p.ideal || 0) - total(p.lotesEstoque)); sugeridos.add(p.id); });
  const forn = (await getDocs(collection(db, "fornecedores"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  let fornL = [], fornC = []; try { fornL = (await getDocs(collection(db, "fornLista"))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.telefone); fornC = (await getDocs(collection(db, "fornCat"))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) {}
  const doCat = (x, cat) => (fornC.find((c) => c.id === x.catId)?.dist || []).includes?.(cat) || false;
  const compras = (await getDocs(collection(db, "listaCompras"))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !["Entregue", "Cancelado"].includes(c.status));
  const grupos = {};
  Object.entries(pedidoAtual).forEach(([id, q]) => { const p = produtos.find((x) => x.id === id); if (p) (grupos[p.categoria] ??= []).push({ p, q }); });
  v.innerHTML = `
  <div class="barra"><h2>Fazer pedido</h2>
    <select id="addProd"><option value="">+ Adicionar produto ao pedido…</option>${produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select>
    <button class="btn" id="folha">🖨 Folha do pedido</button><button class="btn" id="limpar">Limpar pedido</button></div>
  <p class="muted small">Aqui somam os itens que a equipe incluiu com <b>🛒 Incluir no pedido</b> no Estoque, separados por categoria. Itens marcados como <span class="tag alerta">sugestão</span> estão abaixo do mínimo e entram automaticamente. Ajuste e envie para cada distribuidora.</p>
  ${Object.keys(grupos).length ? Object.entries(grupos).map(([cat, itens]) => {
    const fs = forn.filter((f) => f.distribuidora === cat);
    return `<div class="card" style="margin-bottom:14px"><h3>${esc(cat)}</h3>
      <table><thead><tr><th>Produto</th><th>Marca</th><th>Em estoque</th><th>Ideal</th><th>Pedir</th><th></th></tr></thead><tbody>
      ${itens.map(({ p, q }) => `<tr><td>${esc(p.nome)}${sugeridos.has(p.id) ? ` <span class="tag alerta">sugestão</span>` : ""}</td><td>${esc(p.marca || "")}</td><td>${total(p.lotesEstoque)}</td><td>${p.ideal}</td>
        <td><input type="number" min="1" value="${q}" data-q="${p.id}" style="width:80px"> ${esc(p.medida)}</td>
        <td><button class="btn small danger" data-rm="${p.id}">Remover</button></td></tr>`).join("")}
      </tbody></table>
      <div class="barra" style="margin-top:10px">${fs.length ? fs.map((f) => `
        <span><b>${esc(f.nome)}</b></span>
        ${f.whatsapp ? `<button class="btn small primary" data-env="wa" data-cat="${esc(cat)}" data-f="${f.id}">WhatsApp</button>` : ""}
        ${f.email ? `<button class="btn small" data-env="mail" data-cat="${esc(cat)}" data-f="${f.id}">E-mail</button>` : ""}`).join("")
        : `<span class="muted small">Nenhum fornecedor cadastrado para esta distribuidora. ${isMaster() ? `<a href="#fornecedores">Cadastrar</a>` : ""}</span>`}
        <button class="btn small" data-env="copiar" data-cat="${esc(cat)}">Copiar texto</button></div>
      ${fornL.length ? `<details style="margin-top:8px" ${fornL.some((x) => doCat(x, cat)) ? "open" : ""}><summary><b>Vendedores cadastrados</b> (Fornecedores) — pode mandar para vários</summary>
        ${[...fornL].sort((x, y) => (doCat(y, cat) - doCat(x, cat)) || (y.importante ? 1 : 0) - (x.importante ? 1 : 0) || x.nome.localeCompare(y.nome, "pt")).map((x) => `<div class="barra" style="margin:4px 0"><span>${doCat(x, cat) ? "📌 " : ""}${x.importante ? "⭐ " : ""}<b>${esc(x.nome)}</b>${x.contato ? " — " + esc(x.contato) : ""} <span class="muted small">${esc(x.telefone)}</span>${x.obs ? `<div class="muted small">${esc(x.obs)}</div>` : ""}</span>
          <button class="btn small primary" data-envl="${x.id}" data-cat="${esc(cat)}">WhatsApp</button></div>`).join("")}</details>` : ""}</div>`;
  }).join("") : `<p class="muted">Nenhum item no pedido. 👍</p>`}
  ${compras.length ? `<div class="card"><h3>🛍️ Compras em marketplace (Shopee e similares)</h3><table><thead><tr><th>Item</th><th>Plataforma</th><th>Status</th><th>Obs.</th><th></th></tr></thead><tbody>
    ${compras.map((c) => `<tr><td>${esc(c.item)}${c.link ? ` <a href="${esc(c.link)}" target="_blank">🔗</a>` : ""}</td><td>${esc(c.plataforma)}</td><td><select data-cs="${c.id}">${opts(["A comprar", "Comprado", "Entregue", "Cancelado"], c.status)}</select></td><td class="small">${esc(c.obs)}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  v.querySelectorAll("[data-cs]").forEach((s) => (s.onchange = async () => { await updateDoc(doc(db, "listaCompras", s.dataset.cs), { status: s.value }); toast("Status salvo."); }));
  v.querySelectorAll("[data-q]").forEach((i) => (i.onchange = async () => { pedidoAtual[i.dataset.q] = Number(i.value); await salvarPedidoAberto((it) => (it[i.dataset.q] = Number(i.value))); toast("Quantidade salva."); }));
  v.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => { await salvarPedidoAberto((it) => delete it[b.dataset.rm]); render(); }));
  $("#addProd").onchange = async (e) => { const p = produtos.find((x) => x.id === e.target.value); if (p) { await salvarPedidoAberto((it) => (it[p.id] = (Number(it[p.id]) || 0) + Math.max(1, Number(p.ideal || 0) - total(p.lotesEstoque)))); render(); } };
  $("#limpar").onclick = async () => { if (!confirm("Esvaziar o pedido acumulado?")) return; await salvarPedidoAberto((it) => Object.keys(it).forEach((k) => delete it[k])); render(); };
  $("#folha").onclick = () => docImpressao(`<div class="cab"><b>${esc(CLINICA.nome)}</b></div><h1>Folha de pedido — ${fmtData(hoje())}</h1>
    ${Object.entries(grupos).sort().map(([cat, its]) => `<h3 style="color:#0d3c78;border-bottom:2px solid #1565c0;margin-top:18px">${esc(cat)}</h3>
      <table><tr><th align="left">Produto</th><th align="left">Marca</th><th>Qtd</th><th>Medida</th><th>✓</th></tr>
      ${its.map(({ p }) => `<tr><td>${esc(p.nome)}</td><td>${esc(p.marca || "")}</td><td align="center"><b>${pedidoAtual[p.id]}</b></td><td align="center">${esc(p.medida)}</td><td align="center">☐</td></tr>`).join("")}</table>`).join("")}
    <p style="margin-top:30px"><small>Gerado por ${esc(usuario.nome)} em ${new Date().toLocaleString("pt-BR")}</small></p>`, "a4", "Folha de pedido");
  v.querySelectorAll("[data-envl]").forEach((b) => (b.onclick = async () => {
    const cat = b.dataset.cat, itens = grupos[cat], x = fornL.find((y) => y.id === b.dataset.envl); if (!x) return;
    const linhas = itens.map(({ p }) => `• ${p.nome}${p.marca ? " (" + p.marca + ")" : ""} — ${pedidoAtual[p.id]} ${p.medida}`);
    const texto = `Olá${x.contato ? " " + x.contato : " " + x.nome}! Segue pedido (${fmtData(hoje())}):\n\n${linhas.join("\n")}\n\nFavor confirmar disponibilidade, valores e prazo. Obrigado!`;
    window.open(`https://wa.me/${(x.telefone.replace(/\D/g, "").length <= 11 ? "55" : "") + x.telefone.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`, "_blank");
    await addDoc(collection(db, "pedidos"), { distribuidora: cat, fornecedor: x.nome + (x.contato ? " / " + x.contato : ""), itens: itens.map(({ p }) => ({ produtoId: p.id, nome: p.nome, qtd: pedidoAtual[p.id] })), por: usuario.nome, data: serverTimestamp() });
    toast("Enviado e registrado. Pode enviar a outro vendedor também; depois use Remover para tirar do pedido.");
  }));
  v.querySelectorAll("[data-env]").forEach((b) => (b.onclick = async () => {
    const cat = b.dataset.cat, itens = grupos[cat]; const f = forn.find((x) => x.id === b.dataset.f);
    const linhas = itens.map(({ p }) => `• ${p.nome}${p.marca ? " (" + p.marca + ")" : ""} — ${pedidoAtual[p.id]} ${p.medida}`);
    const texto = `Olá${f ? " " + f.nome : ""}! Segue pedido (${fmtData(hoje())}):\n\n${linhas.join("\n")}\n\nFavor confirmar disponibilidade, valores e prazo. Obrigado!`;
    if (b.dataset.env === "copiar") { await navigator.clipboard.writeText(texto); return toast("Texto copiado."); }
    if (b.dataset.env === "wa") window.open(`https://wa.me/${f.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`, "_blank");
    if (b.dataset.env === "mail") location.href = `mailto:${f.email}?subject=${encodeURIComponent("Pedido de compra - " + fmtData(hoje()))}&body=${encodeURIComponent(texto)}`;
    await addDoc(collection(db, "pedidos"), { distribuidora: cat, fornecedor: f?.nome || "", itens: itens.map(({ p }) => ({ produtoId: p.id, nome: p.nome, qtd: pedidoAtual[p.id] })), por: usuario.nome, data: serverTimestamp() });
    if (confirm(`Pedido de "${cat}" enviado. Tirar esses itens do pedido acumulado?`)) { await salvarPedidoAberto((it) => itens.forEach(({ p }) => delete it[p.id])); render(); }
    toast("Pedido registrado no histórico.");
  }));
}

/* ================= FORNECEDORES (master) ================= */
async function telaFornecedores(v) {
  if (!isMaster()) return (v.innerHTML = "<p>Acesso restrito ao master.</p>");
  const fs = (await getDocs(collection(db, "fornecedores"))).docs.map((d) => ({ id: d.id, ...d.data() })), volantes = (await carregarProfissionais()).filter((p) => p.tipo === "Volante / prestador");
  v.innerHTML = `<div class="card"><h3 style="margin-top:0">Fornecedores de serviços — médicos volantes</h3><p class="muted small">Quem faz ultrassom, raio-X, eco, anestesia etc. na clínica. O cadastro é em <a href="#profissionais">Profissionais</a>; aqui você vai direto aos serviços e ao fechamento de cada um.</p>${volantes.map((p) => `<button class="btn small" data-vol="${esc(p.nome)}">${esc(p.nome)}</button>`).join(" ") || "<span class=\"muted small\">Nenhum volante cadastrado.</span>"}</div>
  <div class="barra"><h2>Fornecedores (produtos)</h2><button class="btn primary" id="novoF">+ Novo fornecedor</button></div>
  <table><thead><tr><th>Nome</th><th>Distribuidora</th><th>WhatsApp</th><th>E-mail</th><th></th></tr></thead><tbody>
  ${fs.map((f) => `<tr><td>${esc(f.nome)}</td><td>${esc(f.distribuidora)}</td><td>${esc(f.whatsapp || "")}</td><td>${esc(f.email || "")}</td>
    <td class="acoes-linha"><button class="btn small" data-e="${f.id}">Editar</button><button class="btn small danger" data-x="${f.id}">Excluir</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nenhum fornecedor.</td></tr>`}
  </tbody></table>`;
  const modal = (f = {}) => abrirModal(f.id ? "Editar fornecedor" : "Novo fornecedor", `
    <label>Nome<input name="nome" required value="${esc(f.nome)}"></label>
    <label>Distribuidora<select name="distribuidora">${opts(DISTRIBUIDORAS, f.distribuidora)}</select></label>
    <label>WhatsApp (com DDD, ex.: 5511999998888)<input name="whatsapp" value="${esc(f.whatsapp)}"></label>
    <label>E-mail<input type="email" name="email" value="${esc(f.email)}"></label>`,
    async (d) => { f.id ? await updateDoc(doc(db, "fornecedores", f.id), d) : await addDoc(collection(db, "fornecedores"), d); toast("Fornecedor salvo."); });
  $("#novoF").onclick = () => modal();
  v.querySelectorAll("[data-vol]").forEach((b) => (b.onclick = () => { planF.med = b.dataset.vol; location.hash = "#prestadores"; }));
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modal(fs.find((x) => x.id === b.dataset.e))));
  v.querySelectorAll("[data-x]").forEach((b) => (b.onclick = async () => { if (confirm("Excluir fornecedor?")) { await deleteDoc(doc(db, "fornecedores", b.dataset.x)); render(); } }));
}

/* ================= USUÁRIOS (master) ================= */
async function telaUsuarios(v) {
  if (!podeUsuarios()) return (v.innerHTML = "<p>Acesso restrito.</p>");
  const meuNivel = nivelDe(usuario), abaixo = (u) => isMaster() || (u.role !== "master" && nivelDe(u) < meuNivel && u.id !== usuario.uid), cargosPermitidos = CARGOS.filter((c) => isMaster() || nivelDe({ cargo: c.id }) < meuNivel);
  const us = (await getDocs(collection(db, "users"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>Usuários</h2><button class="btn primary" id="novoU">+ Novo usuário</button></div>
  <table><thead><tr><th>Nome</th><th>E-mail</th><th>Cargo</th><th>Perfil</th><th>Situação</th><th></th></tr></thead><tbody>
  ${us.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${abaixo(u) ? `<select data-cg="${u.id}" class="small"><option value="">— definir —</option>${opts(cargosPermitidos, u.cargo)}</select>` : esc((CARGOS.find((c) => c.id === u.cargo) || {}).nome || "—")}</td><td>${u.role === "master" ? "Chefe" : u.role}</td><td>${u.ativo ? `<span class="tag ok">Ativo</span>` : `<span class="tag critico">Bloqueado</span>`}</td>
    <td class="acoes-linha">${u.id === usuario.uid ? "<span class='muted small'>você</span>" : abaixo(u) ? `<button class="btn small" data-t="${u.id}">${u.ativo ? "Bloquear acesso" : "Ativar"}</button>
    <select data-r="${u.id}" class="small">${opts(isMaster() ? ["usuario", "estoquista", "master"] : ["usuario", "estoquista"], u.role)}</select>
    <button class="btn small" data-wz="${u.id}" title="WhatsApp (usado nos avisos de reunião)">📱 ${u.whatsapp ? esc(u.whatsapp) : "WhatsApp"}</button><button class="btn small" data-s="${esc(u.email)}">Enviar redefinição de senha</button>` : "<span class='muted small'>nível acima do seu</span>"}</td></tr>`).join("")}
  </tbody></table>`;
  $("#novoU").onclick = () => abrirModal("Novo usuário", `
    <label>Nome<input name="nome" required></label>
    <label>E-mail<input type="email" name="email" required></label>
    <label>Senha inicial (mín. 6 caracteres)<input name="senha" required minlength="6"></label>
    <label>Cargo<select name="cargo" ${isMaster() ? "" : "required"}><option value="">— definir depois —</option>${opts(cargosPermitidos)}</select></label>
    <label>Perfil<select name="role"><option value="usuario">Usuário (lançamentos ficam pendentes)</option><option value="estoquista">Estoquista (confirma entradas e retiradas)</option>${isMaster() ? `<option value="master">Chefe (master)</option>` : ""}</select></label>`,
    async (f) => {
      // App secundário: cria o login sem deslogar o master
      const sec = initializeApp(firebaseConfig, "sec" + Date.now());
      try {
        let cred;
        try { cred = await createUserWithEmailAndPassword(getAuth(sec), f.email, f.senha); }
        catch (e1) { // e-mail já tem login (cadastro anterior que ficou pela metade): reaproveita se a senha for a mesma
          if (e1.code !== "auth/email-already-in-use") throw e1;
          try { cred = await signInWithEmailAndPassword(getAuth(sec), f.email, f.senha); }
          catch { throw new Error("Este e-mail já tem um login criado antes (mas sem ficha na equipe). Digite a MESMA senha usada naquela tentativa, ou apague esse e-mail em Firebase → Authentication → Users e cadastre de novo."); } }
        if ((await getDoc(doc(db, "users", cred.user.uid))).exists()) throw new Error("Este e-mail já está cadastrado na equipe.");
        await setDoc(doc(db, "users", cred.user.uid), { nome: f.nome, email: f.email, role: f.role, cargo: f.cargo, ativo: true, criadoEm: serverTimestamp() });
        await signOut(getAuth(sec));
      } catch (e) { throw new Error(e.code === "auth/email-already-in-use" ? "Este e-mail já está cadastrado." : e.message); }
      finally { await deleteApp(sec); }
      toast("Usuário criado.");
    });
  const u = (id) => us.find((x) => x.id === id);
  v.querySelectorAll("[data-t]").forEach((b) => (b.onclick = async () => { await updateDoc(doc(db, "users", b.dataset.t), { ativo: !u(b.dataset.t).ativo }); render(); }));
  v.querySelectorAll("select[data-r]").forEach((sel) => (sel.onchange = async () => { await updateDoc(doc(db, "users", sel.dataset.r), { role: sel.value }); toast("Perfil alterado."); render(); }));
  v.querySelectorAll("select[data-cg]").forEach((sel) => (sel.onchange = async () => { await updateDoc(doc(db, "users", sel.dataset.cg), { cargo: sel.value }); toast("Cargo alterado."); }));
  v.querySelectorAll("[data-wz]").forEach((b) => (b.onclick = async () => { const u = us.find((x) => x.id === b.dataset.wz), n = prompt("WhatsApp de " + u.nome + " (com DDD):", u.whatsapp || ""); if (n === null) return; try { await updateDoc(doc(db, "users", u.id), { whatsapp: n.trim() }); toast("Número salvo."); render(); } catch (e) { toast("Sem permissão: " + e.message); } }));
  v.querySelectorAll("[data-s]").forEach((b) => (b.onclick = async () => { await sendPasswordResetEmail(auth, b.dataset.s); toast("E-mail de redefinição enviado."); }));
}

/* ================= SOLICITAÇÕES DE REPOSIÇÃO ================= */
const corStatus = (s) => ({ Pendente: "critico", "Em andamento": "alerta", Atendida: "ok", Recusada: "neutro", Solicitado: "critico", Coletado: "alerta", "Enviado ao laboratório": "alerta", "Resultado disponível": "ok", "Entregue ao tutor": "neutro", Cancelado: "neutro" }[s] || "neutro");
const fmtTs = (ts) => (ts?.toDate ? ts.toDate().toLocaleString("pt-BR") : "");

async function atualizarBadge() {
  try {
    const s = await getDocs(query(collection(db, "solicitacoes"), where("status", "==", "Pendente")));
    const b = $("#badgeSol"); b.textContent = s.size; b.classList.toggle("hidden", !s.size);
    if (podeConfirmar()) { const pd = await getDocs(query(collection(db, "pendencias"), where("status", "==", "Pendente"))); const a = $("#badgeAlerta"); if (pd.size) { a.textContent = pd.size + " pend."; a.classList.remove("hidden"); } }
  } catch {}
}

let filtroSol = "abertas";
async function telaSolicitacoes(v) {
  await carregarProdutos();
  const s = await getDocs(query(collection(db, "solicitacoes"), orderBy("criadoEm", "desc")));
  let lista = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (filtroSol === "abertas") lista = lista.filter((x) => x.status === "Pendente" || x.status === "Em andamento");
  const ordemUrg = { Urgente: 0, Alta: 1, Normal: 2 };
  if (filtroSol === "abertas") lista.sort((a, b) => ordemUrg[a.urgencia] - ordemUrg[b.urgencia]);
  v.innerHTML = `
  <div class="barra"><h2>Solicitações de reposição</h2>
    <select id="fSol"><option value="abertas" ${filtroSol === "abertas" ? "selected" : ""}>Em aberto</option><option value="todas" ${filtroSol === "todas" ? "selected" : ""}>Todas</option></select>
    <button class="btn primary" id="novaSol">+ Nova solicitação</button></div>
  <p class="muted small">Peça a reposição de um produto já cadastrado ou de um produto novo. O estoquista atende depois e o sistema registra quem pediu e quem atendeu.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Produto</th><th>Qtd</th><th>Para</th><th>Urgência</th><th>Solicitante</th><th>Status</th><th>Atendimento</th><th></th></tr></thead><tbody>
  ${lista.map((x) => `<tr>
    <td class="small">${fmtTs(x.criadoEm)}</td>
    <td><b>${esc(x.produtoNome)}</b>${x.novo ? ` <span class="tag alerta">Produto novo</span>` : ""}${x.obs ? `<div class="muted small">${esc(x.obs)}</div>` : ""}</td>
    <td>${x.qtd} ${esc(x.medida || "")}</td><td>${esc(nomeSala(x.sala))}</td>
    <td><span class="tag ${x.urgencia === "Urgente" ? "critico" : x.urgencia === "Alta" ? "alerta" : "neutro"}">${x.urgencia}</span></td>
    <td>${esc(x.solicitanteNome)}</td><td><span class="tag ${corStatus(x.status)}">${x.status}</span></td>
    <td class="small">${x.atendidoPor ? `${esc(x.atendidoPor)}<br>${fmtTs(x.atendidoEm)}${x.resposta ? `<br><i>${esc(x.resposta)}</i>` : ""}` : "—"}</td>
    <td class="acoes-linha">${x.status === "Pendente" || x.status === "Em andamento" ? `<button class="btn small primary" data-at="${x.id}">Atender</button>` : ""}
      ${isMaster() || (x.solicitanteUid === usuario.uid && x.status === "Pendente") ? `<button class="btn small danger" data-del="${x.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="9" class="muted">Nenhuma solicitação.</td></tr>`}
  </tbody></table></div>`;
  $("#fSol").onchange = (e) => { filtroSol = e.target.value; render(); };
  $("#novaSol").onclick = modalNovaSolicitacao;
  v.querySelectorAll("[data-at]").forEach((b) => (b.onclick = () => modalAtender(lista.find((x) => x.id === b.dataset.at))));
  v.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { if (confirm("Excluir solicitação?")) { await deleteDoc(doc(db, "solicitacoes", b.dataset.del)); render(); } }));
}

function modalNovaSolicitacao() {
  abrirModal("Nova solicitação de reposição", `
    <label>Produto<select name="pid" id="selPid"><option value="__novo">➕ Produto novo (não cadastrado)</option>${produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}${p.marca ? " — " + esc(p.marca) : ""}</option>`).join("")}</select></label>
    <div id="boxNovo"><label>Nome do produto novo<input name="nomeNovo" placeholder="Ex.: Sonda uretral nº 8"></label>
      <label>Marca / apresentação / link de referência<input name="refNovo"></label></div>
    <div class="duas"><label>Quantidade<input type="number" min="1" name="qtd" required></label>
    <label>Medida<select name="medida">${opts(MEDIDAS)}</select></label></div>
    <div class="duas"><label>Para onde<select name="sala">${opts(SALAS)}<option value="estoque">Estoque central</option></select></label>
    <label>Urgência<select name="urgencia"><option>Normal</option><option>Alta</option><option>Urgente</option></select></label></div>
    <label>Observação<textarea name="obs" rows="2"></textarea></label>`,
  async (f) => {
    const novo = f.pid === "__novo"; const p = produtos.find((x) => x.id === f.pid);
    if (novo && !f.nomeNovo.trim()) throw new Error("Informe o nome do produto novo.");
    await addDoc(collection(db, "solicitacoes"), {
      novo, produtoId: novo ? null : p.id, produtoNome: novo ? f.nomeNovo.trim() : p.nome, referencia: f.refNovo || "",
      qtd: Number(f.qtd), medida: novo ? f.medida : p.medida, sala: f.sala, urgencia: f.urgencia,
      obs: [f.obs, f.refNovo].filter(Boolean).join(" · "), status: "Pendente",
      solicitanteUid: usuario.uid, solicitanteNome: usuario.nome, criadoEm: serverTimestamp() });
    toast("Solicitação enviada ao estoquista.");
  }, "Enviar");
  const sel = $("#selPid"), box = $("#boxNovo"), med = $("#modalCorpo [name=medida]").closest("label");
  const tg = () => { const n = sel.value === "__novo"; box.classList.toggle("hidden", !n); med.classList.toggle("hidden", !n); };
  sel.onchange = tg; tg();
}

function modalAtender(x) {
  const p = produtos.find((y) => y.id === x.produtoId);
  const podeBaixa = p && x.sala !== "estoque";
  abrirModal(`Atender — ${x.produtoNome}`, `
    <p class="muted small">Pedido por <b>${esc(x.solicitanteNome)}</b>: ${x.qtd} ${esc(x.medida || "")} para ${esc(nomeSala(x.sala))}.
    ${p ? `<br>Em estoque: <b>${total(p.lotesEstoque)}</b> ${lotesHtml(p.lotesEstoque)}` : x.novo ? "<br>Produto novo: providencie a compra e cadastre o produto no Estoque." : ""}</p>
    <label>Novo status<select name="status">${opts(STATUS_REPOSICAO.filter((s) => s !== "Pendente"), "Atendida")}</select></label>
    ${podeBaixa ? `<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="baixar" checked> Dar baixa do estoque para ${esc(nomeSala(x.sala))} agora</label>
      <label>Quantidade enviada<input type="number" min="1" name="qtdEnv" value="${Math.min(x.qtd, total(p.lotesEstoque)) || x.qtd}"></label>` : ""}
    <label>Resposta / observação<input name="resposta" placeholder="Ex.: pedido feito ao fornecedor, chega sexta"></label>`,
  async (f) => {
    if (podeBaixa && f.baixar && f.status === "Atendida") await darBaixa(p, x.sala, f.qtdEnv, usuario.nome, `Solicitação de ${x.solicitanteNome}`);
    await updateDoc(doc(db, "solicitacoes", x.id), { status: f.status, resposta: f.resposta || "", atendidoPor: usuario.nome, atendidoUid: usuario.uid, atendidoEm: serverTimestamp() });
    toast("Solicitação atualizada.");
  });
}

/* ================= INVENTÁRIO (PATRIMÔNIO) ================= */
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
let filtroInv = { busca: "", local: "", cat: "", baixados: false };
async function telaInventario(v) {
  const todos = (await getDocs(query(collection(db, "inventario"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const ultConf = {}; (await getDocs(collection(db, "conferenciasInventario"))).docs.map((d) => d.data()).forEach((c) => { if (!ultConf[c.local] || c.data > ultConf[c.local].data) ultConf[c.local] = c; });
  v.innerHTML = `
  <div class="barra"><h2>Inventário / patrimônio</h2>
    <input id="iB" placeholder="Buscar item, nº patrimônio, NF…" value="${esc(filtroInv.busca)}">
    <select id="iL"><option value="">Todos os locais</option>${opts(INV_LOCAIS, filtroInv.local)}</select>
    <select id="iC"><option value="">Todas as categorias</option>${opts(INV_CATEGORIAS, filtroInv.cat)}</select>
    <label style="flex-direction:row;align-items:center;margin:0;gap:4px"><input type="checkbox" id="iX" ${filtroInv.baixados ? "checked" : ""}> Mostrar baixados</label>
    <button class="btn" id="iCsv">Exportar CSV</button>
    ${filtroInv.local ? `<button class="btn" id="iConf">📋 Conferir ${esc(filtroInv.local)}</button>` : ""}
    <button class="btn primary" id="iNovo">+ Novo item</button></div>
  <div class="salas-inv">${INV_LOCAIS.map((l) => { const it = todos.filter((x) => x.local === l && x.status !== "Baixado");
    const conf = ultConf[l];
    return `<div class="card sala-inv ${filtroInv.local === l ? "sel" : ""}" data-loc="${esc(l)}"><b>${esc(l)}</b><span>${it.length} itens · ${brl(it.reduce((s, x) => s + x.qtd * x.valorUnit, 0))}</span>
      <small class="${conf ? "" : "muted"}">${conf ? "conferida " + fmtData(conf.data) : "nunca conferida"}</small></div>`; }).join("")}
    <div class="card sala-inv ${!filtroInv.local ? "sel" : ""}" data-loc=""><b>Todas as salas</b><span>${todos.filter((x) => x.status !== "Baixado").length} itens</span></div></div>
  <div class="grid" id="iKpi"></div>
  <div class="tabela-wrap"><table><thead><tr><th></th><th>Item</th><th>Categoria</th><th>Local</th><th>Qtd</th><th>Valor unit.</th><th>Valor total</th><th>Aquisição</th><th>Estado</th><th></th></tr></thead><tbody id="iTb"></tbody></table></div>`;
  let lista = [];
  const desenhar = () => {
    const b = filtroInv.busca.toLowerCase();
    lista = todos.filter((x) => (filtroInv.baixados || x.status !== "Baixado") && (!filtroInv.local || x.local === filtroInv.local) && (!filtroInv.cat || x.categoria === filtroInv.cat) &&
      (!b || `${x.nome} ${x.descricao} ${x.patrimonio} ${x.nf} ${x.fornecedor}`.toLowerCase().includes(b)));
    const ativos = lista.filter((x) => x.status !== "Baixado");
    $("#iKpi").innerHTML = `<div class="card kpi"><span class="muted">Itens (linhas)</span><b>${ativos.length}</b></div>
      <div class="card kpi"><span class="muted">Unidades</span><b>${ativos.reduce((s, x) => s + Number(x.qtd), 0)}</b></div>
      <div class="card kpi"><span class="muted">Valor do patrimônio</span><b style="color:var(--azul)">${brl(ativos.reduce((s, x) => s + x.qtd * x.valorUnit, 0))}</b></div>
      <div class="card kpi"><span class="muted">Precisam de manutenção</span><b>${ativos.filter((x) => /manuten/i.test(x.estado)).length}</b></div>`;
    $("#iTb").innerHTML = lista.map((x) => `<tr style="${x.status === "Baixado" ? "opacity:.5" : ""}">
      <td>${x.foto ? `<img class="foto" src="${x.foto}">` : `<div class="foto"></div>`}</td>
      <td><b>${esc(x.nome)}</b>${x.patrimonio ? ` <span class="tag neutro">#${esc(x.patrimonio)}</span>` : ""}<div class="muted small">${esc(x.descricao || "")}</div></td>
      <td>${esc(x.categoria)}</td><td>${esc(x.local)}</td><td>${x.qtd}</td><td>${brl(x.valorUnit)}</td><td><b>${brl(x.qtd * x.valorUnit)}</b></td>
      <td class="small">${fmtData(x.dataAquisicao)}${x.fornecedor ? `<br>${esc(x.fornecedor)}` : ""}${x.nf ? `<br>NF ${esc(x.nf)}` : ""}</td>
      <td>${x.status === "Baixado" ? `<span class="tag neutro">Baixado</span>` : `<span class="tag ${/manuten/i.test(x.estado) ? "alerta" : "ok"}">${esc(x.estado)}</span>`}</td>
      <td class="acoes-linha"><button class="btn small" data-ie="${x.id}">Editar</button>${x.status !== "Baixado" ? `<button class="btn small" data-ib="${x.id}">Dar baixa</button>` : ""}${isMaster() ? `<button class="btn small danger" data-ix="${x.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="10" class="muted">Nenhum item.</td></tr>`;
  };
  desenhar();
  $("#iB").oninput = (e) => { filtroInv.busca = e.target.value; desenhar(); };
  $("#iL").onchange = (e) => { filtroInv.local = e.target.value; desenhar(); };
  $("#iC").onchange = (e) => { filtroInv.cat = e.target.value; desenhar(); };
  $("#iX").onchange = (e) => { filtroInv.baixados = e.target.checked; desenhar(); };
  $("#iNovo").onclick = () => modalInventario({ local: filtroInv.local });
  v.querySelectorAll("[data-loc]").forEach((c) => (c.onclick = () => { filtroInv.local = c.dataset.loc; render(); }));
  $("#iConf") && ($("#iConf").onclick = () => modalConferirSala(filtroInv.local, todos.filter((x) => x.local === filtroInv.local && x.status !== "Baixado")));
  $("#iCsv").onclick = () => {
    const csv = ["patrimonio;item;descricao;categoria;local;qtd;valor_unit;valor_total;aquisicao;fornecedor;nf;estado;status",
      ...lista.map((x) => [x.patrimonio, x.nome, x.descricao, x.categoria, x.local, x.qtd, String(x.valorUnit).replace(".", ","), String(x.qtd * x.valorUnit).replace(".", ","), fmtData(x.dataAquisicao), x.fornecedor, x.nf, x.estado, x.status || "Ativo"].map((c) => String(c ?? "").replace(/;/g, ",")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `inventario_${hoje()}.csv`; a.click();
  };
  $("#iTb").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const id = Object.values(b.dataset)[0]; const x = todos.find((y) => y.id === id);
    if (b.dataset.env) { const ex = x.exames[Number(b.dataset.k)], f = b.dataset.f, on = !ex[f]; ex[f] = on; ex[f + "Por"] = on ? usuario.nome : ""; ex[f + "Em"] = on ? new Date().toISOString() : "";
      try { await updateDoc(doc(db, "exames", id), { exames: JSON.parse(JSON.stringify(x.exames)) }); } catch (er) { ex[f] = !on; return toast("Não consegui salvar: " + er.message); } desenhar(); return; }
    if (b.dataset.ie) modalInventario(x);
    if (b.dataset.ib) abrirModal(`Dar baixa — ${x.nome}`, `<label>Motivo<select name="motivo">${opts(["Quebrado / sem conserto", "Vendido", "Doado", "Furtado / extraviado", "Descartado", "Outro"])}</select></label><label>Observação<input name="obs"></label>`,
      async (f) => { await updateDoc(doc(db, "inventario", id), { status: "Baixado", baixa: { motivo: f.motivo, obs: f.obs, por: usuario.nome, em: hoje() } }); toast("Item baixado do patrimônio."); }, "Dar baixa");
    if (b.dataset.ix && confirm("Excluir definitivamente?")) { await deleteDoc(doc(db, "inventario", id)); render(); }
  };
}

function modalInventario(x = {}) {
  abrirModal(x.id ? "Editar item do inventário" : "Novo item do inventário", `
    <label>Foto<input type="file" name="foto" accept="image/*" capture="environment"></label>
    <div class="duas"><label>O que é (nome)<input name="nome" required value="${esc(x.nome)}" placeholder="Ex.: Mesa de inox para procedimentos"></label>
    <label>Nº patrimônio (opcional)<input name="patrimonio" value="${esc(x.patrimonio)}"></label></div>
    <label>Descrição / marca / modelo / nº de série<input name="descricao" value="${esc(x.descricao)}"></label>
    <div class="duas"><label>Categoria<select name="categoria">${opts(INV_CATEGORIAS, x.categoria)}</select></label>
    <label>Local<select name="local">${opts(INV_LOCAIS, x.local)}</select></label></div>
    <div class="duas"><label>Quantidade<input type="number" min="1" name="qtd" required value="${x.qtd ?? 1}"></label>
    <label>Valor unitário (R$)<input type="number" step="0.01" min="0" name="valorUnit" required value="${x.valorUnit ?? ""}"></label></div>
    <div class="duas"><label>Data de aquisição<input type="date" name="dataAquisicao" value="${esc(x.dataAquisicao)}"></label>
    <label>Estado<select name="estado">${opts(INV_ESTADO, x.estado)}</select></label></div>
    <div class="duas"><label>Fornecedor<input name="fornecedor" value="${esc(x.fornecedor)}"></label>
    <label>Nº da nota fiscal<input name="nf" value="${esc(x.nf)}"></label></div>`,
  async (f, form) => {
    const d = { nome: f.nome.trim(), patrimonio: f.patrimonio, descricao: f.descricao, categoria: f.categoria, local: f.local, qtd: Number(f.qtd), valorUnit: Number(f.valorUnit), dataAquisicao: f.dataAquisicao, estado: f.estado, fornecedor: f.fornecedor, nf: f.nf };
    const arq = form.foto.files[0]; if (arq) d.foto = await comprimirFoto(arq);
    if (x.id) await updateDoc(doc(db, "inventario", x.id), d);
    else await addDoc(collection(db, "inventario"), { ...d, status: "Ativo", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    toast("Item salvo no inventário.");
  });
}

// Conferência física de uma sala: cada item foi encontrado? quantos? em que estado?
function modalConferirSala(local, itens) {
  if (!itens.length) return toast("Nenhum item cadastrado nesta sala.");
  abrirModal(`📋 Conferência do inventário — ${local}`, `<p class="muted small">Vá até a sala e confira item por item. Diferenças ficam registradas e o estado é atualizado.</p>
    <table class="tab-contagem"><thead><tr><th></th><th>Item</th><th>Cadastrado</th><th>Encontrado</th><th>Estado</th></tr></thead><tbody>
    ${itens.map((x) => `<tr><td>${x.foto ? `<img class="foto foto-g" src="${x.foto}">` : `<div class="foto foto-g"></div>`}</td><td><b>${esc(x.nome)}</b>${x.patrimonio ? ` <span class="tag neutro">#${esc(x.patrimonio)}</span>` : ""}<div class="muted small">${esc(x.descricao || "")}</div></td>
      <td>${x.qtd}</td><td><input type="number" min="0" name="q_${x.id}" value="${x.qtd}" style="width:70px"></td><td><select name="e_${x.id}">${opts(INV_ESTADO, x.estado)}</select></td></tr>`).join("")}</tbody></table>
    <label>Observação<input name="obs" placeholder="Ex.: cadeira levada para a recepção"></label>`,
  async (f) => {
    const res = itens.map((x) => ({ id: x.id, nome: x.nome, cadastrado: x.qtd, encontrado: Number(f["q_" + x.id]), estadoAntes: x.estado, estado: f["e_" + x.id] }));
    for (const r of res) if (r.estado !== r.estadoAntes) await updateDoc(doc(db, "inventario", r.id), { estado: r.estado });
    const div = res.filter((r) => r.encontrado !== r.cadastrado);
    await addDoc(collection(db, "conferenciasInventario"), { local, data: hoje(), itens: res, divergencias: div.length, obs: f.obs, por: usuario.nome, em: serverTimestamp() });
    toast(div.length ? `Conferência salva: ${div.length} item(ns) com quantidade diferente. Verifique e ajuste no cadastro.` : "Conferência salva. Tudo certo! ✅");
  }, "Salvar conferência");
  $("#modal .modal-card").style.width = "min(760px,100%)";
}

/* ================= IMPORTAR NF-e (XML) ================= */
const UNID = { UN: "Unidade", UND: "Unidade", UNID: "Unidade", CX: "Caixa", PC: "Pacote", PCT: "Pacote", SC: "Saco", FR: "Frasco", FRS: "Frasco", AMP: "Ampola", RL: "Rolo", GL: "Galão", LT: "Litro", L: "Litro", KIT: "Kit" };
function lerNfe(xmlTxt) {
  const x = new DOMParser().parseFromString(xmlTxt, "text/xml");
  const g = (el, tag) => el?.getElementsByTagName(tag)[0]?.textContent?.trim() || "";
  const inf = x.getElementsByTagName("infNFe")[0];
  if (!inf) throw new Error("Este arquivo não parece ser o XML de uma NF-e.");
  const emit = x.getElementsByTagName("emit")[0], ide = x.getElementsByTagName("ide")[0];
  const itens = [...x.getElementsByTagName("det")].map((det, i) => {
    const pr = det.getElementsByTagName("prod")[0];
    const rastro = det.getElementsByTagName("rastro")[0]; // lote e validade (medicamentos)
    return { i, codigo: g(pr, "cProd"), ean: g(pr, "cEAN"), nome: g(pr, "xProd"), unid: g(pr, "uCom").toUpperCase(),
      qtd: Number(g(pr, "qCom")), valorUnit: Number(g(pr, "vUnCom")), valorTotal: Number(g(pr, "vProd")),
      lote: g(rastro, "nLote"), validade: g(rastro, "dVal").slice(0, 10) };
  });
  return { chave: (inf.getAttribute("Id") || "").replace("NFe", ""), numero: g(ide, "nNF"), serie: g(ide, "serie"),
    emissao: (g(ide, "dhEmi") || g(ide, "dEmi")).slice(0, 10), fornecedor: g(emit, "xFant") || g(emit, "xNome"), cnpj: g(emit, "CNPJ"),
    total: Number(g(x.getElementsByTagName("ICMSTot")[0], "vNF")), itens };
}

async function telaNfe(v) {
  if (!podeConfirmar()) return (v.innerHTML = `<p>Somente a estoquista ou o master recebem notas fiscais.</p>`);
  await carregarProdutos();
  v.innerHTML = `<div class="barra"><h2>Importar nota fiscal (XML da NF-e)</h2></div>
  <div class="card" style="margin-bottom:14px">
    <p>Envie o arquivo <b>.xml</b> da NF-e que o fornecedor manda por e-mail. O sistema lê fornecedor, número, itens, quantidades, valores e, quando a nota tem, o <b>lote e a validade</b>.</p>
    <input type="file" id="xmlFile" accept=".xml,text/xml"></div>
  <div id="nfeRes"></div>`;
  $("#xmlFile").onchange = async (e) => {
    const arq = e.target.files[0]; if (!arq) return;
    let nf; try { nf = lerNfe(await arq.text()); } catch (err) { return ($("#nfeRes").innerHTML = `<p class="erro">${esc(err.message)}</p>`); }
    const ja = nf.chave && (await getDoc(doc(db, "notas", nf.chave))).exists();
    const sugerir = (it) => produtos.find((p) => p.codigoFornecedor === it.codigo || (it.ean && p.ean === it.ean) || p.nome.toLowerCase() === it.nome.toLowerCase());
    $("#nfeRes").innerHTML = `
    ${ja ? `<p class="erro">⚠️ Esta nota já foi importada antes. Importar de novo duplica as quantidades.</p>` : ""}
    <div class="card" style="margin-bottom:14px"><b>${esc(nf.fornecedor)}</b> · CNPJ ${esc(nf.cnpj)} · NF ${esc(nf.numero)}/${esc(nf.serie)} · emissão ${fmtData(nf.emissao)} · total <b>${brl(nf.total)}</b></div>
    <div class="barra"><button class="btn primary" id="btnIA">✨ Interpretar quantidades com IA</button><span class="muted small" id="iaMsg">A IA lê descrições como "CX C/100 SERINGA 1ML" e converte para 100 unidades. Confira antes de importar.</span></div>
    <p class="muted small">Escolha o destino de cada item. <b>Estoque</b> = material que é consumido (pede a validade). <b>Inventário</b> = móveis e objetos da clínica.</p>
    <div class="tabela-wrap"><table><thead><tr><th>Item da nota</th><th>Na nota</th><th>× Unid. por embalagem</th><th>Entra no estoque</th><th>Valor</th><th>Destino</th><th>Detalhes</th></tr></thead><tbody>
    ${nf.itens.map((it) => { const s = sugerir(it); return `<tr data-i="${it.i}">
      <td><b>${esc(it.nome)}</b><div class="muted small">Cód. ${esc(it.codigo)} ${it.lote ? "· Lote " + esc(it.lote) : ""}</div></td>
      <td>${it.qtd} ${esc(it.unid)}</td>
      <td><input type="number" min="0" step="any" class="nf" value="${s?.fatorNF?.[it.codigo] || 1}" style="width:70px"></td>
      <td><input type="number" min="0" step="any" class="nq" value="${it.qtd * (s?.fatorNF?.[it.codigo] || 1)}" style="width:80px"> <span class="small nun">${s?.fatorNF?.[it.codigo] > 1 ? "unidades" : esc(it.unid)}</span><div class="small muted nia"></div></td>
      <td class="small">${brl(it.valorUnit)} un.<br><b>${brl(it.valorTotal)}</b></td>
      <td><select class="nd">
        <option value="estoque" ${s ? "selected" : ""}>Estoque – produto existente</option>
        <option value="novo" ${!s ? "selected" : ""}>Estoque – cadastrar novo</option>
        <option value="inventario">Inventário</option><option value="ignorar">Ignorar</option></select></td>
      <td class="det">
        <div class="d-estoque d-novo"><label class="small">Validade<input type="date" class="nv" value="${esc(it.validade)}"></label></div>
        <div class="d-estoque"><select class="np">${produtos.map((p) => `<option value="${p.id}" ${s?.id === p.id ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></div>
        <div class="d-novo"><select class="nc">${opts(DISTRIBUIDORAS)}</select></div>
        <div class="d-inventario"><select class="nic">${opts(INV_CATEGORIAS)}</select> <select class="nil">${opts(INV_LOCAIS)}</select></div>
      </td></tr>`; }).join("")}
    </tbody></table></div>
    <div class="acoes"><button class="btn primary" id="nfeOk">Importar nota</button></div>`;
    const atualiza = (tr) => { const d = tr.querySelector(".nd").value; tr.querySelectorAll(".det > div").forEach((el) => el.classList.toggle("hidden", !el.classList.contains("d-" + d))); };
    $("#nfeRes").querySelectorAll("tr[data-i]").forEach((tr) => { atualiza(tr); tr.querySelector(".nd").onchange = () => atualiza(tr);
      tr.querySelector(".nf").oninput = () => { tr.querySelector(".nq").value = nf.itens[tr.dataset.i].qtd * Number(tr.querySelector(".nf").value || 1); }; });
    $("#btnIA").onclick = async () => {
      if (!GEMINI_API_KEY) return toast("Configure a GEMINI_API_KEY no firebase-config.js.");
      $("#btnIA").disabled = true; $("#iaMsg").textContent = "Lendo a nota com IA…";
      try {
        const res = await interpretarComIA(nf.itens);
        res.forEach((r) => { const tr = $("#nfeRes").querySelector(`tr[data-i="${r.i}"]`); if (!tr || !(r.fator > 0)) return;
          tr.querySelector(".nf").value = r.fator; tr.querySelector(".nq").value = nf.itens[r.i].qtd * r.fator;
          tr.querySelector(".nun").textContent = r.unidade || "unidades"; tr.querySelector(".nia").textContent = "✨ " + (r.explicacao || "");
          if (r.nome) tr.dataset.nomeIa = r.nome; });
        $("#iaMsg").textContent = "Pronto! Confira as quantidades em amarelo antes de importar.";
        $("#nfeRes").querySelectorAll(".nq").forEach((i) => (i.style.background = "#fdf3dc"));
      } catch (e) { $("#iaMsg").textContent = "Erro na IA: " + e.message; }
      $("#btnIA").disabled = false;
    };
    $("#nfeOk").onclick = async () => {
      const linhas = [...$("#nfeRes").querySelectorAll("tr[data-i]")].map((tr) => ({ tr, it: nf.itens[tr.dataset.i], dest: tr.querySelector(".nd").value, qtd: Number(tr.querySelector(".nq").value), fator: Number(tr.querySelector(".nf").value || 1), nomeIa: tr.dataset.nomeIa, val: tr.querySelector(".nv").value }));
      const semVal = linhas.find((l) => (l.dest === "estoque" || l.dest === "novo") && l.qtd > 0 && !l.val);
      if (semVal) return toast(`Informe a validade de: ${semVal.it.nome}`);
      if (ja && !confirm("Esta nota já foi importada. Importar de novo mesmo assim?")) return;
      $("#nfeOk").disabled = true; let n = 0;
      try {
        for (const l of linhas) {
          if (l.dest === "ignorar" || l.qtd <= 0) continue;
          const obs = `NF ${nf.numero} - ${nf.fornecedor}${l.it.lote ? " - lote " + l.it.lote : ""}`;
          if (l.dest === "inventario") {
            await addDoc(collection(db, "inventario"), { nome: l.it.nome, descricao: `Cód. ${l.it.codigo}`, categoria: l.tr.querySelector(".nic").value, local: l.tr.querySelector(".nil").value,
              qtd: l.qtd, valorUnit: l.it.valorUnit, dataAquisicao: nf.emissao, estado: "Novo", fornecedor: nf.fornecedor, nf: nf.numero, patrimonio: "", status: "Ativo", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
          } else {
            let pid, pnome;
            if (l.dest === "novo") {
              const ref = await addDoc(collection(db, "produtos"), { nome: l.nomeIa || l.it.nome, fatorNF: { [l.it.codigo]: l.fator }, categoria: l.tr.querySelector(".nc").value, medida: l.fator > 1 ? "Unidade" : UNID[l.it.unid] || "Unidade", marca: "", tipo: "estoque",
                ideal: 0, minimo: 0, lotesEstoque: [], lotesLimbo: [], codigoFornecedor: l.it.codigo, ean: l.it.ean === "SEM GTIN" ? "" : l.it.ean, criadoEm: serverTimestamp() });
              pid = ref.id; pnome = l.nomeIa || l.it.nome;
            } else { pid = l.tr.querySelector(".np").value; pnome = produtos.find((p) => p.id === pid).nome; await updateDoc(doc(db, "produtos", pid), { codigoFornecedor: l.it.codigo, [`fatorNF.${l.it.codigo}`]: l.fator }); }
            await runTransaction(db, async (t) => { const ref = doc(db, "produtos", pid); const d = (await t.get(ref)).data(); t.update(ref, { lotesEstoque: addLote(d.lotesEstoque, l.qtd, l.val) }); });
            await log({ tipo: "entrada", produtoId: pid, produtoNome: pnome, qtd: l.qtd, validade: l.val, local: "estoque", obs, valorUnit: l.it.valorUnit });
          }
          n++;
        }
        if (nf.chave) await setDoc(doc(db, "notas", nf.chave), { numero: nf.numero, fornecedor: nf.fornecedor, cnpj: nf.cnpj, emissao: nf.emissao, total: nf.total, itens: n, importadoPor: usuario.nome, importadoEm: serverTimestamp() });
        toast(`Nota importada: ${n} item(ns).`); $("#nfeRes").innerHTML = `<p>✅ Nota ${esc(nf.numero)} importada (${n} itens). Produtos novos entram com ideal e mínimo zerados: ajuste no Estoque.</p>`;
      } catch (err) { toast("Erro: " + err.message); $("#nfeOk").disabled = false; }
    };
  };
}

/* ================= ALERTAS (quantidade, validade, sem uso) ================= */
async function calcAlertas() {
  await carregarProdutos();
  const lim = addDias(DIAS_ALERTA_VALIDADE), corte = Timestamp.fromDate(new Date(Date.now() - DIAS_SEM_USO * 864e5));
  const movs = (await getDocs(query(collection(db, "movimentos"), where("data", ">=", corte)))).docs.map((d) => d.data());
  const usadoEstoque = new Set(movs.filter((m) => m.tipo === "reposicao" || m.tipo === "consumo").map((m) => m.produtoId));
  const usadoSala = new Set(movs.filter((m) => m.tipo === "consumo").map((m) => m.local + "|" + m.produtoId));
  const antigo = (ts) => !ts?.toDate || ts.toDate() < corte.toDate();
  const A = [];
  const add = (local, nome, tipo, nivel, detalhe) => A.push({ local, nome, tipo, nivel, detalhe });
  for (const p of produtos) {
    const t = total(p.lotesEstoque), v = proxValidade(p.lotesEstoque);
    if (v && vencido(v)) add("Estoque central", p.nome, "Validade", "critico", `Lote vencido (validade ${fmtData(v)}, usar até ${fmtData(fimMes(v))}) — mover ao limbo`);
    else if (v && v <= lim) add("Estoque central", p.nome, "Validade", "alerta", `Vence em ${fmtData(v)}`);
    if (!p.naoComprar && t <= Number(p.minimo || 0)) add("Estoque central", p.nome, "Quantidade", "critico", `${t} em estoque (mínimo ${p.minimo})`);
    if (t > 0 && !usadoEstoque.has(p.id) && antigo(p.criadoEm)) add("Estoque central", p.nome, "Sem uso", "alerta", `Nenhuma saída há mais de ${DIAS_SEM_USO} dias (${t} parados)`);
  }
  for (const s of SALAS) {
    (await getDocs(collection(db, "salas", s.id, "itens"))).forEach((d) => {
      const it = d.data(), t = it.avulso ? Number(it.qtd || 0) : total(it.lotes), v = proxValidade(it.lotes);
      if (v && vencido(v)) add(s.nome, it.nome, "Validade", "critico", `Vencido (${fmtData(v)}) — trocar`);
      else if (v && v <= lim) add(s.nome, it.nome, "Validade", "alerta", `Vence em ${fmtData(v)}`);
      if (t <= Number(it.critico || 0) && (it.ideal || it.critico)) add(s.nome, it.nome, "Quantidade", "critico", `${t} na sala (crítico ${it.critico}) — repor`);
      const ult = it.ultimaReposicao?.em;
      if (t > 0 && !usadoSala.has(s.id + "|" + d.id) && (!ult || ult < addDias(-DIAS_SEM_USO))) add(s.nome, it.nome, "Sem uso", "alerta", `Sem consumo há mais de ${DIAS_SEM_USO} dias`);
    });
  }
  return A;
}

let filtroAl = { local: "", tipo: "" };
async function telaAlertas(v) {
  const A = await calcAlertas();
  const locais = ["Estoque central", ...SALAS.map((s) => s.nome)];
  v.innerHTML = `<div class="barra"><h2>Alertas</h2>
    <select id="aL"><option value="">Estoque + todas as salas</option>${opts(locais, filtroAl.local)}</select>
    <select id="aT"><option value="">Todos os tipos</option>${opts(["Quantidade", "Validade", "Sem uso"], filtroAl.tipo)}</select></div>
  <div class="grid">${["Quantidade", "Validade", "Sem uso"].map((t) => `<div class="card kpi"><span class="muted">${t === "Sem uso" ? `Sem uso há +${DIAS_SEM_USO} dias` : "Por " + t.toLowerCase()}</span><b>${A.filter((a) => a.tipo === t).length}</b></div>`).join("")}</div>
  <div class="tabela-wrap"><table><thead><tr><th>Local</th><th>Produto</th><th>Tipo</th><th>Detalhe</th></tr></thead><tbody id="aTb"></tbody></table></div>`;
  const d = () => { $("#aTb").innerHTML = A.filter((a) => (!filtroAl.local || a.local === filtroAl.local) && (!filtroAl.tipo || a.tipo === filtroAl.tipo))
    .sort((a, b) => (a.nivel === "critico" ? 0 : 1) - (b.nivel === "critico" ? 0 : 1))
    .map((a) => `<tr><td>${esc(a.local)}</td><td><b>${esc(a.nome)}</b></td><td><span class="tag ${a.nivel}">${a.tipo}</span></td><td>${esc(a.detalhe)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nenhum alerta. 👍</td></tr>`; };
  d(); $("#aL").onchange = (e) => { filtroAl.local = e.target.value; d(); }; $("#aT").onchange = (e) => { filtroAl.tipo = e.target.value; d(); };
}

/* ================= INÍCIO (5 PAINÉIS) ================= */
async function telaPainel(v) {
  const vis = SETORES.filter((x) => (!x.master || isMaster()) && (!x.usuarios || podeUsuarios()) && (!x.entrevista || podeEntrevista()) && (!x.docs || podeDocs()) && (!x.gestao || podeGerente()));
  const tile = (x) => `<a class="tile" href="#${x.abas[0][0]}"><span class="tile-ico">${x.icone}</span><b>${x.n ? x.n + " · " : ""}${esc(x.titulo)}</b><span class="tile-info" id="info-${x.id}"></span></a>`;
  v.innerHTML = `<h2 class="ola">Olá, ${esc(usuario.nome)} 👋</h2>
    ${MODULOS.map((m) => { const itens = vis.filter((x) => x.mod === m.id); return itens.length ? `<section class="modulo"><h3 class="modulo-tit"><span>${m.icone}</span> ${esc(m.titulo)} <small>${esc(m.sub)}</small></h3><div class="tiles">${itens.map(tile).join("")}</div></section>` : ""; }).join("")}`;
  // números de apoio nos quadrados (carregam depois, sem travar a tela)
  try {
    const [exs, sols, pend] = await Promise.all([getDocs(collection(db, "exames")), getDocs(query(collection(db, "solicitacoes"), where("status", "==", "Pendente"))), podeConfirmar() ? getDocs(query(collection(db, "pendencias"), where("status", "==", "Pendente"))) : null]);
    const itens = exs.docs.flatMap((d) => (d.data().exames || []).map(normEx));
    const set = (id, t) => { const el = document.getElementById("info-" + id); if (el) el.innerHTML = t; };
    set("laudos", `${itens.filter(precisaLaudo).length} laudo(s) pendente(s)`);
    set("solic", `${exs.size} requisição(ões)`);
    set("compras", sols.size ? `<span class="tag critico">${sols.size} pendente(s)</span>` : "");
    if (pend?.size) set("estoque", `<span class="tag critico">${pend.size} para confirmar</span>`);
  } catch (e) { console.warn(e); }
}

/* ================= EXAMES ================= */
const GRUPO_IMAGEM = "Imagem";
const agoraLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
// Precisa de laudo feito na clínica: imagem/prestador ou exame do LAB VETPLUS, ainda não liberado
const precisaLaudo = (e) => e.laudo !== "SIM" && (e.laudoPendente || isPrest(e) || /vetplus/i.test(e.laboratorio || ""));
const isPrest = (o) => ["Imagem", "Prestador"].includes(o?.grupo);
const origemDe = (e, x = {}) => e.origem || ((e.pagamento || x.pagamento) === "Convênio" ? String(e.convenio || x.convenio || "").toUpperCase() : "PARTICULAR");
const grupoDe = (nome) => Object.entries(EXAMES).find(([, l]) => l.includes(nome))?.[0] || "Outros";
const normEx = (e) => (typeof e === "string" ? { nome: e, grupo: grupoDe(e) } : e);
const descEx = (e) => { e = normEx(e); const pg = e.pagamento ? ` [${e.pagamento === "Convênio" ? e.convenio : "Particular"}]` : ""; return (isPrest(e) ? `${e.nome}${e.regiao ? " (" + e.regiao + ")" : ""}${e.realizadoPor ? " — realizou: " + e.realizadoPor : ""}${e.laudoPor ? " · laudo: " + e.laudoPor : ""}` : `${e.nome}${e.laboratorio ? " — " + e.laboratorio : ""}`) + pg; };
async function carregarProfissionais() { return (await getDocs(query(collection(db, "profissionais"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.ativo !== false); }

let filtroEx = { status: "abertos", busca: "", pag: "", dest: "" };
const destinoEx = (e) => (isPrest(e) ? "Imagem · " + (e.realizadoPor || "sem profissional") : "Lab · " + (e.laboratorio || "sem laboratório"));
const FASE_EX = { executar: ["Solicitado"], andamento: ["Coletado", "Enviado ao laboratório", "Resultado disponível"], concluidas: ["Entregue ao tutor", "Cancelado"] };
async function telaExames(v, modo) {
  if (modo) filtroEx.status = modo;
  const todos = (await getDocs(query(collection(db, "exames"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>${{ executar: "Requisições a executar", andamento: "Requisições em andamento", concluidas: "Requisições concluídas" }[modo] || "Requisições realizadas"}</h2><a class="btn" href="#nova-solicitacao">+ Nova requisição</a>
    <input id="bEx" placeholder="Buscar paciente, tutor, profissional, laboratório…" value="${esc(filtroEx.busca)}">
    <select id="fEx"><option value="abertos">Em aberto (todas)</option><option value="executar">A executar</option><option value="andamento">Em andamento</option><option value="concluidas">Concluídas / canceladas</option><option value="semenvio">⚠ Falta enviar (sistema / tutor)</option><option value="todos">Todos</option>${opts(STATUS_EXAME)}</select>
    <select id="pEx"><option value="">Particular + convênios</option><option>Particular</option>${opts(CONVENIOS)}</select>
    <select id="dEx"><option value="">Todos os laboratórios e profissionais</option>${[...new Set(todos.flatMap((x) => (x.exames || []).map(normEx).map(destinoEx)))].sort().map((d) => `<option>${esc(d)}</option>`).join("")}</select>
    <button class="btn primary" id="novoEx">+ Nova requisição</button></div>
  <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Paciente</th><th>Tutor</th><th>Exames · executor / laboratório</th><th>Pagamento</th><th>Solicitante</th><th>Status</th><th></th></tr></thead><tbody id="tbEx"></tbody></table></div>`;
  $("#fEx").value = filtroEx.status; $("#pEx").value = filtroEx.pag; $("#dEx").value = filtroEx.dest;
  const desenhar = () => {
    const b = filtroEx.busca.toLowerCase(), st = filtroEx.status;
    let lista = todos.filter((x) => (!b || `${x.paciente} ${x.tutor} ${x.exames.map(descEx).join(" ")}`.toLowerCase().includes(b)) &&
      (st === "todos" || (st === "semenvio" ? x.status !== "Cancelado" && (x.exames || []).some((e) => !e.enviadoSistema || !e.enviadoTutor) : FASE_EX[st] ? FASE_EX[st].includes(x.status) : st === "abertos" ? !["Entregue ao tutor", "Cancelado"].includes(x.status) : x.status === st)) &&
      (!filtroEx.dest || (x.exames || []).map(normEx).some((e) => destinoEx(e) === filtroEx.dest)) &&
      (!filtroEx.pag || (filtroEx.pag === "Particular" ? x.pagamento !== "Convênio" : x.convenio === filtroEx.pag)));
    if (st === "executar") lista = [...lista].sort((p, q) => (p.dataColeta || "9").localeCompare(q.dataColeta || "9")); // esteira: o que está programado primeiro
    $("#tbEx").innerHTML = lista.map((x) => `<tr>
      <td class="small">${fmtTs(x.criadoEm)}${x.dataColeta ? `<div style="${x.dataColeta.slice(0, 10) > hoje() ? "color:var(--azul);font-weight:600" : ""}">📅 ${fmtData(x.dataColeta.slice(0, 10))} ${esc(x.dataColeta.slice(11, 16))}${x.dataColeta.slice(0, 10) > hoje() ? " (programada)" : ""}</div>` : ""}</td>
      <td><b>${esc(x.paciente)}</b><div class="muted small">${esc([x.especie, x.raca, x.idade, x.peso && x.peso + " kg"].filter(Boolean).join(" · "))}</div></td>
      <td>${esc(x.tutor)}<div class="muted small">${esc(x.telefone || "")}</div></td>
      <td class="small">${x.exames.map((e, k) => `<div>${esc(descEx(e))} <span class="envs">${[["enviadoSistema", "Sistema"], ["enviadoTutor", "Tutor"]].map(([f, n]) => `<button class="btn small env ${e[f] ? "ok" : ""}" data-env="${x.id}" data-k="${k}" data-f="${f}" title="${e[f] ? "Marcado por " + esc(e[f + "Por"] || "") + " em " + esc((e[f + "Em"] || "").slice(0, 16).replace("T", " ")) : "Ainda não enviado"}">${e[f] ? "✔" : "○"} ${n}</button>`).join(" ")}</span></div>`).join("")}<div class="muted">${[...new Set(x.exames.map(normEx).map(destinoEx))].map(esc).join(" | ")}</div></td>
      <td>${x.pagamento === "Convênio" ? `<span class="tag alerta">${esc(x.convenio)}</span>` : `<span class="tag neutro">Particular</span>`}${x.prioridade === "Urgente" ? ` <span class="tag critico">Urgente</span>` : ""}</td>
      <td>${esc(x.veterinario)}<div class="muted small">Aberta por <b>${esc(x.criadoPor || "—")}</b></div></td>
      <td><span class="tag ${corStatus(x.status)}">${x.status}</span>${x.edicoes?.length ? `<div class="small" style="color:#8a5a00" title="${esc(x.edicoes.map((ed) => ed.por + " em " + new Date(ed.em).toLocaleString("pt-BR")).join("\n"))}">✏️ editado por ${esc(x.edicoes.at(-1).por)}<br>${new Date(x.edicoes.at(-1).em).toLocaleString("pt-BR").slice(0, 17)}</div>` : ""}</td>
      <td class="acoes-linha">${STATUS_EXAME.indexOf(x.status) >= 0 && STATUS_EXAME.indexOf(x.status) < 4 ? `<button class="btn small primary" data-av="${x.id}">➡ ${STATUS_EXAME[STATUS_EXAME.indexOf(x.status) + 1]}</button>` : ""}<button class="btn small" data-st="${x.id}">Status</button><button class="btn small" data-pr="${x.id}">Imprimir / PDF</button>
        <button class="btn small" data-ed="${x.id}">Editar</button>${isMaster() ? `<button class="btn small danger" data-dx="${x.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Nenhuma solicitação.</td></tr>`;
  };
  desenhar();
  $("#bEx").oninput = (e) => { filtroEx.busca = e.target.value; desenhar(); };
  $("#fEx").onchange = (e) => { filtroEx.status = e.target.value; desenhar(); };
  $("#pEx").onchange = (e) => { filtroEx.pag = e.target.value; desenhar(); };
  $("#dEx").onchange = (e) => { filtroEx.dest = e.target.value; desenhar(); };
  const profs = await carregarProfissionais();
  $("#novoEx").onclick = () => modalExame({}, profs);
  $("#tbEx").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const id = Object.values(b.dataset)[0]; const x = todos.find((y) => y.id === id);
    if (b.dataset.av) { const novo = STATUS_EXAME[STATUS_EXAME.indexOf(x.status) + 1]; await updateDoc(doc(db, "exames", x.id), { status: novo, historico: [...(x.historico || []), { status: novo, por: usuario.nome, em: new Date().toISOString() }] }); toast("Requisição → " + novo); return render(); }
    if (b.dataset.st) modalStatusExame(x);
    if (b.dataset.pr) imprimirExame(x);
    if (b.dataset.ed) modalExame(x, profs);
    if (b.dataset.dx && confirm("Excluir requisição de exames?")) { await deleteDoc(doc(db, "exames", id)); render(); }
  };
}


/* ================= ESTEIRA DE REQUISIÇÕES (1.2 a executar · 1.3 aguardando resultado · 1.4 histórico do mês) ================= */
const feitoEx = (e) => e.coleta?.status === "Coletado" || !!e.realizado;
const ehImagemEx = (e) => isPrest(e) || /^(raio|rx|radiograf|ultra|us\b|eletro|ecg|ecocardio|eco\b|press[aã]o)/i.test(e.nome || "");
const corLinhaEx = (e, x) => (e.recoleta || e.observacaoHist ? "amarelo" : (precisaLaudo(e) ? false : (e.resultado || ["Resultado disponível", "Entregue ao tutor"].includes(x.status))) || e.laudo === "SIM" ? "azul" : "vermelho");
let esF = { busca: "", ano: String(new Date().getFullYear()), mes: String(new Date().getMonth() + 1).padStart(2, "0"), dia: "", tipo: "", prof: "", exame: "", cor: "" };
async function telaEsteira(v, modo) {
  const todos = (await getDocs(query(collection(db, "exames"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.status !== "Cancelado");
  const profs = await carregarProfissionais();
  const agora = () => new Date().toISOString(), quem = () => ({ por: usuario.nome, uid: usuario.uid, em: agora() });
  const gravar = async (x, ex, extra = {}) => { await updateDoc(doc(db, "exames", x.id), { exames: ex, ...extra }); };
  const hist = (x, status) => [...(x.historico || []), { status, por: usuario.nome, em: agora() }];
  const titulo = { executar: "1.2 Requisições a executar", andamento: "1.3 Aguardando resultado — por laboratório", historico: "1.4 Histórico de exames do mês" }[modo];
  const buscaOk = (x) => { const b = norm(esF.busca); return !b || norm(`${x.paciente} ${x.tutor} ${x.veterinario} ${(x.exames || []).map(descEx).join(" ")}`).includes(b); };

  if (modo === "executar") {
    v.innerHTML = `<div class="barra"><h2>${titulo}</h2><input id="bEs" placeholder="Buscar paciente, tutor, exame…" value="${esc(esF.busca)}"><a class="btn primary" href="#nova-solicitacao">+ Nova requisição</a></div>
      <p class="muted small">Passo a passo: 1) clique em <b>Aceitar requisição</b>; 2) marque o ✔ em cada exame que foi coletado/realizado. Quando todos estiverem marcados, a requisição sai daqui e vai para <b>1.3</b> (e para o histórico do mês).</p><div id="esL"></div>`;
    const des = () => { const L = todos.filter((x) => x.status === "Solicitado" && buscaOk(x)).sort((p, q) => (p.dataColeta || "9").localeCompare(q.dataColeta || "9"));
      $("#esL").innerHTML = L.map((x) => { const ex = (x.exames || []).map(normEx), g = {}; ex.forEach((e, k) => (g[destinoEx(e)] ||= []).push({ e, k })); const ac = !!x.aceitoPor, nf = ex.filter(feitoEx).length;
        return `<div class="req-card ${ac ? "aceita" : ""}"><div class="req-topo"><div><b class="req-pac">${esc(x.paciente)}</b> <span class="muted">· ${esc(x.tutor)}</span>${x.prioridade === "Urgente" ? ` <span class="tag critico">Urgente</span>` : ""}
          <div class="small muted">${esc([x.especie, x.raca, x.idade, x.peso && x.peso + " kg"].filter(Boolean).join(" · "))} · Solicitante: ${esc(x.veterinario || "—")} · Aberta por <b>${esc(x.criadoPor || "—")}</b> em ${fmtTs(x.criadoEm)}${x.dataColeta ? ` · 📅 coleta ${fmtData(x.dataColeta.slice(0, 10))} ${esc(x.dataColeta.slice(11, 16))}` : ""}</div></div>
          <div class="req-acoes">${ac ? `<span class="tag ok">Aceita por ${esc(x.aceitoPor)}</span> <span class="tag neutro">${nf}/${ex.length} feitos</span>` : `<button class="btn primary" data-ac="${x.id}">✅ Aceitar requisição</button>`}
          <button class="btn small" data-ed="${x.id}">✏️ Editar</button><button class="btn small" data-pr="${x.id}">🖨 Imprimir</button><button class="btn small" data-st="${x.id}">Status</button></div></div>
          ${Object.entries(g).map(([d, ls]) => `<div class="req-lab"><div class="req-labnome">${esc(d)}</div>${ls.map(({ e, k }) => `<div class="req-linha ${feitoEx(e) ? "feito" : ""}"><label class="req-chk">${ac ? `<input type="checkbox" data-ck="${x.id}|${k}" ${feitoEx(e) ? "checked" : ""}>` : `<span class="muted">○</span>`}
            <span><b>${esc(e.nome)}</b>${e.regiao ? ` (${esc(e.regiao)})` : ""} ${bolinhasTubo(e)} <span class="small muted">${e.pagamento === "Convênio" ? esc(e.convenio) : "Particular"}</span></span></label>
            <span class="small muted">${feitoEx(e) ? "✔ " + esc((e.coleta?.por || e.realizado?.por || "")) + " " + esc(((e.coleta?.coletadoEm || e.realizado?.em || "")).slice(0, 16).replace("T", " ")) : ""}</span></div>`).join("")}</div>`).join("")}</div>`; }).join("") || `<p class="muted">Nenhuma requisição esperando. 👍</p>`; };
    des(); $("#bEs").oninput = (e) => { esF.busca = e.target.value; des(); };
    $("#esL").onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const id = b.dataset.ac || b.dataset.ed || b.dataset.pr || b.dataset.st, x = todos.find((y) => y.id === id); if (!x) return;
      if (b.dataset.ed) return modalExame(x, profs); if (b.dataset.pr) return imprimirExame(x); if (b.dataset.st) return modalStatusExame(x);
      if (b.dataset.ac) { const ex = (x.exames || []).map(normEx).map((e2) => (!isPrest(e2) && (!e2.coleta || e2.coleta.status === "Aguardando") ? { ...e2, coleta: { status: "Aceita", por: usuario.nome, uid: usuario.uid, aceitoEm: agora() } } : e2));
        await gravar(x, ex, { aceitoPor: usuario.nome, aceitoUid: usuario.uid, aceitoEm: agora(), historico: hist(x, "Aceita") }); toast("Requisição aceita. Marque cada exame feito."); render(); } };
    $("#esL").onchange = async (e) => { const c = e.target.closest("[data-ck]"); if (!c) return; const [id, k] = c.dataset.ck.split("|"), x = todos.find((y) => y.id === id), ex = (x.exames || []).map(normEx), e1 = ex[Number(k)];
      if (c.checked) { if (isPrest(e1)) e1.realizado = quem(); else e1.coleta = { ...(e1.coleta || {}), status: "Coletado", por: usuario.nome, uid: usuario.uid, coletadoEm: agora() }; }
      else { if (isPrest(e1)) delete e1.realizado; else e1.coleta = { ...(e1.coleta || {}), status: "Aceita", coletadoEm: null }; }
      const completo = ex.every(feitoEx); await gravar(x, ex, completo ? { status: "Coletado", historico: hist(x, "Coletado") } : {});
      if (completo) { toast("Todos os exames feitos: a requisição foi para 1.3 e para o histórico."); return render(); } x.exames = ex; des(); };
    return;
  }

  if (modo === "andamento") {
    const linhas = []; todos.filter((x) => ["Coletado", "Enviado ao laboratório", "Resultado disponível"].includes(x.status) && buscaOk(x)).forEach((x) => (x.exames || []).map(normEx).forEach((e, k) => { linhas.push({ x, e, k }); }));
    const vp = linhas.filter(({ e }) => precisaLaudo(e));
    const porLab = {}; linhas.filter(({ e }) => !precisaLaudo(e)).forEach((r) => (porLab[destinoEx(r.e)] ||= []).push(r));
    const nomeBtn = (r) => `${r.x.paciente} - ${r.x.tutor} - ${r.e.nome}`;
    const tabela = (L, vp2) => `<table class="tab-linhas"><thead><tr><th>Coletado em</th><th>Paciente / tutor</th><th>Exame</th><th>${vp2 ? "Laudo" : "Resultado"}</th><th>Sistema</th><th>Tutor</th></tr></thead><tbody>${L.sort((a, b) => ((a.e.coleta?.coletadoEm || a.e.realizado?.em || "").localeCompare(b.e.coleta?.coletadoEm || b.e.realizado?.em || ""))).map(({ x, e, k }) => `<tr class="${e.recoleta || e.observacaoHist ? "cor-amarelo" : ""}"><td class="small">${esc((e.coleta?.coletadoEm || e.realizado?.em || "").slice(0, 16).replace("T", " "))}<div class="muted">${esc(e.coleta?.por || e.realizado?.por || "")}</div></td>
      <td><b>${esc(x.paciente)}</b><div class="muted small">${esc(x.tutor || "")}</div></td><td>${esc(e.nome)}${e.regiao ? ` (${esc(e.regiao)})` : ""}</td>
      <td>${vp2 ? (e.laudo === "SIM" ? `<span class="tag ok">Liberado</span>` : `<a class="btn small primary" href="#laudos-pendentes">Liberar laudo</a>`) : `<label><input type="checkbox" data-rs="${x.id}|${k}" ${e.resultado ? "checked" : ""}> recebido</label>`}</td>
      ${[["enviadoSistema", "Sistema"], ["enviadoTutor", "Tutor"]].map(([f]) => `<td><input type="checkbox" data-env="${x.id}|${k}|${f}" ${e[f] ? "checked" : ""} title="${e[f] ? esc((e[f + "Por"] || "") + " " + (e[f + "Em"] || "").slice(0, 16).replace("T", " ")) : ""}"></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    v.innerHTML = `<div class="barra"><h2>${titulo}</h2><input id="bEs" placeholder="Buscar paciente, tutor, exame…" value="${esc(esF.busca)}"></div>
      <p class="muted small">Exames já coletados, separados por quem faz o resultado. Os da <b>VET PLUS</b> (e de imagem) esperam o laudo; os dos outros laboratórios esperam o resultado chegar.</p>
      <div class="req-lab vp"><div class="req-labnome">🏥 VET PLUS e imagem — laudos a liberar <span class="tag critico">${vp.filter(({ e }) => e.laudo !== "SIM").length}</span></div>${vp.length ? tabela(vp, true) : `<p class="muted small" style="padding:6px">Nada aqui.</p>`}</div>
      ${Object.entries(porLab).sort().map(([lab, L]) => `<div class="req-lab"><div class="req-labnome">🧫 ${esc(lab)} <span class="tag neutro">${L.filter(({ e }) => !e.resultado).length} aguardando</span></div>${tabela(L, false)}</div>`).join("")}`;
    $("#bEs").oninput = (e) => { esF.busca = e.target.value; render(); };
    v.onchange = async (ev) => { const c = ev.target; if (!c.dataset) return; const d = c.dataset.rs || c.dataset.env; if (!d) return; const [id, k, f] = d.split("|"), x = todos.find((y) => y.id === id), ex = (x.exames || []).map(normEx), e1 = ex[Number(k)];
      if (c.dataset.rs) { if (c.checked) e1.resultado = quem(); else delete e1.resultado; } else { e1[f] = c.checked; e1[f + "Por"] = c.checked ? usuario.nome : ""; e1[f + "Em"] = c.checked ? agora() : ""; }
      const prontos = ex.every((z) => z.laudo === "SIM" || z.resultado), extra = prontos && x.status === "Coletado" ? { status: "Resultado disponível", historico: hist(x, "Resultado disponível") } : {};
      await gravar(x, ex, extra); toast("Salvo."); if (extra.status) render(); };
    return;
  }

  // histórico do mês
  const anos = [...new Set(todos.map((x) => (x.criadoEm?.toDate?.().getFullYear?.() || new Date().getFullYear()) + ""))].concat(esF.ano).filter((a, i, A) => A.indexOf(a) === i).sort().reverse();
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const dtDe = (x, e) => dataDe(e) || x.criadoEm?.toDate?.().toISOString().slice(0, 10) || "";
  const todasL = []; todos.filter((x) => x.status !== "Solicitado").forEach((x) => (x.exames || []).map(normEx).forEach((e, k) => todasL.push({ x, e, k, d: dtDe(x, e) })));
  const nomesProf = [...new Set(todasL.map(({ e }) => e.realizadoPor || e.laboratorio || "").filter(Boolean))].sort();
  v.innerHTML = `<div class="barra"><h2>${titulo}</h2></div>
    <div class="card" style="padding:8px"><div class="duas"><label>Ano<select id="hA">${opts(anos, esF.ano)}</select></label><label>Mês<select id="hM"><option value="">Todos</option>${MESES.map((m, i) => `<option value="${String(i + 1).padStart(2, "0")}" ${esF.mes === String(i + 1).padStart(2, "0") ? "selected" : ""}>${m}</option>`).join("")}</select></label></div>
    <div class="duas"><label>Dia (opcional)<input type="date" id="hD" value="${esF.dia}"></label><label>Tipo<select id="hT"><option value="">Laboratorial + imagem</option><option value="lab" ${esF.tipo === "lab" ? "selected" : ""}>Só laboratoriais (sangue, fezes, sorologia, PCR, testes rápidos…)</option><option value="img" ${esF.tipo === "img" ? "selected" : ""}>Só imagem (pressão, raio-x, ultrassom, eletro, eco)</option></select></label></div>
    <div class="duas"><label>Laboratório / profissional<select id="hP"><option value="">Todos</option>${opts(nomesProf, esF.prof)}</select></label><label>Tipo de exame (nome)<input id="hE" value="${esc(esF.exame)}" placeholder="ex.: hemograma, ultrassom"></label></div>
    <div class="duas"><label>Buscar paciente / tutor<input id="hB" value="${esc(esF.busca)}"></label><label>Cor<select id="hC"><option value="">Todas</option><option value="vermelho" ${esF.cor === "vermelho" ? "selected" : ""}>🔴 Laudo/resultado não liberado</option><option value="azul" ${esF.cor === "azul" ? "selected" : ""}>🔵 Liberado</option><option value="amarelo" ${esF.cor === "amarelo" ? "selected" : ""}>🟡 Com observação / recoleta</option></select></label></div></div>
    <p class="small"><span class="cor-chip vermelho"></span> não liberado &nbsp; <span class="cor-chip azul"></span> liberado &nbsp; <span class="cor-chip amarelo"></span> observação / alteração / recoleta &nbsp; <span class="muted" id="hN"></span></p>
    <div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Data</th><th>Paciente / tutor</th><th>Exame</th><th>Laboratório / profissional</th><th>Situação</th><th>Comprovante (imagem)</th><th></th></tr></thead><tbody id="hTb"></tbody></table></div>`;
  const des = () => { const q = norm(esF.busca), ne = norm(esF.exame);
    const L = todasL.filter(({ x, e, d }) => (!esF.ano || d.startsWith(esF.ano)) && (!esF.mes || d.slice(5, 7) === esF.mes) && (!esF.dia || d === esF.dia) && (!esF.tipo || (esF.tipo === "img") === ehImagemEx(e)) && (!esF.prof || (e.realizadoPor || e.laboratorio) === esF.prof)
      && (!ne || norm(e.nome).includes(ne)) && (!q || norm(`${x.paciente} ${x.tutor}`).includes(q)) && (!esF.cor || corLinhaEx(e, x) === esF.cor)).sort((a, b) => b.d.localeCompare(a.d));
    $("#hN").textContent = `${L.length} exame(s)`;
    $("#hTb").innerHTML = L.map(({ x, e, k, d }) => { const cor = corLinhaEx(e, x), img = ehImagemEx(e);
      return `<tr class="cor-${cor}"><td>${fmtData(d)}</td><td><b>${esc(x.paciente)}</b><div class="small muted">${esc(x.tutor || "")}</div></td><td>${esc(e.nome)}${e.regiao ? ` (${esc(e.regiao)})` : ""}${e.observacaoHist ? `<div class="small">📝 ${esc(e.observacaoHist)}${e.recoleta ? " — <b>RECOLETAR</b>" : ""}</div>` : ""}</td>
      <td>${esc(e.realizadoPor || e.laboratorio || "")}</td><td>${cor === "azul" ? "Liberado" : cor === "amarelo" ? "Atenção" : "Aguardando liberação"}</td>
      <td>${img ? `<input data-cp="${x.id}|${k}" value="${esc(e.comprovante || "")}" placeholder="cole o nº / link do comprovante" style="min-width:170px"> <button class="btn small" data-nm="${x.id}|${k}" title="Copiar nome padrão do comprovante">📋</button>${e.comprovante && /^https?:/i.test(e.comprovante) ? ` <a href="${esc(e.comprovante)}" target="_blank">🔗</a>` : ""}` : `<span class="muted small">—</span>`}</td>
      <td><button class="btn small" data-ob="${x.id}|${k}">📝 Obs / recoleta</button></td></tr>`; }).join("") || `<tr><td colspan="7" class="muted">Nada neste período.</td></tr>`; };
  des();
  [["hA", "ano"], ["hM", "mes"], ["hD", "dia"], ["hT", "tipo"], ["hP", "prof"], ["hC", "cor"]].forEach(([id, k]) => ($("#" + id).onchange = (e) => { esF[k] = e.target.value; des(); }));
  $("#hE").oninput = (e) => { esF.exame = e.target.value; des(); }; $("#hB").oninput = (e) => { esF.busca = e.target.value; des(); };
  $("#hTb").onchange = async (e) => { const c = e.target.closest("[data-cp]"); if (!c) return; const [id, k] = c.dataset.cp.split("|"); await salvarCampo(id, Number(k), "comprovante", c.value.trim()); const r = todasL.find((z) => z.x.id === id && z.k === Number(k)); if (r) r.e.comprovante = c.value.trim(); toast("Comprovante salvo."); };
  $("#hTb").onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.nm) { const [id, k] = b.dataset.nm.split("|"), r = todasL.find((z) => z.x.id === id && z.k === Number(k)), txt = `${r.x.paciente} - ${r.x.tutor} - ${r.e.nome}`; try { await navigator.clipboard.writeText(txt); toast("Copiado: " + txt); } catch { prompt("Copie:", txt); } }
    if (b.dataset.ob) { const [id, k] = b.dataset.ob.split("|"), r = todasL.find((z) => z.x.id === id && z.k === Number(k));
      abrirModal(`Observação — ${r.e.nome} · ${r.x.paciente}`, `<label>O que aconteceu (alteração, observação, motivo da recoleta…)<textarea name="obs" rows="3">${esc(r.e.observacaoHist || "")}</textarea></label><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="rec" ${r.e.recoleta ? "checked" : ""}> Precisa recoletar</label><p class="muted small">Deixe o texto vazio e desmarque para tirar a cor amarela.</p>`,
      async (f) => { await salvarCampo(id, Number(k), "observacaoHist", f.obs.trim()); await salvarCampo(id, Number(k), "recoleta", !!f.rec); toast("Observação salva."); render(); }, "Salvar"); } };
}

let catalogoCache = null;
async function carregarCatalogo(forcar) {
  if (!catalogoCache || forcar) {
    const todos = (await getDocs(query(collection(db, "catalogoExames"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() })), ids = new Set(todos.map((c) => c.id));
    catalogoCache = todos.filter((c) => c.ativo !== false);
    // Rede de segurança: exames da cópia do catálogo que ainda não estão no Firestore (ex.: importação não feita) entram só para pesquisa.
    try { lerCatalogo(JSON.stringify(CATALOGO_BASE)).forEach((n) => { const { custo, ...pub } = n, id = slugId(n.nome, n.laboratorio); if (!ids.has(id)) catalogoCache.push({ id, ...pub }); }); } catch (e) { console.error("catálogo base", e); }
  }
  return catalogoCache;
}
const ehPA = (e) => /press[aã]o arterial/i.test(e.nome || "");
const paPelaClinica = (e, profs) => ehPA(e) && (/vet ?plus/i.test(e.realizadoPor || "") || profs.some((p) => p.nome === e.realizadoPor && p.tipo !== "Volante / prestador"));
const bolinhasTubo = (c) => { const tb = c?.tubos || c?.variantes?.[0]?.tubos; if (!tb) return ""; const ks = ["roxo", "vermelho", "cinza", "azul"].filter((k) => tb[k]); if (tb.outro) ks.push(tipoOutro(c.nome)); return ks.map((k) => `<span class="tubo-bol" title="${esc(COR_TUBO[k][0])}" style="background:${COR_TUBO[k][1]};width:14px;height:14px"></span>`).join(" "); };
const valorLinha = (e) => (e.pagamento === "Convênio" || !e.valor ? null : Number(e.valor)); // plano de saúde: nunca mostra preço

async function modalExame(x = {}, profs = [], cfg = {}) {
  const cat = await carregarCatalogo();
  if (!cat.length) { toast("Cadastre o catálogo de exames primeiro (aba Catálogo de exames)."); location.hash = "#catalogo"; return; }
  let itens = (x.exames || []).map(normEx).map((e) => ({ ...e }));
  const imgBase = new Map(); [...EXAMES_IMAGEM, ...cat.filter(isPrest).map((c) => c.nome)].forEach((n) => { if (!imgBase.has(norm(n))) imgBase.set(norm(n), n); });
  const imgTab = BANCO.imagemDoBanco(await BANCO.carregarBanco().catch(() => []), IMAGEM_TABELA);
  const porExame = new Map(); imgTab.forEach((t) => { const k = norm(t.exame); if (!porExame.has(k)) porExame.set(k, { nome: t.exame, profs: [] }); porExame.get(k).profs.push({ p: t.profissional, valor: t.valor }); });
  const listaImg = [...porExame.values()].sort((p, q) => p.nome.localeCompare(q.nome, "pt")).map((g) => ({ id: "img|" + g.nome, catId: slugId(g.nome, "imagem"), nome: g.nome, grupo: "Imagem", realizadoPor: "", tipo: "", profs: g.profs }))
    .concat([...imgBase.values()].filter((n) => !porExame.has(norm(n))).map((n) => { const c0 = cat.find((c) => isPrest(c) && norm(c.nome) === norm(n)) || {}; return { ...c0, id: "img|" + n, catId: c0.id || slugId(n, "imagem"), nome: n, grupo: "Imagem", realizadoPor: "", tipo: "", profs: [] }; }));
  const listaVP = LAB_VETPLUS.map((t) => ({ id: "vp|" + t.codigo, catId: slugId(t.nome, "vetplus"), nome: t.nome, laboratorio: "VETPLUS", categoria: t.categoria, tipo: "individual", grupo: "Laboratorial", valor: t.valor, tubos: null, analitos: 0, prazo: "feito na clínica", composicao: [] }));
  // Exames avulsos aparecem UMA vez (ex.: ALT); o laboratório é escolhido na hora. Perfis/painéis continuam por laboratório, com a composição completa.
  const avulsos = [...cat.filter((c) => !isPrest(c) && c.tipo === "individual"), ...listaVP], gmap = new Map();
  avulsos.forEach((c) => { const k = chave(c.nome); if (!gmap.has(k)) gmap.set(k, { id: "g|" + k, catId: "g|" + k, nome: c.nome, grupo: "Laboratorial", tipo: "individual", categoria: c.categoria, variantes: [], composicao: [] }); gmap.get(k).variantes.push(c); });
  // Todo exame de laboratório pode ser feito no LAB VETPLUS (a própria clínica): se não há linha própria na tabela, cria uma com os mesmos dados.
  gmap.forEach((g) => { if (!g.variantes.some((v) => /vet ?plus/i.test(v.laboratorio || ""))) { const b0 = g.variantes[0]; g.variantes.push({ ...b0, id: "vpx|" + g.id, catId: b0.catId || b0.id, laboratorio: "VETPLUS", prazo: "feito na clínica" }); } });
  const listaAvulsos = [...gmap.values()].map((g) => ({ ...g, variantes: g.variantes.sort((p, q) => String(p.laboratorio).localeCompare(q.laboratorio)) })).sort((p, q) => p.nome.localeCompare(q.nome, "pt"));
  const lista = [...listaAvulsos, ...cat.filter((c) => !isPrest(c) && c.tipo !== "individual").sort((p, q) => p.nome.localeCompare(q.nome, "pt")), ...listaImg];
  // Orçamentos recentes: servem para descobrir qual médico/prestador faz cada serviço daquele paciente
  let orcs = []; try { orcs = (await getDocs(query(collection(db, "orcamentos"), orderBy("criadoEm", "desc"), limit(300)))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { console.error("orçamentos", e); }
  const profDoOrcamento = (nomeExame) => { const pet = norm($("#modalCorpo [name=paciente]")?.value || ""), tut = norm($("#modalCorpo [name=tutor]")?.value || ""); if (!pet) return null;
    const tk = (s) => norm(s).split(" ").filter((w) => w.length > 3), te = tk(nomeExame);
    for (const o of orcs) { if (norm(o.pet) !== pet || (tut && norm(o.tutor) !== tut && !norm(o.tutor).includes(tut) && !tut.includes(norm(o.tutor)))) continue;
      const l = (o.linhas || []).find((l) => l.profissional && (() => { const tl = tk(l.nome); return te.length && (te.every((w) => tl.some((z) => z.includes(w) || w.includes(z))) || tl.length && tl.every((w) => te.some((z) => z.includes(w) || w.includes(z)))); })());
      if (l) return { prof: l.profissional, numero: o.numero }; }
    return null; };
  let petsCad = []; try { petsCad = await carregarPets(); } catch (e) { console.error("pets", e); }
  let modoAdd = null, pend = null, tipoReq = "Laboratorial";
  const pag0 = itens[0] ? { pagamento: itens[0].pagamento, convenio: itens[0].convenio } : { pagamento: "Particular", convenio: "" };
  const nomesProf = [...new Set([...EXECUTORES_IMAGEM, ...imgTab.map((t) => t.profissional), ...profs.map((p) => p.nome)])], vetIni = x.veterinario || meuProfissional(profs)?.nome || "";
  abrirModal(x.id ? "Editar requisição de exames" : "Nova requisição de exames", `
    <h3 style="margin:4px 0">1. Dados do paciente</h3>
    <div class="pane-s"><h3 class="pn-h">🔎 O paciente já tem cadastro?</h3><p class="pn-nota">Digite o nome do pet, do tutor, o CPF, o telefone ou o microchip. Ao tocar no resultado, os dados abaixo são preenchidos e a requisição fica ligada ao cadastro. Se não achar, preencha à mão: o sistema cria o cadastro ao salvar (precisa do CPF).</p>
      <input id="pacBusca" autocomplete="off" placeholder="Pet, tutor, CPF, telefone ou microchip"><div id="pacRes" class="res-cat" style="max-height:180px"></div><div id="pacVinc" class="small"></div><input type="hidden" name="petId" value="${esc(x.petId || "")}"></div>
    <label>Prioridade<select name="prioridade">${opts(["Rotina", "Urgente"], x.prioridade)}</select></label>
    <div class="duas"><label>Nome e sobrenome do pet<input name="paciente" required value="${esc(x.paciente)}"></label>
    <label>Nome e sobrenome do tutor<input name="tutor" required value="${esc(x.tutor)}"></label></div>
    <div class="duas"><label>Microchip do pet<input name="microchip" inputmode="numeric" value="${esc(x.microchip)}" placeholder="15 números"></label><label>CPF do tutor<input name="tutorCpf" inputmode="numeric" value="${esc(fmtCpf(x.tutorCpf))}" placeholder="000.000.000-00"></label></div>
    <div class="duas"><label>Espécie<input name="especie" list="dlEsp" value="${esc(x.especie)}" placeholder="Canina, Felina…"></label><label>Raça<input name="raca" value="${esc(x.raca)}"></label></div>
    <datalist id="dlEsp"><option>Canina</option><option>Felina</option><option>Silvestre</option></datalist>
    <div class="duas"><label>Sexo<input name="sexo" list="dlSexo" value="${esc(x.sexo)}"></label><label>Peso (kg)<input name="peso" value="${esc(x.peso)}"></label></div>
    <datalist id="dlSexo"><option>Macho</option><option>Fêmea</option><option>Macho castrado</option><option>Fêmea castrada</option></datalist>
    <div class="duas"><label>Idade do pet<input name="idade" value="${esc(x.idade)}"></label><label>Telefone do tutor<input name="telefone" value="${esc(x.telefone)}"></label></div>
    <div class="duas"><label>Médico(a) veterinário(a) solicitante<input name="veterinario" value="${esc(x.veterinario)}" placeholder="digite o nome"></label><label>CRMV<input name="crmv" value="${esc(x.crmv)}" placeholder="digite o CRMV"></label></div>
    <label>📅 Data e hora da coleta <span class="muted small">(pode programar para uma data futura, ex.: 30/12 às 09:00)</span><input type="datetime-local" name="dataColeta" id="dtColeta" required value="${esc(x.dataColeta || agoraLocal())}"></label>
    <h3 style="margin:12px 0 4px">2. Exames da requisição</h3>
    <div class="barra"><b>O que você vai pedir?</b><button type="button" class="btn primary" id="mLab">🧪 Exame laboratorial</button><button type="button" class="btn primary" id="mImg">🩻 Exame de imagem</button><button type="button" class="btn" id="mOut">📝 Outro exame (digitar à mão)</button></div>
    <div id="boxAdd" class="hidden pane-s">
    <h3 class="pn-h"><span class="step">1</span> Pesquisar no catálogo</h3><p class="pn-nota">Digite o nome do exame, perfil ou painel (ex.: albumina, alt, perfil renal). Para ver só um laboratório, escreva o nome dele junto (ex.: albumina veter). <b>O que aparece aqui ainda não está na requisição.</b> Toque no exame para incluir.</p>
    <label id="lblBusca"><span>Pesquisar</span><input id="addCat" autocomplete="off" placeholder="Digite para filtrar — a lista completa fica logo abaixo"></label>
    <div id="resCat" class="res-cat" style="max-height:300px"></div>
    <div id="multiArea"><label><span>✍ Ou digite <b>vários exames de uma vez</b>, separados por vírgula</span><textarea id="multi" rows="2" placeholder="creatinina, albumina, fosfatase alcalina, triglicerídeos"></textarea></label>
    <div class="barra"><button type="button" class="btn" id="multiBtn">🔎 Procurar esses exames</button></div><div id="multiBox"></div></div></div>
    <div id="pendBox" class="card hidden" style="padding:10px;border:2px solid #2f6fd0"></div>
    <div class="pane-r"><h3 class="pn-h"><span class="step">2</span> Incluídos nesta requisição <span class="cnt" id="cntInc">0</span></h3><div id="itensEx"></div></div><div id="rodapeEx"></div>
    <label>Suspeita clínica / observações<textarea name="obs" rows="2">${esc(x.obs)}</textarea></label>`,
  async (f) => {
    lerItens();
    if (!itens.length) throw new Error("Adicione pelo menos um exame.");
    if (itens.some((e) => !e.realizadoEm)) throw new Error("Informe a data e hora de realização de cada exame.");
    if (itens.some((e) => isPrest(e) && !e.realizadoPor)) throw new Error("Escolha o profissional que vai realizar cada exame de imagem.");
    itens.forEach((e) => { e.origem = e.pagamento === "Convênio" ? String(e.convenio).toUpperCase() : "PARTICULAR";
      if (isPrest(e) && /vet ?plus/i.test(e.realizadoPor || "")) e.laboratorio = "VETPLUS"; // imagem feita na clínica entra como LAB VETPLUS
      if (/vet ?plus/i.test(e.laboratorio || "")) e.laboratorio = "VETPLUS";
      if (/vetplus/i.test(e.laboratorio || "") && e.laudo !== "SIM") e.laudoPendente = true; }); // VETPLUS = laudo feito aqui: vai para "Liberar laudos"
    const tipoDe = (g) => (g.every(isPrest) ? "Imagem" : g.some(isPrest) ? "Mista" : "Laboratorial"), grupos = [itens]; // uma REQUISIÇÃO DE EXAMES leva vários exames, de vários laboratórios/profissionais, cada um com seu pagamento
    const base = { paciente: f.paciente.trim(), especie: f.especie, raca: f.raca, idade: f.idade, peso: f.peso, sexo: f.sexo, tutor: f.tutor.trim(), telefone: f.telefone,
      veterinario: f.veterinario.trim(), crmv: (f.crmv || "").trim(), prioridade: f.prioridade, obs: f.obs, dataColeta: f.dataColeta, microchip: soDig(f.microchip), tutorCpf: soDig(f.tutorCpf), petId: f.petId || "" };
    try { // liga a requisição ao cadastro: cria/atualiza tutor e pet (microchip, telefone, CPF)
      const cpf = soDig(f.tutorCpf);
      if (cpf && cpfValido(cpf)) {
        await setDoc(doc(db, "tutores", cpf), { cpf, nome: f.tutor.trim(), telefone: f.telefone || "", ...(f.telefone ? { whatsapp: f.telefone } : {}) }, { merge: true });
        const esp = /fel|gat/i.test(f.especie || "") ? "Felina" : /can|c[ãa]o|cachorr/i.test(f.especie || "") ? "Canina" : "Outra";
        const ja = petsCad.find((p) => p.id === f.petId) || petsCad.find((p) => soDig(p.tutorCpf) === cpf && norm(p.nome) === norm(f.paciente));
        const campos = { ...(soDig(f.microchip) ? { microchip: soDig(f.microchip) } : {}), ...(f.telefone ? { telefone: f.telefone } : {}), ...(f.raca ? { raca: f.raca } : {}) };
        if (ja) { if (Object.keys(campos).length) await updateDoc(doc(db, "pets", ja.id), campos); base.petId = ja.id; }
        else { const r = await addDoc(collection(db, "pets"), { nome: f.paciente.trim(), especie: esp, raca: f.raca || "", sexo: f.sexo || "", tutorNome: f.tutor.trim(), tutorCpf: cpf, telefone: f.telefone || "", whatsapp: f.telefone || "", microchip: soDig(f.microchip), tutorUid: "", ativo: true, criadoEm: serverTimestamp() }); base.petId = r.id; }
      } else if (f.tutorCpf) toast("CPF inválido: a requisição foi salva sem ligar ao cadastro.");
    } catch (er) { console.error("cadastro", er); }
    const origTipo = null;
    let iOrig = grupos.findIndex((g) => tipoDe(g) === origTipo); if (iOrig < 0) iOrig = 0;
    for (const [i, g] of grupos.entries()) {
      const d = JSON.parse(JSON.stringify({ ...base, tipoReq: tipoDe(g), exames: g, pagamento: g.some((e) => e.pagamento === "Convênio") ? "Convênio" : "Particular", convenio: [...new Set(g.map((e) => e.convenio).filter(Boolean))].join(", ") })); // JSON: tira campos "undefined", que o Firestore recusa
      if (x.id && i === iOrig) await updateDoc(doc(db, "exames", x.id), { ...d, editado: true, edicoes: [...(x.edicoes || []), { por: usuario.nome, em: new Date().toISOString() }] });
      else await addDoc(collection(db, "exames"), { ...d, status: "Solicitado", historico: [{ status: "Solicitado", por: usuario.nome, em: new Date().toISOString() }], criadoPor: usuario.nome, criadoUid: usuario.uid, criadoEm: serverTimestamp() });
    }
    toast("Requisição de exames salva. " + (itens.some((e) => e.laudoPendente || isPrest(e)) ? "Exames de imagem e do LAB VETPLUS foram para Laudos → Liberar laudos. " : "") + "Ela já está no histórico.");
    cfg.aposSalvar?.();
  });
  $("#modal").classList.add("modal-cheio"); // requisição ocupa a tela inteira
  const idadeDe = (n) => { if (!n) return ""; const d = new Date(n + "T12:00:00"), h = new Date(); let m = (h.getFullYear() - d.getFullYear()) * 12 + h.getMonth() - d.getMonth(); if (h.getDate() < d.getDate()) m--; return m < 0 ? "" : m >= 12 ? Math.floor(m / 12) + " ano(s)" + (m % 12 ? " e " + (m % 12) + " mês(es)" : "") : m + " mês(es)"; };
  const setF = (n, v) => { const el = $(`#modalCorpo [name=${n}]`); if (el && v != null) el.value = v; };
  const achaPac = () => { const t = $("#pacBusca").value.trim(), q = norm(t), dg = soDig(t); if (!t) return ($("#pacRes").innerHTML = "");
    const r = petsCad.filter((p) => norm(`${p.nome} ${p.tutorNome}`).includes(q) || (dg.length >= 3 && [p.tutorCpf, p.telefone, p.whatsapp, p.microchip].some((z) => soDig(z).includes(dg)))).slice(0, 12);
    $("#pacRes").innerHTML = r.map((p) => `<button type="button" class="res-item" data-pid="${p.id}"><b>${esc(p.nome)}</b> · ${esc(p.tutorNome || "")} <span class="muted small">${esc(p.especie || "")} ${p.microchip ? "· chip " + esc(p.microchip) : ""} ${p.telefone ? "· " + esc(p.telefone) : ""} ${p.tutorCpf ? "· CPF " + esc(fmtCpf(p.tutorCpf)) : ""}</span></button>`).join("") || `<span class="muted small">Nenhum cadastro encontrado — preencha os dados abaixo (com o CPF do tutor) e o cadastro será criado ao salvar.</span>`; };
  $("#pacBusca").oninput = achaPac;
  $("#pacRes").onclick = (ev) => { const b = ev.target.closest("[data-pid]"); if (!b) return; const p = petsCad.find((z) => z.id === b.dataset.pid); if (!p) return;
    setF("petId", p.id); setF("paciente", p.nome); setF("tutor", p.tutorNome); setF("especie", p.especie); setF("raca", p.raca); setF("sexo", p.sexo); setF("telefone", p.whatsapp || p.telefone); setF("microchip", p.microchip || ""); setF("tutorCpf", fmtCpf(p.tutorCpf)); setF("idade", idadeDe(p.nascimento));
    $("#pacRes").innerHTML = ""; $("#pacBusca").value = ""; $("#pacVinc").innerHTML = `<span class="tag ok">✔ Ligado ao cadastro: ${esc(p.nome)} · ${esc(p.tutorNome || "")}</span> <span class="muted">Confira os dados e complete o que faltar.</span>`; };
  if (x.petId) { const p = petsCad.find((z) => z.id === x.petId); if (p) $("#pacVinc").innerHTML = `<span class="tag ok">✔ Ligado ao cadastro: ${esc(p.nome)}</span>`; }
  $("#dtColeta").onchange = (ev) => { lerItens(); itens.forEach((e) => (e.realizadoEm = ev.target.value)); desenhar(); };
  const setModo = (m) => { modoAdd = m; pend = null; $("#pendBox").classList.add("hidden"); $("#boxAdd").classList.remove("hidden"); $("#mLab").classList.toggle("primary", m === "Laboratorial"); $("#mImg").classList.toggle("primary", m === "Imagem"); $("#addCat").value = ""; $("#multiArea").classList.toggle("hidden", m !== "Laboratorial"); $("#multiBox").innerHTML = ""; buscar(); $("#addCat").focus(); };
  $("#mLab").onclick = () => setModo("Laboratorial"); $("#mImg").onclick = () => setModo("Imagem");
  // Exame em aberto / fora do catálogo: nome digitado à mão, laboratório (ou profissional, se for imagem) e Particular/Plano
  $("#mOut").onclick = () => { pend = null; $("#boxAdd").classList.add("hidden"); $("#mLab").classList.remove("primary"); $("#mImg").classList.remove("primary");
    const bx = $("#pendBox"); bx.classList.remove("hidden");
    bx.innerHTML = `<b>📝 Outro exame (fora do catálogo)</b><p class="small muted" style="margin:2px 0">Use para exames que não estão na lista ou que já foram feitos e ficaram em aberto.</p>
      <div class="aviso-av">⚠ <b>Exame fora da lista:</b> o sistema não sabe quantos tubos nem qual material ele pede. Pode ser necessário <b>mais de um tubo</b>, um <b>tubo diferente</b> ou <b>outro material de coleta</b>. Confirme com o laboratório e anote abaixo.</div>
      <label>Material / tubo necessário (se souber)<input id="avMat" placeholder="ex.: 2 tubos roxos, soro congelado, swab, urina…"></label>
      <label>Nome do exame<input id="avNome" placeholder="ex.: Cortisol pós-dexametasona"></label>
      <div class="duas"><label>Tipo<select id="avTipo"><option>Laboratorial</option><option>Imagem</option></select></label>
      <label id="avLabL">Laboratório<input id="avLab" list="dlAvLab" placeholder="ex.: VETERINARY, LIAN, TECSA…"></label><label id="avProfL" class="hidden">Profissional que realizou<input id="avProf" list="dlAvProf" placeholder="nome do profissional"></label></div>
      <datalist id="dlAvLab">${[...new Set([...LABORATORIOS, "VETPLUS", ...cat.map((c) => c.laboratorio).filter(Boolean)])].sort().map((l) => `<option value="${esc(l)}">`).join("")}</datalist><datalist id="dlAvProf">${nomesProf.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      <div class="duas"><label>Este exame é<select id="avPg"><option>Particular</option><option value="Plano">Plano de saúde</option></select></label><label id="avPlL" class="hidden">Qual plano<select id="avPlano">${opts(CONVENIOS, "")}</select></label><label id="avValL">Valor cobrado (opcional)<input type="number" step="0.01" min="0" id="avVal" placeholder="0,00"></label></div>
      <label id="avDescL" class="hidden">Descrição (região / como foi pedido)<input id="avDesc"></label>
      <div class="barra"><button type="button" class="btn primary" id="avOk">Adicionar à requisição</button><button type="button" class="btn" id="avNao">Cancelar</button></div>`;
    const mud = () => { const im = $("#avTipo").value === "Imagem", pl = $("#avPg").value === "Plano"; $("#avLabL").classList.toggle("hidden", im); $("#avProfL").classList.toggle("hidden", !im); $("#avDescL").classList.toggle("hidden", !im); $("#avPlL").classList.toggle("hidden", !pl); $("#avValL").classList.toggle("hidden", pl); };
    $("#avTipo").onchange = $("#avPg").onchange = mud; mud(); bx.scrollIntoView({ block: "nearest" }); $("#avNome").focus();
    $("#avNao").onclick = () => bx.classList.add("hidden");
    $("#avOk").onclick = () => { const nome = $("#avNome").value.trim(), im = $("#avTipo").value === "Imagem", pl = $("#avPg").value === "Plano";
      if (!nome) return toast("Digite o nome do exame."); if (im && !$("#avProf").value.trim()) return toast("Diga qual profissional realizou."); if (!im && !$("#avLab").value.trim()) return toast("Diga qual laboratório.");
      lerItens(); const lab = $("#avLab").value.trim(), quando = $("#dtColeta").value || agoraLocal();
      itens.push({ realizadoEm: quando, catId: "", nome, grupo: im ? "Imagem" : "Outros", avulso: true, material: $("#avMat").value.trim(), realizadoPor: im ? $("#avProf").value.trim() : "", regiao: im ? $("#avDesc").value.trim() : "", laboratorio: im ? "" : (/vet ?plus/i.test(lab) ? "VETPLUS" : lab.toUpperCase()), pontos: 1,
        pagamento: pl ? "Convênio" : "Particular", convenio: pl ? $("#avPlano").value : "", valor: pl ? 0 : Number($("#avVal").value || 0), tubos: null, analitos: 0, prazo: "", composicao: [], coleta: im ? null : { status: "Aguardando" } });
      bx.classList.add("hidden"); desenhar(); toast("Exame incluído. Pode adicionar outro."); }; };
  function lerItens() {
    $("#itensEx").querySelectorAll("[data-k]").forEach((r) => { const e = itens[r.dataset.k]; if (!e) return;
      e.realizadoEm = r.querySelector(".ih").value; e.pagamento = r.querySelector(".ip").value; e.convenio = e.pagamento === "Convênio" ? r.querySelector(".ic").value : "";
      if (isPrest(e)) { e.realizadoPor = r.querySelector(".ir").value; e.laudoPor = r.querySelector(".il").value; e.regiao = r.querySelector(".id").value; } else { const sl = r.querySelector(".ilab"); if (sl) e.laboratorio = /vet ?plus/i.test(sl.value) ? "VETPLUS" : sl.value; } });
    $("#itensEx").querySelectorAll("[data-pa]").forEach((r) => { const e = itens[r.dataset.pa]; if (e) { e.pa = [...r.querySelectorAll("input[type=number]")].map((i) => i.value); e.membro = r.querySelector(".pm")?.value || ""; } });
  }
  function desenhar() {
    const labsSel = [...new Set([...LABORATORIOS, ...cat.map((c) => c.laboratorio).filter(Boolean), ...itens.map((e) => e.laboratorio).filter(Boolean), "VETPLUS"].map((l) => (/vet ?plus/i.test(l) ? "VETPLUS" : l)))].sort();
    const dest = (e) => isPrest(e) ? `Descrição <input class="id" value="${esc(e.regiao || "")}" placeholder="ex.: crânio e tórax (como o médico pediu)"><br>Realizado por <select class="ir"><option value="">— escolha —</option>${[...new Set([...nomesProf, e.realizadoPor].filter(Boolean))].map((n) => `<option ${n === e.realizadoPor ? "selected" : ""}>${esc(n)}</option>`).join("")}</select><br>Laudo <select class="il">${`<option value="">—</option>` + profs.map((p) => `<option ${p.nome === e.laudoPor ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select>` : `<select class="ilab">${labsSel.map((l) => `<option ${l === e.laboratorio ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    $("#cntInc").textContent = itens.length;
    $("#itensEx").innerHTML = itens.length ? `<datalist id="dlProf">${nomesProf.map((n) => `<option value="${esc(n)}">`).join("")}</datalist><table><thead><tr><th>Exame</th><th>Laboratório / realizado por</th><th>Pagamento</th><th>Valor</th><th>Realização</th><th></th></tr></thead><tbody>${itens.map((e, k) => `<tr data-k="${k}">
      <td><b>${esc(e.nome)}</b> ${bolinhasTubo(e)}${e.avulso ? `<div class="aviso-av">⚠ Exame fora da lista: pode precisar de <b>mais de um tubo</b>, <b>tubo diferente</b> ou <b>outro material de coleta</b>. Confirme com o laboratório.${e.material ? `<br>Material informado: <b>${esc(e.material)}</b>` : ""}</div>` : ""}${e.composicao?.length ? `<div class="muted small">Inclui: ${e.composicao.map(esc).join(", ")}</div>` : ""}<div class="small muted">⏱ Liberação: ${esc(prazoDe(e, isPrest(e)))}</div></td>
      <td class="small">${dest(e)}</td>
      <td><select class="ip">${opts(["Particular", "Convênio"], e.pagamento || "Particular")}</select> <select class="ic ${e.pagamento === "Convênio" ? "" : "hidden"}">${opts(CONVENIOS, e.convenio)}</select></td>
      <td>${valorLinha(e) != null ? brl(valorLinha(e)) : e.pagamento === "Convênio" ? `<span class="muted small">plano</span>` : "—"}</td>
      <td><input type="datetime-local" class="ih" value="${esc(e.realizadoEm || "")}" required></td>
      <td><button type="button" class="btn small danger" data-rmk="${k}">✕</button></td></tr>
      ${ehPA(e) ? `<tr data-pa="${k}"><td colspan="6"><b>Pressão arterial sistólica (mmHg)</b> <span class="muted small">5 a 6 aferições e o membro — vão direto para o laudo; não precisa de outro exame na requisição</span>
        <div class="duas6">${[0, 1, 2, 3, 4, 5].map((j) => `<input type="number" min="0" placeholder="${j + 1}ª" value="${esc((e.pa || [])[j] ?? "")}">`).join("")}</div>
        <label style="margin-top:6px">Membro aferido<select class="pm"><option value="">— escolha —</option>${["Anterior direito", "Anterior esquerdo", "Posterior direito", "Posterior esquerdo", "Cauda", "Outro (escrever em Descrição)"].map((m) => `<option ${m === e.membro ? "selected" : ""}>${m}</option>`).join("")}</select></label></td></tr>` : ""}`).join("")}</tbody></table>` : `<p class="muted small">Nenhum exame adicionado.</p>`;
    $("#itensEx").querySelectorAll(".ip").forEach((s) => (s.onchange = () => { lerItens(); desenhar(); }));
    $("#itensEx").querySelectorAll(".ilab").forEach((s) => (s.onchange = () => { lerItens();
      itens.forEach((e) => { if (isPrest(e) || (e.composicao || []).length) return; const k = avulsos.find((z) => chave(z.nome) === chave(e.nome) && z.laboratorio === e.laboratorio);
        if (k && (e.catId || "") !== (k.catId || k.id)) Object.assign(e, { catId: k.catId || k.id, valor: k.valor || 0, tubos: k.tubos || null, analitos: k.analitos || 0, prazo: k.prazo || "" });
        if (e.laboratorio === "VETPLUS") e.prazo = "feito na clínica"; });
      desenhar(); }));
    $("#itensEx").querySelectorAll("[data-rmk]").forEach((b) => (b.onclick = () => { lerItens(); itens.splice(b.dataset.rmk, 1); desenhar(); }));
    rodape();
  }
  function rodape() {
    const part = itens.filter((e) => valorLinha(e) != null), soma = part.reduce((s, e) => s + valorLinha(e), 0), tb = tubosPorLab(itens);
    const av = itens.filter((e) => e.avulso);
    $("#rodapeEx").innerHTML = (av.length ? `<div class="aviso-av grande">⚠ <b>Atenção:</b> ${av.length === 1 ? "1 exame foi digitado à mão" : av.length + " exames foram digitados à mão"} (${av.map((e) => esc(e.nome)).join(", ")}). A contagem de tubos abaixo <b>não inclui</b> ${av.length === 1 ? "esse exame" : "esses exames"}. Ele pode precisar de mais de um tubo, de um tubo diferente ou de outro material de coleta — confirme com o laboratório antes de coletar.</div>` : "") + (part.length ? `<p style="text-align:right"><b>Total particular: ${brl(soma)}</b> <span class="muted small">(exames por plano não entram)</span></p>` : "") +
      (tb.labs.length ? `<div class="card tubos"><h3 class="pn-h" style="margin-top:0">🧪 Tubos e recipientes por laboratório</h3><p class="pn-nota">Laboratórios diferentes não dividem tubo. Vermelho = 1 tubo a cada 10 análises de soro.</p>
        <div class="tubos-grade">${tb.labs.map((l) => `<div class="labbox"><h4>${esc(l.lab)}</h4>${["roxo", "vermelho", "cinza", "azul", "lamina", "urina", "fezes", "histo", "outro"].filter((k) => l[k]).map((k) => `<div class="tl"><span class="dot" style="background:${COR_TUBO[k][1]}"></span>${COR_TUBO[k][0]}<b>${l[k]}</b></div>`).join("") || `<div class="muted">sem coleta</div>`}<p class="pn-nota" style="margin:8px 0 0">${esc(l.comentario || "")}</p></div>`).join("")}</div>
        <div class="tot">${Object.entries(tb.total).filter(([, n]) => n).map(([c, n]) => `<span class="tg"><span class="dot" style="background:${COR_TUBO[c][1]}"></span>${COR_TUBO[c][0].split(" (")[0]}: ${n}</span>`).join("") || "—"}</div></div>` : "");
  }
  function buscar() {
    const q = norm($("#addCat").value).split(/\s+/).filter(Boolean), nl = (c) => norm(`${c.nome} ${c.laboratorio || ""} ${c.categoria || ""} ${(c.profs || []).map((p) => p.p).join(" ")} ${(c.variantes || []).map((v) => v.laboratorio).join(" ")} ${(c.composicao || []).join(" ")}`);
    const r = lista.filter((c) => modoAdd && isPrest(c) === (modoAdd === "Imagem") && (() => { const t = nl(c); return q.every((w) => t.includes(w)); })());
    const partes = $("#addCat").value.split(/[,;\n]/).map((s) => s.trim()).filter((s) => s.length > 1);
    const banner = modoAdd === "Laboratorial" && partes.length >= 2 ? `<div class="aviso-info"><b>💡 Você digitou ${partes.length} exames.</b> Mesmo sem um perfil que reúna todos, eles podem entrar como <b>um único pedido</b> (mesmo laboratório e mesmo plano), com os tubos já somados.<br><button type="button" class="btn primary small" id="juntarBtn" style="margin-top:6px">Pedir estes ${partes.length} exames juntos</button></div>` : "";
    $("#resCat").innerHTML = banner + r.map((c) => `<button type="button" class="res-item" data-id="${esc(c.id)}"><span class="res-nome">${esc(c.nome)}</span> ${bolinhasTubo(c)} ${c.variantes ? c.variantes.map((v) => `<span class="tag neutro">${esc(v.laboratorio)}</span>`).join(" ") : `<span class="tag neutro">${esc(isPrest(c) ? "Imagem" : c.laboratorio)}</span>`} <span class="muted small">${c.profs?.length ? esc(c.profs.map((p) => p.p).join(", ")) + " · " : ""}${esc(c.tipo && c.tipo !== "individual" ? c.tipo + " · " : "")}${c.profs?.length ? "" : "⏱ " + esc(prazoDe(c, isPrest(c)))}</span>${c.valor ? `<span style="float:right">${brl(c.valor)}</span>` : ""}${!c.variantes && (c.composicao || []).length ? `<div class="small" style="margin-top:3px"><b>Inclui:</b> ${c.composicao.map(esc).join(" · ")}</div>` : ""}</button>`).join("") || `<p class="muted small">Nada encontrado na lista.</p>`;
  }
  $("#addCat").oninput = buscar;
  $("#resCat").onclick = (e) => { if (e.target.closest("#juntarBtn")) { $("#multi").value = $("#addCat").value; $("#addCat").value = ""; buscar(); $("#multi").scrollIntoView({ block: "center" }); return procurarMulti(false); }
     const b = e.target.closest("[data-id]"); if (!b) return; const c = lista.find((c) => c.id === b.dataset.id); if (c) abrirPend(c); };
  function abrirPend(c, labFixo) {
    pend = c; const bx = $("#pendBox"); bx.classList.remove("hidden");
    const ehPerfil = !isPrest(c) && ["perfil", "painel"].includes(c.tipo) && (c.composicao || []).length;
    bx.innerHTML = `<b>${esc(c.nome)}</b> <span class="tag neutro">${esc(isPrest(c) ? "Imagem" : c.variantes ? "avulso" : c.laboratorio)}</span>
      ${c.variantes ? `<label>Laboratório que vai fazer<select id="pgLab">${c.variantes.map((v) => `<option value="${esc(v.laboratorio)}">${esc(v.laboratorio)}${v.valor ? " — " + brl(v.valor) : ""}${v.prazo ? " · " + esc(v.prazo) : ""}</option>`).join("")}</select></label>` : ""}
      ${!c.variantes && (c.composicao || []).length ? `<div class="small"><b>Este ${esc(c.tipo)} inclui ${c.composicao.length} exames:</b> ${c.composicao.map(esc).join(" · ")}</div>` : ""}
      ${isPrest(c) ? `<label>Profissional que realiza<select id="pgProf"></select></label>` : ""}
      <div class="duas"><label>Este exame é<select id="pgTipo"><option>Particular</option><option value="Plano">Plano de saúde</option></select></label>
      <label id="pgPlanoBox" class="hidden">Qual plano<select id="pgPlano">${opts(CONVENIOS, "")}</select></label></div>
      <p id="pgAviso" class="small hidden" style="color:#b25e00">Plano de saúde geralmente não aceita perfil: este perfil será lançado <b>exame por exame</b> (${(c.composicao || []).length} exames).</p>
      <div class="barra"><button type="button" class="btn primary" id="pgOk">Adicionar à requisição</button><button type="button" class="btn" id="pgNao">Cancelar</button></div>`;
    const sug = isPrest(c) ? profDoOrcamento(c.nome) : null; if (sug) bx.insertAdjacentHTML("beforeend", `<p class="small" style="color:#0b6b3a">💡 Pelo orçamento nº ${esc(sug.numero)}, este serviço é de <b>${esc(sug.prof)}</b> (já escolhido abaixo).</p>`);
    const tipoImg = (n) => { n = norm(n); if (/cardio|eletro|pressao arterial|\becg\b/.test(n)) return "cardio"; if (/ultra|elastograf|ecograf/.test(n)) return "ultrassom"; if (/raio|\brx\b/.test(n)) return "raio-x"; return ""; };
    const valProf = (p) => c.profs?.find((x) => x.p === p)?.valor;
    const profSel = () => { if (!isPrest(c)) return; const pl = $("#pgTipo").value === "Plano", cur = $("#pgProf").value || sug?.prof || "", T = tipoImg(c.nome);
      const fixos = PROFISSIONAIS_IMAGEM.filter((f) => !T || f.faz.includes(T)).map((f) => f.nome), todosFixos = PROFISSIONAIS_IMAGEM.map((f) => f.nome);
      const lista = T ? fixos : (c.profs?.length ? c.profs.map((x) => x.p) : nomesProf), outros = T ? (c.profs || []).map((x) => x.p).filter((p) => !todosFixos.includes(p)) : [];
      const op = (p) => { const v = valProf(p); return `<option value="${esc(p)}" ${p === cur ? "selected" : ""}>${esc(p)}${pl ? "" : v ? " — " + brl(v) : T ? " (sem valor no banco)" : ""}</option>`; };
      $("#pgProf").innerHTML = `<option value="">— escolha o profissional —</option>` + lista.map(op).join("") + (outros.length ? `<optgroup label="Outros da tabela">${outros.map(op).join("")}</optgroup>` : "") + (cur && ![...lista, ...outros].includes(cur) ? `<option selected>${esc(cur)}</option>` : ""); };
    const mudou = () => { const pl = $("#pgTipo").value === "Plano"; $("#pgPlanoBox").classList.toggle("hidden", !pl); $("#pgAviso").classList.toggle("hidden", !(pl && ehPerfil)); profSel(); };
    $("#pgTipo").onchange = mudou; mudou(); bx.scrollIntoView({ block: "nearest" });
    $("#pgNao").onclick = () => { pend = null; bx.classList.add("hidden"); };
    $("#pgOk").onclick = () => { const pl = $("#pgTipo").value === "Plano", pg = { pagamento: pl ? "Convênio" : "Particular", convenio: pl ? $("#pgPlano").value : "" }, quando = $("#dtColeta").value || agoraLocal();
      const k0 = c.variantes ? (c.variantes.find((v) => v.laboratorio === $("#pgLab").value) || c.variantes[0]) : c, prof = isPrest(c) ? $("#pgProf").value : ""; if (isPrest(c) && !prof) return toast("Escolha o profissional que realiza o exame.");
      const base = (k, extra = {}) => ({ realizadoEm: quando, catId: k.catId || k.id, nome: k.nome, grupo: k.grupo, realizadoPor: prof, laboratorio: isPrest(k) ? "" : k.laboratorio, pontos: Number(k.pontos || 1), ...pg, valor: k.valor || 0, tubos: k.tubos || null, analitos: k.analitos || 0, prazo: k.prazo || "", composicao: k.composicao || [], coleta: isPrest(k) ? null : { status: "Aguardando" }, ...extra });
      lerItens(); let faltou = [];
      if (pl && ehPerfil) { // plano: um por um (individuais, do mesmo laboratório quando existir)
        const indiv = cat.filter((k) => !isPrest(k) && k.tipo === "individual");
        c.composicao.forEach((nm) => { const ch = chave(nm), ok = indiv.filter((k) => chave(k.nome) === ch); const k = ok.find((z) => z.laboratorio === c.laboratorio) || [...ok].sort((p, q) => p.valor - q.valor)[0];
          if (k) itens.push(base(k, { obsPerfil: c.nome })); else faltou.push(nm); });
      } else { const v = isPrest(c) ? valProf(prof) : undefined; itens.push(base(k0, v ? { valor: v } : {})); }
      if (pl && LABS_PLANO?.length) itens.forEach((e) => { if (e.pagamento === "Convênio" && !isPrest(e) && !LABS_PLANO.includes(e.laboratorio)) e.laboratorio = LABS_PLANO[0]; });
      pend = null; bx.classList.add("hidden"); $("#addCat").value = ""; buscar(); desenhar();
      toast(faltou.length ? `Incluído. Sem exame avulso para: ${faltou.join(", ")} — inclua à mão.` : "Exame incluído. Pode escolher o próximo."); };
  }
  // ---- digitar vários exames separados por vírgula ----
  const achaGrupo = (termo) => { const t = norm(termo).trim(); if (!t) return null; const ws = t.split(/\s+/);
    const ex = listaAvulsos.filter((g) => norm(g.nome) === t || chave(g.nome) === chave(termo)); if (ex.length) return ex[0];
    const ini = listaAvulsos.filter((g) => norm(g.nome).startsWith(t)); const inc = listaAvulsos.filter((g) => ws.every((w) => norm(g.nome).includes(w)));
    return [...(ini.length ? ini : inc)].sort((p, q) => p.nome.length - q.nome.length)[0] || null; };
  const procurarMulti = (auto) => { const termos = $("#multi").value.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean); if (!termos.length) { $("#multiBox").innerHTML = ""; return auto ? null : toast("Digite os exames separados por vírgula."); }
    const prev = { lab: $("#mLabSel")?.value, tipo: $("#mTipo")?.value, plano: $("#mPlano")?.value };
    const ach = termos.map((t) => ({ t, g: achaGrupo(t) })), ok = ach.filter((a) => a.g).filter((a, i, arr) => arr.findIndex((z) => z.g.id === a.g.id) === i), nao = ach.filter((a) => !a.g);
    if (!ok.length) { $("#multiBox").innerHTML = `<p class="small" style="color:#a11">Não encontrei: ${nao.map((a) => esc(a.t)).join(", ")}. Confira a escrita ou use a busca acima.</p>`; return; }
    const labCont = {}; ok.forEach((a) => a.g.variantes.forEach((v) => { labCont[v.laboratorio] = (labCont[v.laboratorio] || 0) + 1; }));
    const labs = Object.entries(labCont).sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0]));
    const chs = ok.map((a) => chave(a.g.nome)), cobre = (c) => { const comp = (c.composicao || []); return chs.filter((ch, i) => comp.some((n) => chave(n) === ch || norm(n).includes(norm(ok[i].g.nome)))).length; };
    const perfis = cat.filter((c) => !isPrest(c) && c.tipo !== "individual" && (c.composicao || []).length).map((c) => ({ c, n: cobre(c) })).filter((p) => p.n >= (ok.length === 1 ? 1 : 2)).sort((p, q) => q.n - p.n || p.c.composicao.length - q.c.composicao.length).slice(0, 8);
    $("#multiBox").innerHTML = `<div class="card" style="padding:10px;border:2px solid #2f6fd0"><b>Encontrei ${ok.length} exame(s):</b> ${ok.map((a) => `<span class="tag ok">${esc(a.g.nome)}</span>`).join(" ")}
      ${ok.length >= 2 ? `<div class="aviso-info">💡 ${perfis.length ? "Veja abaixo os perfis que cobrem estes exames. Se preferir, eles" : "Nenhum perfil cobre estes exames, mas eles"} podem entrar como <b>um único pedido</b>: o mesmo laboratório e o mesmo pagamento (particular ou plano) para todos. Escolha abaixo e clique em adicionar.</div>` : ""}
      ${nao.length ? `<div class="small" style="color:#a11">Não encontrei: ${nao.map((a) => esc(a.t)).join(", ")}</div>` : ""}
      <div class="duas"><label>Laboratório (vale para todos)<select id="mLabSel">${labs.map(([l, n]) => `<option value="${esc(l)}">${esc(l)} — faz ${n} de ${ok.length}</option>`).join("")}</select></label>
      <label>Este exame é<select id="mTipo"><option>Particular</option><option value="Plano">Plano de saúde</option></select></label></div>
      <label id="mPlanoBox" class="hidden">Qual plano<select id="mPlano">${opts(CONVENIOS, "")}</select></label>
      <div id="mTub" class="small"></div>
      <div class="barra"><button type="button" class="btn primary" id="mOk">Adicionar os ${ok.length} exames como um único pedido</button></div>
      ${perfis.length ? `<h4 style="margin:10px 0 4px">💡 Perfis que cobrem estes exames (toque para usar — o laboratório já vem do perfil)</h4>${perfis.map(({ c, n }) => `<button type="button" class="res-item" data-pf="${esc(c.id)}"><b>${esc(c.nome)}</b> <span class="tag neutro">${esc(c.laboratorio)}</span> <span class="tag ok">cobre ${n} de ${ok.length}</span>${c.valor ? `<span style="float:right">${brl(c.valor)}</span>` : ""}<div class="small"><b>Inclui:</b> ${c.composicao.map(esc).join(" · ")}</div></button>`).join("")}` : ""}</div>`;
    if (prev.lab && [...$("#mLabSel").options].some((o) => o.value === prev.lab)) $("#mLabSel").value = prev.lab;
    if (prev.tipo) $("#mTipo").value = prev.tipo; if (prev.plano) $("#mPlano").value = prev.plano;
    const montaMulti = (lab, pg, quando) => { const outro = [], its = ok.map((a) => { let k = a.g.variantes.find((v) => v.laboratorio === lab); if (!k) { k = a.g.variantes[0]; outro.push(`${a.g.nome} (${k.laboratorio})`); }
      return { realizadoEm: quando, catId: k.catId || k.id, nome: k.nome, grupo: k.grupo, realizadoPor: "", laboratorio: k.laboratorio, pontos: Number(k.pontos || 1), ...pg, valor: k.valor || 0, tubos: k.tubos || null, analitos: k.analitos || 0, prazo: k.prazo || "", composicao: [], coleta: { status: "Aguardando" } }; }); return { its, outro }; };
    const tubMulti = () => { const { its, outro } = montaMulti($("#mLabSel").value, {}, ""), tb = tubosPorLab(its);
      $("#mTub").innerHTML = `<b>🧪 Tubos para este pedido:</b> ${Object.entries(tb.total).filter(([, n]) => n).map(([c, n]) => `<span class="tg"><span class="dot" style="background:${COR_TUBO[c][1]}"></span>${COR_TUBO[c][0].split(" (")[0]}: ${n}</span>`).join(" ") || "—"}${outro.length ? `<br><span class="muted">Neste laboratório não existe: ${outro.map(esc).join("; ")} (vai por outro laboratório).</span>` : ""}`; };
    tubMulti(); $("#mLabSel").onchange = tubMulti;
    $("#mTipo").onchange = () => $("#mPlanoBox").classList.toggle("hidden", $("#mTipo").value !== "Plano"); $("#mPlanoBox").classList.toggle("hidden", $("#mTipo").value !== "Plano");
    $("#multiBox").querySelectorAll("[data-pf]").forEach((b) => (b.onclick = () => { const c = lista.find((z) => z.id === b.dataset.pf); if (c) abrirPend(c); }));
    $("#mOk").onclick = () => { const pl = $("#mTipo").value === "Plano", pg = { pagamento: pl ? "Convênio" : "Particular", convenio: pl ? $("#mPlano").value : "" }, lab = $("#mLabSel").value, quando = $("#dtColeta").value || agoraLocal(); lerItens(); const { its, outro } = montaMulti(lab, pg, quando); itens.push(...its);
      if (pl && LABS_PLANO?.length) itens.forEach((e) => { if (e.pagamento === "Convênio" && !isPrest(e) && !LABS_PLANO.includes(e.laboratorio)) e.laboratorio = LABS_PLANO[0]; });
      $("#multi").value = ""; $("#multiBox").innerHTML = ""; desenhar(); toast(outro.length ? `Incluídos. Neste laboratório não existe: ${outro.join("; ")} — usei outro laboratório, confira na tabela.` : `${ok.length} exames incluídos.`); }; };
  $("#multiBtn").onclick = () => procurarMulti(false);
  let tmMulti; $("#multi").oninput = () => { clearTimeout(tmMulti); tmMulti = setTimeout(() => procurarMulti(true), 450); }; // aparece sozinho enquanto escreve
  desenhar();
}

function modalStatusExame(x) {
  abrirModal(`Status — ${x.paciente}`, `
    <label>Novo status<select name="status">${opts(STATUS_EXAME, x.status)}</select></label>
    <label>Link do resultado / observação<input name="nota"></label>
    <div class="lotes">${(x.historico || []).map((h) => `${new Date(h.em).toLocaleString("pt-BR")} — <b>${esc(h.status)}</b> por ${esc(h.por)}${h.nota ? ": " + esc(h.nota) : ""}`).join("<br>")}</div>`,
  async (f) => { await updateDoc(doc(db, "exames", x.id), { status: f.status, historico: [...(x.historico || []), { status: f.status, nota: f.nota, por: usuario.nome, em: new Date().toISOString() }] }); toast("Status atualizado."); });
}

function imprimirExame(x) {
  abrirModal("Imprimir requisição", `<label>Formato<select name="fmt"><option value="a4">Folha A4</option><option value="80">Bobina 80 mm</option><option value="58">Bobina 58 mm</option></select></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="ass" checked> Incluir assinatura digital do solicitante (se cadastrada)</label>`,
  async (f) => { const profs = await carregarProfissionais(); docImpressao(htmlSolicitacao(x, f.fmt !== "a4", f.ass ? profs.find((p) => p.nome === x.veterinario) : null), f.fmt, "Requisição - " + x.paciente); }, "Imprimir");
}
function htmlSolicitacao(x, bob, prof) {
  const ex = x.exames.map(normEx);
  return `<div class="cab"><b>${esc(CLINICA.nome)}</b>${bob ? "" : `<br><small>${esc(CLINICA.endereco)} · ${esc(CLINICA.telefone)}</small>`}</div>
  <h1>Requisição de exames${x.prioridade === "Urgente" ? " — URGENTE" : ""}</h1>
  <p><b>Paciente:</b> ${esc(x.paciente)} (${esc([x.especie, x.raca, x.sexo, x.idade, x.peso && x.peso + " kg"].filter(Boolean).join(", "))})<br><b>Tutor:</b> ${esc(x.tutor)} ${esc(x.telefone || "")}<br><b>Solicitado em:</b> ${fmtTs(x.criadoEm)}</p>
  <table>${ex.map((e) => { const v = valorLinha(e); return `<tr><td><b>${esc(e.nome)}</b><br><small>${isPrest(e) ? esc(e.realizadoPor || "") : esc(e.laboratorio || "")} · ${esc(origemDe(e, x))}${e.realizadoEm ? " · " + new Date(e.realizadoEm).toLocaleString("pt-BR").slice(0, 17) : ""} · liberação: ${esc(prazoDe(e, isPrest(e)))}</small>${e.pa?.some(Boolean) ? `<br><small>Pressão arterial (mmHg): ${e.pa.filter(Boolean).join(" · ")}</small>` : ""}</td>${v != null ? `<td style="text-align:right;white-space:nowrap">${brl(v)}</td>` : ""}</tr>`; }).join("")}</table>
  ${ex.some((e) => valorLinha(e) != null) ? `<p style="text-align:right"><b>Total particular: ${brl(ex.reduce((s, e) => s + (valorLinha(e) || 0), 0))}</b></p>` : ""}
  ${x.obs ? `<p><b>Obs.:</b> ${esc(x.obs)}</p>` : ""}${assinaturaHtml(prof, x.veterinario, x.crmv)}`;
}
function assinaturaHtml(prof, nome, crmv) {
  return `<div class="ass ${prof?.assinatura ? "" : "sem"}">${prof?.assinatura ? `<img src="${prof.assinatura}">` : ""}<div class="linha">${esc(prof?.nome || nome || "")}<br><small>Médico(a) Veterinário(a)${(prof?.crmv || crmv) ? " · CRMV " + esc(prof?.crmv || crmv) : ""}</small></div></div>`;
}
function docImpressao(corpo, fmt, titulo, extraCss = "") {
  const bob = fmt !== "a4", larg = fmt === "58" ? "54mm" : "74mm";
  const w = window.open("", "_blank");
  w.document.write(`<html><head><title>${esc(titulo)}</title><style>
    @page{size:${bob ? (fmt === "58" ? "58mm" : "80mm") + " auto" : "A4"};margin:${bob ? "2mm" : "15mm"}}
    body{font-family:${bob ? "monospace" : "Arial,sans-serif"};font-size:${bob ? "11px" : "13px"};${bob ? "width:" + larg : "max-width:180mm"};margin:auto;color:#111}
    .cab{text-align:center;border-bottom:2px solid #1565c0;padding-bottom:6px;margin-bottom:8px;font-size:${bob ? "12px" : "16px"}}
    h1{font-size:${bob ? "13px" : "18px"};text-align:center;margin:8px 0;color:#0d3c78}
    table{width:100%;border-collapse:collapse}td{padding:4px;border-bottom:1px dashed #bbb;vertical-align:top}
    .texto{white-space:pre-wrap;line-height:1.5}
    .ass{margin-top:${bob ? "20px" : "50px"};text-align:center}.ass img{max-height:70px;max-width:220px;display:block;margin:0 auto -8px}
    .ass.sem{margin-top:${bob ? "8px" : "22px"}}.linha{border-top:1px solid #000;display:inline-block;padding-top:4px;min-width:${bob ? "90%" : "260px"}}
    ${extraCss}
  </style></head><body>${corpo}<script>window.onload=()=>print()<\/script></body></html>`);
  w.document.close();
}

/* ================= PROFISSIONAIS (com assinatura digital) ================= */
function comprimirImagem(file, max = 1000) {
  return new Promise((res, rej) => { const img = new Image(), r = new FileReader(); r.onload = () => (img.src = r.result); r.onerror = rej; img.onerror = rej;
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.7)); };
    r.readAsDataURL(file); });
}
function comprimirAssinatura(file) {
  return new Promise((res, rej) => { const img = new Image(), r = new FileReader(); r.onload = () => (img.src = r.result); r.onerror = rej;
    img.onload = () => { const k = Math.min(1, 500 / img.width), c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 200 && d.data[i + 1] > 200 && d.data[i + 2] > 200) d.data[i + 3] = 0; // fundo branco -> transparente
      g.putImageData(d, 0, 0); res(c.toDataURL("image/png")); };
    r.readAsDataURL(file); });
}
const meuProfissional = (profs) => profs.find((p) => p.emailUsuario && p.emailUsuario.toLowerCase() === (usuario.email || "").toLowerCase());
async function telaProfissionais(v) {
  const ps = (await getDocs(query(collection(db, "profissionais"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>Profissionais</h2>${isMaster() ? `<button class="btn primary" id="novoP">+ Novo profissional</button>` : ""}</div>
  <p class="muted small">Médicos da casa e volantes que realizam exames e liberam laudos. A assinatura digital entra nos laudos e documentos impressos. Ligue o profissional ao e-mail de login dele para que só ele libere laudos com a própria assinatura.</p>
  <table><thead><tr><th>Assinatura</th><th>Nome</th><th>CRMV</th><th>Especialidade</th><th>Tipo</th><th>Libera laudo</th><th>Login</th><th></th></tr></thead><tbody>
  ${ps.map((p) => `<tr><td>${p.assinatura ? `<img src="${p.assinatura}" style="height:36px">` : `<span class="muted small">—</span>`}</td><td><b>${esc(p.nome)}</b>${p.ativo === false ? ` <span class="tag neutro">Inativo</span>` : ""}</td><td>${esc(p.crmv || "")}</td><td>${esc(p.especialidade || "")}</td>
    <td>${esc(p.tipo || "Da casa")}</td><td>${p.podeLaudar ? `<span class="tag ok">Sim</span>` : "—"}</td><td class="small">${esc(p.emailUsuario || "")}</td>
    <td>${isMaster() ? `<button class="btn small" data-e="${p.id}">Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Nenhum profissional cadastrado.</td></tr>`}</tbody></table>`;
  const modal = (p = {}) => abrirModal(p.id ? "Editar profissional" : "Novo profissional", `
    <label>Nome (como aparece na planilha)<input name="nome" required value="${esc(p.nome)}" placeholder="Ex.: DR RODRIGO"></label>
    <div class="duas"><label>CRMV<input name="crmv" value="${esc(p.crmv)}"></label><label>Especialidade<input name="especialidade" value="${esc(p.especialidade)}"></label></div>
    <div class="duas"><label>Tipo<select name="tipo">${opts(["Da casa", "Volante / prestador"], p.tipo)}</select></label>
    <label>E-mail de login dele (opcional)<input type="email" name="emailUsuario" value="${esc(p.emailUsuario)}"></label></div>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="podeLaudar" ${p.podeLaudar ? "checked" : ""}> Pode liberar laudos</label>
    <label>Assinatura (foto da assinatura em papel branco; o fundo fica transparente)<input type="file" name="ass" accept="image/*"></label>
    ${p.assinatura ? `<img src="${p.assinatura}" style="height:50px">` : ""}
    <label>Situação<select name="ativo"><option value="1">Ativo</option><option value="0" ${p.ativo === false ? "selected" : ""}>Inativo</option></select></label>`,
    async (f, form) => { const d = { nome: f.nome.trim(), crmv: f.crmv, especialidade: f.especialidade, tipo: f.tipo, emailUsuario: f.emailUsuario.trim(), podeLaudar: !!f.podeLaudar, ativo: f.ativo === "1" };
      if (form.ass.files[0]) d.assinatura = await comprimirAssinatura(form.ass.files[0]);
      p.id ? await updateDoc(doc(db, "profissionais", p.id), d) : await addDoc(collection(db, "profissionais"), d); toast("Profissional salvo."); });
  $("#novoP") && ($("#novoP").onclick = () => modal());
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modal(ps.find((p) => p.id === b.dataset.e))));
}

/* ================= PLANILHAS DE EXAMES (laboratoriais e prestadores) ================= */
let planMes = hoje().slice(0, 7), planMesAte = "", planF = { lab: "", med: "", origem: "", busca: "", serv: "" };
const dataDe = (e) => (e.realizadoEm || "").slice(0, 10), horaDe = (e) => (e.realizadoEm || "").slice(11, 16);
async function linhasDoMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  const ini = Timestamp.fromDate(new Date(y, m - 2, 20)), fim = Timestamp.fromDate(new Date(y, m, 10)); // folga p/ datas de realização
  const docs = (await getDocs(query(collection(db, "exames"), where("criadoEm", ">=", ini), where("criadoEm", "<", fim)))).docs.map((d) => ({ id: d.id, ...d.data() }));
  return docs.flatMap((x) => x.exames.map(normEx).map((e, k) => ({ x, e, k })))
    .filter(({ x, e }) => (e.realizadoEm ? e.realizadoEm.slice(0, 7) : x.criadoEm?.toDate?.().toISOString().slice(0, 7)) === mes)
    .sort((a, b) => (a.e.realizadoEm || "").localeCompare(b.e.realizadoEm || ""));
}
async function salvarCampo(id, k, campo, valor) {
  await runTransaction(db, async (t) => {
    const ref = doc(db, "exames", id); const d = (await t.get(ref)).data();
    if (["paciente", "tutor"].includes(campo)) return t.update(ref, { [campo]: valor });
    const ex = d.exames.map(normEx); ex[k] = { ...ex[k], [campo]: valor };
    if (campo === "laboratorio" && ex[k].coleta === undefined) ex[k].coleta = { status: "Aguardando" };
    t.update(ref, { exames: ex });
  });
}

async function telaPlanilha(v, modo = "lab") {
  const lab = modo === "lab";
  const meses = []; { let [yy, mm] = planMes.split("-").map(Number); const [y2, m2] = (planMesAte && planMesAte >= planMes ? planMesAte : planMes).split("-").map(Number); while ((yy < y2 || (yy === y2 && mm <= m2)) && meses.length < 12) { meses.push(`${yy}-${String(mm).padStart(2, "0")}`); if (++mm > 12) { mm = 1; yy++; } } }
  const [linhasMeses, profs, cat] = await Promise.all([Promise.all(meses.map(linhasDoMes)), carregarProfissionais(), carregarCatalogo()]), linhasTodas = linhasMeses.flat();
  const todas = linhasTodas.filter(({ e }) => (lab ? !isPrest(e) : isPrest(e)));
  const [y, m] = planMes.split("-").map(Number);
  const nomeMes = meses.length > 1 ? `${meses[0].split("-").reverse().join("/")} a ${meses[meses.length - 1].split("-").reverse().join("/")}` : new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }).toUpperCase();
  const dl = (id, arr) => `<datalist id="${id}">${[...new Set(arr)].map((o) => `<option value="${esc(o)}">`).join("")}</datalist>`;
  v.innerHTML = `
  <div class="planilha-titulo">${lab ? "CONTROLE DE EXAMES LABORATORIAIS" : "CONTROLE DE PAGAMENTO DE MED VOLANTE (US, RX, ECO, CONSULTA ESPECIALISTA EXTERNO)"}<div>${nomeMes}</div></div>
  <div class="barra no-print">
    <label style="flex-direction:row;gap:4px;margin:0;align-items:center">De <input type="month" id="pMes" value="${planMes}"></label><label style="flex-direction:row;gap:4px;margin:0;align-items:center">até <input type="month" id="pMesAte" value="${planMesAte}" title="deixe vazio para ver só um mês"></label>
    <input id="pB" placeholder="Buscar pet, responsável, exame…" value="${esc(planF.busca)}">
    ${lab ? `<select id="pLab"><option value="">Todos os laboratórios</option>${opts(LABORATORIOS, planF.lab)}</select>` : `<select id="pMed"><option value="">Todos os médicos</option>${opts(profs.map((p) => p.nome), planF.med)}</select><select id="pServ"><option value="">Todos os serviços</option>${opts([...new Set(todas.map(({ e }) => e.nome))].sort(), planF.serv)}</select><button class="btn" id="pFech">🧾 Fechamento por médico</button>`}
    <select id="pOri"><option value="">Todas as origens</option>${opts(ORIGENS, planF.origem)}</select>
    <button class="btn" id="pCsv">Exportar Excel</button><button class="btn" onclick="print()">Imprimir</button>
    <button class="btn primary" id="pNova">+ Nova linha</button></div>
  ${dl("dlEx", cat.filter((c) => (lab ? !isPrest(c) : isPrest(c))).map((c) => c.nome))}${dl("dlOri", ORIGENS)}${dl("dlMed", profs.map((p) => p.nome))}
  <div class="grid" id="pKpi"></div>
  <div class="tabela-wrap"><table class="planilha"><thead><tr>
    <th>DATA</th><th>HORA</th>${lab ? "<th>LAB. ENVIADO</th><th>EXAME</th>" : "<th>MÉDICO VETERINÁRIO</th><th>SERVIÇO REALIZADO</th>"}<th>NOME DO PET</th><th>RESPONSÁVEL</th><th>ORIGEM</th>
    ${lab ? "<th>COLETA</th><th>LAUDO</th><th>PAGO?</th><th>VALOR (R$)</th>" : "<th>DATA PAGTO VOLANTE</th><th>LAUDO LIBERADO?</th><th>REPASSE (R$)</th>"}
    <th>LINK DO COMPROVANTE</th><th>OBS</th><th class="no-print"></th></tr></thead><tbody id="pTb"></tbody></table></div>`;
  const sel = (f, val, lista, cls = "") => `<select data-f="${f}" class="${cls}">${["", ...lista].map((o) => `<option ${o === (val || "") ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  const inp = (f, val, extra = "") => `<input data-f="${f}" value="${esc(val ?? "")}" ${extra}>`;
  let vis = [];
  const desenhar = () => {
    const b = planF.busca.toLowerCase();
    vis = todas.filter(({ x, e }) => (!planF.lab || e.laboratorio === planF.lab) && (!planF.med || e.realizadoPor === planF.med) && (!planF.serv || e.nome === planF.serv) && (!planF.origem || origemDe(e, x) === planF.origem) &&
      (!b || `${x.paciente} ${x.tutor} ${e.nome} ${e.obs || ""}`.toLowerCase().includes(b)));
    const soma = (f) => vis.reduce((s, r) => s + (Number(String(r.e[f] || "").replace(",", ".")) || 0), 0);
    const cont = (fn) => { const o = {}; vis.forEach((r) => { const k = fn(r) || "—"; o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)}: <b>${n}</b>`).join(" · "); };
    $("#pKpi").innerHTML = lab
      ? `<div class="card kpi"><span class="muted">Exames</span><b>${vis.length}</b><span class="small">${cont((r) => r.e.laboratorio)}</span></div>
         <div class="card kpi"><span class="muted">Laudo pendente</span><b style="color:var(--vermelho)">${vis.filter((r) => r.e.laudo !== "SIM").length}</b></div>
         <div class="card kpi"><span class="muted">Coletas aguardando</span><b style="color:var(--amarelo)">${vis.filter((r) => r.e.coleta?.status === "Aguardando").length}</b></div>
         <div class="card kpi"><span class="muted">Por origem</span><span class="small">${cont((r) => origemDe(r.e, r.x))}</span></div>`
      : `<div class="card kpi"><span class="muted">Atendimentos</span><b>${vis.length}</b><span class="small">${cont((r) => r.e.realizadoPor)}</span></div>
         <div class="card kpi"><span class="muted">Total de repasses</span><b>${brl(soma("repasse"))}</b></div>
         <div class="card kpi"><span class="muted">Repasse sem pagamento</span><b style="color:var(--vermelho)">${vis.filter((r) => Number(r.e.repasse) > 0 && !r.e.dataPagamento).length}</b></div>
         <div class="card kpi"><span class="muted">Laudo não liberado</span><b style="color:var(--amarelo)">${vis.filter((r) => r.e.laudo === "NÃO").length}</b></div>`;
    $("#pTb").innerHTML = vis.map(({ x, e, k }) => { const c = e.coleta; return `<tr data-id="${x.id}" data-k="${k}" class="${e.laudo === "NÃO" ? "linha-alerta" : ""}">
      <td>${inp("data", dataDe(e), 'type="date"')}</td><td>${inp("hora", horaDe(e), 'type="time" style="width:80px"')}</td>
      ${lab ? `<td>${sel("laboratorio", e.laboratorio, LABORATORIOS)}</td><td>${inp("nome", e.nome, 'list="dlEx"')}</td>`
            : `<td>${inp("realizadoPor", e.realizadoPor, 'list="dlMed"')}</td><td>${inp("nome", e.nome, 'list="dlEx"')}</td>`}
      <td>${inp("paciente", x.paciente)}</td><td>${inp("tutor", x.tutor)}</td><td>${inp("origem", origemDe(e, x), 'list="dlOri"')}</td>
      ${lab ? `<td class="small">${!c ? "—" : c.status === "Aguardando" ? `<button class="btn small" data-ac="aceitar">Aceitar</button>` : c.status === "Aceita" ? `${esc(c.por)} <button class="btn small primary" data-ac="coletar">✔</button>` : `<span class="tag ok">${esc(c.por)}</span>`}</td>
              <td>${sel("laudo", e.laudo, ["SIM", "NÃO"])}${e.laudoId ? ` <a href="#" data-laudo="${e.laudoId}" title="Ver laudo">📄</a>` : ""}</td><td>${sel("pago", e.pago, ["SIM", "NÃO"])}</td><td>${inp("valor", e.valor, 'style="width:80px"')}</td>`
            : `<td>${inp("dataPagamento", e.dataPagamento, 'type="date"')}</td><td>${sel("laudo", e.laudo, ["SIM", "NÃO"])}${e.laudoId ? ` <a href="#" data-laudo="${e.laudoId}">📄</a>` : ""}</td><td>${inp("repasse", e.repasse, 'style="width:80px"')}</td>`}
      <td>${inp("comprovante", e.comprovante, 'placeholder="cole o link do Drive"')}${e.comprovante ? ` <a href="${esc(e.comprovante)}" target="_blank" title="Abrir comprovante">🔗</a>` : ""}${lab ? "" : ` <button class="btn small" data-ac="nomecomp" title="Copiar o nome padrão para colocar no comprovante de pagamento">📋 nome</button>`}</td>
      <td>${inp("obs", e.obs, 'placeholder="ex.: desconto R$5"')}</td>
      <td class="acoes-linha no-print"><button class="btn small" data-ac="laudo" title="Emitir laudo">📝 Laudo</button>${isMaster() ? `<button class="btn small danger" data-ac="rm" title="Remover linha">✕</button>` : ""}</td></tr>`; }).join("")
      || `<tr><td colspan="15" class="muted">Nenhum registro em ${nomeMes}. Clique em "+ Nova linha".</td></tr>`;
  };
  desenhar();
  $("#pMes").onchange = (e) => { planMes = e.target.value; render(); };
  $("#pMesAte").onchange = (e) => { planMesAte = e.target.value; render(); };
  $("#pServ") && ($("#pServ").onchange = (e) => { planF.serv = e.target.value; desenhar(); });
  $("#pB").oninput = (e) => { planF.busca = e.target.value; desenhar(); };
  $("#pLab") && ($("#pLab").onchange = (e) => { planF.lab = e.target.value; desenhar(); });
  $("#pMed") && ($("#pMed").onchange = (e) => { planF.med = e.target.value; desenhar(); });
  $("#pOri").onchange = (e) => { planF.origem = e.target.value; desenhar(); };
  // edição célula a célula (salva sozinho)
  $("#pTb").onchange = async (ev) => {
    const el = ev.target.closest("[data-f]"); if (!el) return; const tr = el.closest("tr"); const r = vis.find((v) => v.x.id === tr.dataset.id && v.k == tr.dataset.k);
    let campo = el.dataset.f, val = el.value;
    if (campo === "data" || campo === "hora") { campo = "realizadoEm"; val = `${tr.querySelector('[data-f="data"]').value}T${tr.querySelector('[data-f="hora"]').value || "00:00"}`; }
    if (campo === "nome" && lab) { const c = cat.find((c) => c.nome === val); if (c && c.laboratorio) { tr.querySelector('[data-f="laboratorio"]').value = c.laboratorio; await salvarCampo(r.x.id, r.k, "laboratorio", c.laboratorio); r.e.laboratorio = c.laboratorio; } }
    el.classList.add("salvando");
    try { await salvarCampo(r.x.id, r.k, campo, val); if (["paciente", "tutor"].includes(campo)) r.x[campo] = val; else r.e[campo] = val; el.classList.replace("salvando", "salvo"); setTimeout(() => el.classList.remove("salvo"), 1200); }
    catch (e) { el.classList.remove("salvando"); toast("Erro ao salvar: " + e.message); }
  };
  $("#pTb").onclick = async (ev) => {
    const a = ev.target.closest("[data-laudo]"); if (a) { ev.preventDefault(); return verLaudo(a.dataset.laudo); }
    const b = ev.target.closest("button[data-ac]"); if (!b) return; const tr = b.closest("tr"); const r = vis.find((v) => v.x.id === tr.dataset.id && v.k == tr.dataset.k);
    if (b.dataset.ac === "nomecomp") { const txt = `${r.x.paciente} - ${r.x.tutor} - ${r.e.nome}`; try { await navigator.clipboard.writeText(txt); toast("Copiado: " + txt); } catch { prompt("Copie o nome do comprovante:", txt); } return; }
    if (b.dataset.ac === "laudo") return emitirLaudo(r.x, r.e, r.k, profs);
    if (b.dataset.ac === "rm") {
      if (!confirm("Remover esta linha (exame)?")) return;
      await runTransaction(db, async (t) => { const ref = doc(db, "exames", r.x.id); const d = (await t.get(ref)).data(); const ex = d.exames.map(normEx); ex.splice(r.k, 1);
        ex.length ? t.update(ref, { exames: ex }) : t.delete(ref); });
      return render();
    }
    await runTransaction(db, async (t) => {
      const ref = doc(db, "exames", r.x.id); const d = (await t.get(ref)).data(); const ex = d.exames.map(normEx); const e = ex[r.k];
      if (b.dataset.ac === "aceitar") { if (e.coleta?.status !== "Aguardando") throw new Error("Já aceita."); e.coleta = { status: "Aceita", por: usuario.nome, uid: usuario.uid, aceitoEm: new Date().toISOString() }; }
      if (b.dataset.ac === "coletar") e.coleta = { ...e.coleta, status: "Coletado", coletadoEm: new Date().toISOString() };
      t.update(ref, { exames: ex });
    }).then(() => { toast(b.dataset.ac === "coletar" ? "Coletado! Pontos somados." : "Coleta aceita."); render(); }).catch((e) => toast(e.message));
  };
  // fechamento por médico/prestador: serviços lançados + cruzamento com os orçamentos do período
  $("#pFech") && ($("#pFech").onclick = async () => {
    const porMed = {}; vis.forEach(({ x, e }) => { const k = e.realizadoPor || "(sem médico)"; (porMed[k] ||= []).push({ x, e }); });
    const orcs = (await getDocs(query(collection(db, "orcamentos"), orderBy("criadoEm", "desc"), limit(500)))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((o) => meses.includes(String(o.emitidoEm || "").slice(0, 7)));
    const prev = {}; orcs.forEach((o) => (o.linhas || []).filter((l) => l.profissional).forEach((l) => { const lan = vis.some(({ x, e }) => norm(x.paciente) === norm(o.pet) && e.realizadoPor === l.profissional && (norm(e.nome).includes(norm(l.nome)) || norm(l.nome).includes(norm(e.nome)))); (prev[l.profissional] ||= []).push({ o, l, lan }); }));
    const medicos = [...new Set([...Object.keys(porMed), ...Object.keys(prev)])].filter((n) => !planF.med || n === planF.med).sort();
    const html = medicos.map((n) => { const L = porMed[n] || [], tot = L.reduce((s, { e }) => s + (Number(String(e.repasse || "").replace(",", ".")) || 0), 0), pagos = L.filter(({ e }) => e.dataPagamento).length;
      return `<h3>${esc(n)}</h3><p class="small">${L.length} serviço(s) lançado(s) · repasse total ${brl(tot)} · ${pagos} com pagamento registrado · ${L.filter(({ e }) => !e.comprovante).length} sem link de comprovante</p>
      <table border="1" cellspacing="0" cellpadding="4" style="width:100%;border-collapse:collapse;font-size:12px"><tr><th>Data</th><th>Nome padrão do comprovante</th><th>Repasse</th><th>Pago em</th><th>Comprovante</th></tr>
      ${L.map(({ x, e }) => `<tr><td>${fmtData(dataDe(e))}</td><td>${esc(x.paciente)} - ${esc(x.tutor)} - ${esc(e.nome)}</td><td>${e.repasse ? brl(Number(String(e.repasse).replace(",", "."))) : "—"}</td><td>${e.dataPagamento ? fmtData(e.dataPagamento) : "—"}</td><td>${e.comprovante ? `<a href="${esc(e.comprovante)}">link</a>` : "—"}</td></tr>`).join("") || `<tr><td colspan="5">nenhum lançado</td></tr>`}</table>
      ${(prev[n] || []).length ? `<p class="small"><b>Conferência com os orçamentos:</b></p><table border="1" cellspacing="0" cellpadding="4" style="width:100%;border-collapse:collapse;font-size:12px"><tr><th>Orçamento</th><th>Pet</th><th>Serviço</th><th>Situação</th></tr>${prev[n].map(({ o, l, lan }) => `<tr><td>${esc(o.numero)}</td><td>${esc(o.pet)}</td><td>${esc(l.nome)}</td><td>${lan ? "lançado" : "<b>ainda não lançado</b>"}</td></tr>`).join("")}</table>` : ""}`; }).join("") || "<p>Nada no período.</p>";
    docImpressao(`<div class="cab"><b>${esc(CLINICA.nome || "Clínica")}</b><br>Fechamento de médicos / prestadores — ${esc(nomeMes)}</div>${html}`, "a4", "Fechamento de prestadores");
  });
  // nova linha = cria uma solicitação de exame
  $("#pNova").onclick = () => abrirModal(lab ? "Nova linha — exame laboratorial" : "Nova linha — imagem / prestador", `
    <div class="duas"><label>Data<input type="date" name="data" required value="${hoje()}"></label><label>Hora<input type="time" name="hora" required value="${new Date().toTimeString().slice(0, 5)}"></label></div>
    ${lab ? `<div class="duas"><label>Exame<input name="nome" list="dlEx" required id="nlEx"></label><label>Laboratório<select name="laboratorio" id="nlLab">${opts(LABORATORIOS)}</select></label></div>`
          : `<div class="duas"><label>Médico veterinário<input name="realizadoPor" list="dlMed" required></label><label>Serviço realizado<input name="nome" list="dlEx" required></label></div>`}
    <div class="duas"><label>Nome do pet<input name="paciente" required></label><label>Responsável<input name="tutor" required></label></div>
    <div class="duas"><label>Origem<input name="origem" list="dlOri" value="PARTICULAR" required></label>${lab ? `<label>Valor (R$)<input name="valor"></label>` : `<label>Repasse (R$)<input name="repasse"></label>`}</div>
    <label>Obs.<input name="obs"></label>`,
  async (f) => {
    const e = { nome: f.nome.trim(), grupo: lab ? "Laboratorial" : (cat.find((c) => c.nome === f.nome)?.grupo || "Prestador"), realizadoEm: `${f.data}T${f.hora}`, origem: f.origem.trim().toUpperCase(), obs: f.obs,
      ...(lab ? { laboratorio: f.laboratorio, valor: f.valor, pontos: cat.find((c) => c.nome === f.nome)?.pontos || 1, coleta: { status: "Aguardando" } } : { realizadoPor: f.realizadoPor, repasse: f.repasse }) };
    await addDoc(collection(db, "exames"), { paciente: f.paciente.trim(), tutor: f.tutor.trim(), veterinario: usuario.nome, prioridade: "Rotina", exames: [e], obs: "", status: "Solicitado",
      historico: [{ status: "Solicitado", por: usuario.nome, em: new Date().toISOString(), nota: "Criado pela planilha" }], criadoPor: usuario.nome, criadoUid: usuario.uid, criadoEm: serverTimestamp() });
    toast("Linha adicionada (solicitação criada).");
  }, "Adicionar");
  $("#nlEx") && ($("#nlEx").onchange = (e) => { const c = cat.find((c) => c.nome === e.target.value); if (c?.laboratorio) $("#nlLab").value = c.laboratorio; });
  $("#pCsv").onclick = () => {
    const cab = lab ? ["DATA", "HORA", "LAB. ENVIADO", "EXAME", "NOME DO PET", "RESPONSÁVEL", "ORIGEM", "COLETA", "LAUDO", "PAGO", "VALOR", "COMPROVANTE", "OBS"]
                    : ["DATA", "HORA", "MÉDICO VETERINÁRIO", "SERVIÇO", "NOME DO PET", "RESPONSÁVEL", "ORIGEM", "DATA PAGTO VOLANTE", "LAUDO LIBERADO", "REPASSE", "COMPROVANTE", "OBS"];
    const rows = vis.map(({ x, e }) => lab ? [fmtData(dataDe(e)), horaDe(e), e.laboratorio, e.nome, x.paciente, x.tutor, origemDe(e, x), e.coleta?.status === "Coletado" ? e.coleta.por : e.coleta?.status || "", e.laudo || "", e.pago || "", e.valor || "", e.comprovante || "", e.obs || ""]
      : [fmtData(dataDe(e)), horaDe(e), e.realizadoPor, e.nome, x.paciente, x.tutor, origemDe(e, x), fmtData(e.dataPagamento), e.laudo || "", e.repasse || "", e.comprovante || "", e.obs || ""]);
    const csv = [cab, ...rows].map((r) => r.map((c) => String(c ?? "").replace(/;/g, ",")).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" })); a.download = `${lab ? "exames_laboratoriais" : "med_volante"}_${planMes}.csv`; a.click();
  };
}

/* ================= COMPARATIVO COM A PLANILHA DO LABORATÓRIO ================= */
const norm = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const PARADAS = new Set(["E", "DE", "DA", "DO", "COM", "PERFIL", "EXAME", "C"]);
const tokens = (t) => norm(t).split(" ").filter((w) => w.length > 1 && !PARADAS.has(w));
const parecido = (a, b) => { const A = tokens(a), B = tokens(b); if (!A.length || !B.length) return false;
  const nA = A.filter((w) => /\d/.test(w)), nB = B.filter((w) => /\d/.test(w)); if (nA.length && nB.length && !nA.some((w) => nB.includes(w))) return false; const comum = A.filter((w) => B.some((z) => z.startsWith(w) || w.startsWith(z))).length; return comum / Math.min(A.length, B.length) >= 0.5; };
function lerDataPlan(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const m = String(v || "").match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return String(v || "").slice(0, 10);
}
async function carregarXLSX() { if (window.XLSX) return; await new Promise((ok, err) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = ok; s.onerror = err; document.head.appendChild(s); }); }

let compLab = LABORATORIOS[0];
async function telaComparativo(v) {
  v.innerHTML = `<div class="barra"><h2>Comparativo com a planilha do laboratório</h2></div>
  <div class="card" style="margin-bottom:14px">
    <p class="small">1) Escolha o laboratório e o mês · 2) envie a planilha que o laboratório mandou (.xlsx, .xls ou .csv) · 3) indique quais colunas são o pet, o exame, a data e o valor · 4) compare.</p>
    <div class="barra"><select id="cLab">${opts(LABORATORIOS, compLab)}</select><input type="month" id="cMes" value="${planMes}"><input type="file" id="cArq" accept=".xlsx,.xls,.csv"></div>
    <div id="cMap"></div></div><div id="cRes"></div>`;
  $("#cLab").onchange = (e) => (compLab = e.target.value);
  $("#cMes").onchange = (e) => (planMes = e.target.value);
  $("#cArq").onchange = async (ev) => {
    const arq = ev.target.files[0]; if (!arq) return;
    try { await carregarXLSX(); } catch { return toast("Não consegui carregar o leitor de planilhas. Verifique a internet."); }
    const wb = XLSX.read(await arq.arrayBuffer(), { type: "array", cellDates: true });
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" });
    const hIdx = linhas.findIndex((l) => l.filter((c) => String(c).trim()).length >= 3);
    const cab = linhas[hIdx].map((c, i) => String(c).trim() || `Coluna ${i + 1}`), dados = linhas.slice(hIdx + 1).filter((l) => l.some((c) => String(c).trim()));
    const chute = (re) => cab.findIndex((c) => re.test(norm(c)));
    const colSel = (id, label, idx, opc) => `<label>${label}<select id="${id}">${opc ? `<option value="-1">— não tem —</option>` : ""}${cab.map((c, i) => `<option value="${i}" ${i === idx ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>`;
    $("#cMap").innerHTML = `<p class="small"><b>${dados.length}</b> linhas lidas de "${esc(arq.name)}". Confira as colunas:</p>
      <div class="grid">${colSel("mPet", "Nome do pet / paciente", chute(/PET|PACIENTE|ANIMAL|NOME/))}${colSel("mEx", "Exame / perfil", chute(/EXAME|PERFIL|PROCED|SERVICO|DESCRI/))}
      ${colSel("mData", "Data", chute(/DATA|DT/), true)}${colSel("mVal", "Valor cobrado", chute(/VALOR|PRECO|COBRAD|TOTAL/), true)}</div>
      <button class="btn primary" id="cGo">Comparar</button>`;
    $("#cGo").onclick = async () => {
      const ci = (id) => Number($(id).value);
      const labRows = dados.map((l, i) => ({ i, pet: l[ci("#mPet")], exame: l[ci("#mEx")], data: ci("#mData") >= 0 ? lerDataPlan(l[ci("#mData")]) : "", valor: ci("#mVal") >= 0 ? l[ci("#mVal")] : "" })).filter((r) => String(r.pet).trim() || String(r.exame).trim());
      const sis = (await linhasDoMes(planMes)).filter((r) => !isPrest(r.e) && norm(r.e.laboratorio) === norm(compLab));
      const usados = new Set(), ok = [], soLab = [];
      for (const L of labRows) {
        const cand = sis.find((S, j) => { const pp = norm(S.x.paciente), lp = norm(L.pet); const mesmoPet = pp && lp && (pp === lp || pp.includes(lp) || lp.includes(pp));
          const dataOk = !L.data || !dataDe(S.e) || Math.abs(new Date(L.data) - new Date(dataDe(S.e))) <= 4 * 864e5; return mesmoPet && dataOk && parecido(S.e.nome, L.exame); });
        if (cand) { usados.add(cand); ok.push({ L, S: cand }); } else soLab.push(L);
      }
      const soSis = sis.filter((S) => !usados.has(S));
      const t = (titulo, cor, cab2, rows) => `<div class="card" style="margin-bottom:14px;border-left:5px solid var(--${cor})"><h3>${titulo} (${rows.length})</h3><div class="tabela-wrap"><table><thead><tr>${cab2.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${cab2.length}" class="muted">Nenhum.</td></tr>`}</tbody></table></div></div>`;
      $("#cRes").innerHTML = `<div class="grid"><div class="card kpi"><span class="muted">Conferem</span><b style="color:var(--verde)">${ok.length}</b></div>
        <div class="card kpi"><span class="muted">Cobrados pelo lab, sem registro aqui</span><b style="color:var(--vermelho)">${soLab.length}</b></div>
        <div class="card kpi"><span class="muted">Registrados aqui, fora da planilha do lab</span><b style="color:var(--amarelo)">${soSis.length}</b></div></div>
      ${t("⚠️ Estão na planilha do laboratório mas NÃO no sistema", "vermelho", ["Data", "Pet", "Exame (lab)", "Valor cobrado"], soLab.map((L) => `<tr><td>${fmtData(L.data)}</td><td>${esc(L.pet)}</td><td>${esc(L.exame)}</td><td>${esc(L.valor)}</td></tr>`))}
      ${t("⚠️ Estão no sistema mas NÃO vieram na planilha do laboratório", "amarelo", ["Data", "Pet", "Exame", "Origem", "Obs"], soSis.map((S) => `<tr><td>${fmtData(dataDe(S.e))}</td><td>${esc(S.x.paciente)}</td><td>${esc(S.e.nome)}</td><td>${esc(origemDe(S.e, S.x))}</td><td>${esc(S.e.obs || "")}</td></tr>`))}
      ${t("✅ Conferem", "verde", ["Data", "Pet", "Exame (sistema)", "Exame (lab)", "Origem", "Valor cobrado", "Obs"], ok.map(({ L, S }) => `<tr><td>${fmtData(dataDe(S.e))}</td><td>${esc(S.x.paciente)}</td><td>${esc(S.e.nome)}</td><td>${esc(L.exame)}</td><td>${esc(origemDe(S.e, S.x))}</td><td>${esc(L.valor)}</td><td>${esc(S.e.obs || "")}</td></tr>`))}
      <button class="btn" id="cCsv">Exportar comparativo (Excel)</button>`;
      $("#cCsv").onclick = () => {
        const r = [["SITUACAO", "DATA", "PET", "EXAME SISTEMA", "EXAME LAB", "ORIGEM", "VALOR LAB", "OBS"],
          ...ok.map(({ L, S }) => ["CONFERE", fmtData(dataDe(S.e)), S.x.paciente, S.e.nome, L.exame, origemDe(S.e, S.x), L.valor, S.e.obs || ""]),
          ...soLab.map((L) => ["SO NO LABORATORIO", fmtData(L.data), L.pet, "", L.exame, "", L.valor, ""]),
          ...soSis.map((S) => ["SO NO SISTEMA", fmtData(dataDe(S.e)), S.x.paciente, S.e.nome, "", origemDe(S.e, S.x), "", S.e.obs || ""])];
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + r.map((l) => l.map((c) => String(c ?? "").replace(/;/g, ",")).join(";")).join("\n")], { type: "text/csv" }));
        a.download = `comparativo_${compLab}_${planMes}.csv`; a.click(); };
    };
  };
}

/* ================= MODELOS DE LAUDO + EMISSÃO ================= */
const CAMPOS_LAUDO = ["hora", "paciente", "especie", "raca", "sexo", "idade", "peso", "tutor", "exame", "data", "solicitante", "profissional", "crmv"];
async function telaModelos(v) {
  const ms = (await getDocs(query(collection(db, "modelosLaudo"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>Modelos de laudo</h2>${isMaster() ? `<button class="btn" id="seedM">Carregar modelos básicos (cães e gatos)</button><button class="btn primary" id="novoM">+ Novo modelo</button>` : ""}</div>
  <p class="muted small">Crie um modelo para cada exame. Use os campos automáticos entre chaves, que são preenchidos sozinhos: ${CAMPOS_LAUDO.map((c) => `<code>{{${c}}}</code>`).join(" ")}</p>
  <table><thead><tr><th>Modelo</th><th>Usado para os exames</th><th></th></tr></thead><tbody>
  ${[...new Set([...CATEGORIAS_LAUDO, ...ms.map((m) => m.categoria || "Sem categoria")])].map((cat) => { const lst = ms.filter((m) => (m.categoria || "Sem categoria") === cat); return lst.length ? `<tr class="cat-linha"><td colspan="3"><b>${esc(cat)}</b> <span class="muted small">(${lst.length})</span></td></tr>` + lst.map((m) => `<tr><td><b>${esc(m.nome)}</b></td><td class="small">${esc((m.exames || []).join(", "))}</td><td>${isMaster() ? `<button class="btn small" data-e="${m.id}">Editar</button><button class="btn small danger" data-x="${m.id}">Excluir</button>` : ""}</td></tr>`).join("") : ""; }).join("") || `<tr><td colspan="3" class="muted">Nenhum modelo. Use "Carregar modelos básicos".</td></tr>`}</tbody></table>`;
  const modal = (m = {}) => abrirModal(m.id ? "Editar modelo" : "Novo modelo de laudo", `
    <label>Nome do modelo<input name="nome" required value="${esc(m.nome)}" placeholder="Ex.: Ultrassonografia abdominal"></label>
    <label>Categoria<select name="categoria">${opts(CATEGORIAS_LAUDO.concat(m.categoria && !CATEGORIAS_LAUDO.includes(m.categoria) ? [m.categoria] : []), m.categoria || CATEGORIAS_LAUDO[0])}</select></label>
    <label>Exames que usam este modelo (separe por vírgula)<input name="exames" value="${esc((m.exames || []).join(", "))}" placeholder="ULTRASSOM ABDOMINAL, Ultrassonografia abdominal"></label>
    <label>Texto do laudo<textarea name="conteudo" rows="16" style="font-family:monospace">${esc(m.conteudo || "LAUDO DE {{exame}}\n\nPaciente: {{paciente}} · Espécie: {{especie}} · Raça: {{raca}} · Idade: {{idade}}\nTutor: {{tutor}} · Data: {{data}} · Solicitante: {{solicitante}}\n\nACHADOS:\n\n\nCONCLUSÃO:\n")}</textarea></label>`,
    async (f) => { const d = { nome: f.nome.trim(), categoria: f.categoria, exames: f.exames.split(",").map((t) => t.trim()).filter(Boolean), conteudo: f.conteudo };
      m.id ? await updateDoc(doc(db, "modelosLaudo", m.id), d) : await addDoc(collection(db, "modelosLaudo"), d); toast("Modelo salvo."); });
  $("#novoM") && ($("#novoM").onclick = () => modal());
  $("#seedM") && ($("#seedM").onclick = async () => { let n = 0; $("#seedM").disabled = true;
    for (const m of MODELOS_LAUDO) { if (ms.some((x) => norm(x.nome) === norm(m.nome))) continue; await addDoc(collection(db, "modelosLaudo"), { nome: m.nome, categoria: m.categoria, exames: [m.nome], conteudo: m.conteudo }); n++; }
    toast(n ? `${n} modelos carregados.` : "Os modelos básicos já estavam carregados."); render(); });
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modal(ms.find((m) => m.id === b.dataset.e))));
  v.querySelectorAll("[data-x]").forEach((b) => (b.onclick = async () => { if (confirm("Excluir modelo?")) { await deleteDoc(doc(db, "modelosLaudo", b.dataset.x)); render(); } }));
}

const paTexto = (e) => { const v = (e.pa || []).map(Number).filter(Boolean), mb = e.membro ? `Membro aferido: ${e.membro}\n` : "Membro aferido: ______________\n"; if (!v.length) return mb + "Aferições (mmHg): ___ ___ ___ ___ ___ ___"; return mb + v.map((n, i) => `${i + 1}ª aferição: ${n} mmHg`).join("\n") + `\nMédia: ${Math.round(v.reduce((s, n) => s + n, 0) / v.length)} mmHg`; };
async function emitirLaudo(x, e, k, profs) {
  const ms = (await getDocs(collection(db, "modelosLaudo"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const laudistas = profs.filter((p) => p.podeLaudar);
  const meu = meuProfissional(profs);
  const permitidos = isMaster() ? laudistas : laudistas.filter((p) => p.id === meu?.id);
  if (!permitidos.length) return toast(isMaster() ? "Cadastre um profissional com 'Pode liberar laudos' marcado." : "Seu login não está ligado a um profissional que libera laudos.");
  const sugerido = ms.find((m) => m.id === e.modeloId) || ms.find((m) => (m.exames || []).some((n) => norm(n) === norm(e.nome))) || ms.find((m) => parecido(m.nome, e.nome));
  const preencher = (txt, p) => txt.replace(/\{\{(\w+)\}\}/g, (_, c) => ({ paciente: x.paciente, especie: x.especie, raca: x.raca, sexo: x.sexo, idade: x.idade, peso: x.peso, tutor: x.tutor, exame: e.nome,
    pa: paTexto(e), data: fmtData($("#lAbre")?.value || dataDe(e) || hoje()), hora: horaDe(e) || "___:___", solicitante: x.veterinario, profissional: p?.nome, crmv: p?.crmv }[c] ?? ""));
  const pIni = permitidos.find((p) => p.nome === e.realizadoPor) || meu || permitidos[0];
  abrirModal(`Laudo — ${e.nome} · ${x.paciente}`, `
    <div class="duas"><label>Modelo<select id="lMod"><option value="">— texto livre —</option>${[...new Set(ms.map((m) => m.categoria || "Sem categoria"))].map((cat) => `<optgroup label="${esc(cat)}">${ms.filter((m) => (m.categoria || "Sem categoria") === cat).map((m) => `<option value="${m.id}" ${m.id === sugerido?.id ? "selected" : ""}>${esc(m.nome)}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <label>Profissional que libera<select name="prof" id="lProf">${permitidos.map((p) => `<option value="${p.id}" ${p.id === pIni?.id ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></label></div>
    <div class="duas"><label>Data de abertura da requisição<input type="date" name="dataAbertura" id="lAbre" value="${dataDe(e) || hoje()}"></label><label>Data da liberação do laudo<input type="date" name="dataLaudo" value="${hoje()}" required></label></div>
    <div class="duas"><label>Imagens do exame (opcional, até 4)<input type="file" name="imgs" accept="image/*" multiple></label></div>
    <label>Assinatura / carimbo do médico em imagem (opcional)<input type="file" name="assImg" accept="image/*"></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="usaAss" checked> Usar a assinatura cadastrada do profissional (se ele tiver)</label>
    <label>Texto do laudo (pode editar à vontade)<textarea name="texto" id="lTxt" rows="18" style="font-family:monospace"></textarea></label>
    <label>Imprimir em<select name="fmt"><option value="a4">Folha A4</option><option value="80">Bobina 80 mm</option></select></label>`,
  async (f, form) => {
    const p = permitidos.find((p) => p.id === f.prof);
    const ass = form.assImg.files[0] ? await comprimirAssinatura(form.assImg.files[0]) : f.usaAss ? p.assinatura || "" : "";
    const imagens = []; for (const fl of [...form.imgs.files].slice(0, 4)) imagens.push(await comprimirImagem(fl));
    if (JSON.stringify(imagens).length + ass.length > 800000) throw new Error("Imagens muito pesadas. Use menos imagens ou imagens menores.");
    const ref = await addDoc(collection(db, "laudos"), { exameId: x.id || "", k, paciente: x.paciente, tutor: x.tutor, solicitante: x.veterinario || "", crmvSolicitante: x.crmv || "", especie: x.especie || "", raca: x.raca || "", sexo: x.sexo || "", idade: x.idade || "", peso: x.peso || "", dataAbertura: f.dataAbertura || "", pacienteAvulso: !x.id, exame: e.nome, texto: f.texto, profissionalId: p.id, profissional: p.nome, crmv: p.crmv || "",
      assinatura: ass, imagens, dataLaudo: f.dataLaudo, regiao: e.regiao || "", liberadoPor: usuario.nome, liberadoUid: usuario.uid, liberadoEm: serverTimestamp() });
    if (x.id) { await salvarCampo(x.id, k, "laudoId", ref.id); await salvarCampo(x.id, k, "laudo", "SIM"); }
    imprimirLaudo({ regiao: e.regiao, paciente: x.paciente, tutor: x.tutor, solicitante: x.veterinario, crmvSolicitante: x.crmv, especie: x.especie, raca: x.raca, sexo: x.sexo, idade: x.idade, peso: x.peso, dataAbertura: f.dataAbertura, exame: e.nome, texto: f.texto, profissional: p.nome, crmv: p.crmv, assinatura: ass, imagens, dataLaudo: f.dataLaudo, liberadoEm: null }, f.fmt);
    toast("Laudo liberado e salvo.");
  }, "Liberar laudo e imprimir");
  const aplicar = () => { const m = ms.find((m) => m.id === $("#lMod").value); const p = permitidos.find((p) => p.id === $("#lProf").value); $("#lTxt").value = preencher(m?.conteudo || (ehPA(e) ? "Aferição de pressão arterial sistólica\nPaciente: {{paciente}} — Tutor: {{tutor}}\n\n{{pa}}\n\nObservações:\n" : ""), p); };
  $("#lMod").onchange = aplicar; $("#lProf").onchange = aplicar; $("#lAbre").onchange = aplicar; aplicar();
}
const LAUDO_CSS = `*{box-sizing:border-box}body{font-family:"Segoe UI",Roboto,Arial,sans-serif;font-size:12.5px;color:#1f2d3d;max-width:186mm;margin:0 auto;background:#fff}
 .topo{height:16px;background:linear-gradient(90deg,#0b3d91,#1e88e5 60%,#26c6da);border-radius:0 0 6px 6px}
 .lh{display:flex;align-items:center;gap:16px;padding:14px 0 12px;border-bottom:1px solid #dbe5f1}
 .lh img{max-height:74px;max-width:140px;object-fit:contain}
 .lh .tit{flex:1;border-left:3px solid #1e88e5;padding-left:14px}.lh .tit small{display:block;letter-spacing:3px;color:#1e88e5;font-weight:700;font-size:10px}
 .lh .tit h1{margin:2px 0 0;font-size:26px;line-height:1.15;color:#0b2e63;text-align:left;font-weight:700}
 .clin{margin-top:6px;font-size:10.5px;color:#5b6b7f;line-height:1.5}
 .pac{border-left:5px solid #1e88e5;display:grid;grid-template-columns:1fr 1fr;gap:6px 22px;background:#f3f7fc;border:1px solid #dbe5f1;border-radius:10px;padding:11px 14px;margin:14px 0 6px;font-size:11.5px}
 .pac span{display:block;font-size:9.5px;text-transform:uppercase;letter-spacing:.8px;color:#6b7c93}.pac b{font-size:13px;color:#10284d;font-weight:600}
 .res{line-height:1.7;font-size:13px;margin-top:12px;padding:6px 16px 14px;border:1px solid #dbe5f1;border-radius:12px;background:#fcfdff;box-shadow:0 2px 8px rgba(11,61,145,.06)}
 .res h2{font-size:11.5px;text-transform:uppercase;letter-spacing:1.2px;color:#fff;margin:18px 0 8px;padding:6px 12px;border-radius:6px;background:linear-gradient(90deg,#0b3d91,#1e88e5)}
 .res p{margin:3px 0}.res .k{font-weight:600;color:#12315f}
 .imgs{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}.imgs img{width:100%;max-height:250px;object-fit:contain;border:1px solid #dbe5f1;border-radius:8px;padding:4px;background:#fafcff}
 .datas{font-size:10.5px;color:#6b7c93;text-align:right;margin-top:18px}
 .rod{margin-top:20px;border-top:1px solid #dbe5f1;padding-top:6px;text-align:center;font-size:9.5px;color:#8a99ad}
 .ass{margin-top:34px!important}.linha{border-top:1px solid #1f2d3d!important;font-size:12px}
 .barra-pdf{position:sticky;top:0;background:#0b2e63;color:#fff;padding:10px 14px;display:flex;gap:10px;align-items:center;margin:0 -8px 10px;z-index:5;font-family:Arial,sans-serif}
 .barra-pdf button{background:#fff;color:#0b2e63;border:0;border-radius:6px;padding:8px 14px;font-weight:700;cursor:pointer}.barra-pdf span{flex:1;font-size:12px;opacity:.85}
 @media print{.barra-pdf{display:none}}`;
function formatarLaudo(t) {
  return String(t || "").split(/\r?\n/).map((ln) => { const s = ln.trim(); if (!s || /^[=\-_*]{3,}$/.test(s)) return s ? "" : `<p>&nbsp;</p>`;
    if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9 \/()+,.\-–]{4,60}:?$/.test(s) && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(s)) return `<h2>${esc(s.replace(/:$/, ""))}</h2>`;
    const m = s.match(/^([^:]{2,45}):\s*(.*)$/); if (m) return `<p><span class="k">${esc(m[1])}:</span> ${esc(m[2])}</p>`;
    return `<p>${esc(s)}</p>`; }).join("");
}
function imprimirLaudo(l, fmt = "a4") {
  const dtLaudo = l.dataLaudo ? fmtData(l.dataLaudo) : l.liberadoEm?.toDate ? l.liberadoEm.toDate().toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR");
  if (fmt !== "a4") return docImpressao(`<div class="cab"><b>${esc(CLINICA.nome)}</b></div><h1>Laudo — ${esc(l.exame)}</h1><p><b>${esc(l.paciente)}</b> · ${esc(l.tutor || "")}</p><div class="texto">${esc(l.texto)}</div><p style="text-align:right"><small>${dtLaudo}</small></p>
    ${assinaturaHtml({ nome: l.profissional, crmv: l.crmv, assinatura: l.assinatura })}`, fmt, `Laudo ${l.exame} - ${l.paciente}`);
  const pet = [l.especie, l.raca, l.sexo, l.idade, l.peso && l.peso + " kg"].filter(Boolean).join(" · ");
  const logo = new URL(CLINICA.logoLaudo || "logo-vetplus.png", location.href).href;
  const corpo = `<div class="topo"></div><div class="lh"><img src="${logo}" alt="" onerror="this.remove()"><div class="tit"><small>LAUDO</small><h1>${esc(l.exame)}${l.regiao ? ` <span style="font-weight:400;font-size:15px">— ${esc(l.regiao)}</span>` : ""}</h1></div></div>
    <div class="clin">${[esc(CLINICA.nome), CLINICA.cnpj && "CNPJ " + esc(CLINICA.cnpj), esc(CLINICA.endereco || ""), [CLINICA.telefone && "Tel. " + esc(CLINICA.telefone), CLINICA.whatsapp && "WhatsApp " + esc(CLINICA.whatsapp)].filter(Boolean).join(" · ")].filter(Boolean).join(" · ")}</div>
    <div class="pac"><div><span>Paciente</span><b>${esc(l.paciente)}</b></div><div><span>Tutor</span><b>${esc(l.tutor || "—")}</b></div>
      ${pet ? `<div style="grid-column:1/3"><span>Espécie · raça · sexo · idade · peso</span><b>${esc(pet)}</b></div>` : ""}
      <div><span>Médico(a) solicitante</span><b>${esc(l.solicitante || "—")}${l.crmvSolicitante ? " · CRMV " + esc(l.crmvSolicitante) : ""}</b></div><div><span>Requisição aberta em</span><b>${l.dataAbertura ? fmtData(l.dataAbertura) : "—"}</b></div></div>
    <div class="res">${formatarLaudo(l.texto)}</div>
    ${(l.imagens || []).length ? `<div class="imgs">${l.imagens.map((s) => `<img src="${s}">`).join("")}</div>` : ""}
    <div class="datas">Laudo liberado em <b>${dtLaudo}</b></div>
    ${assinaturaHtml({ nome: l.profissional, crmv: l.crmv, assinatura: l.assinatura })}
    <div class="rod">${esc(CLINICA.nome)} · ${esc(CLINICA.endereco || "")}<br>Este laudo deve ser interpretado pelo médico veterinário responsável.</div>`;
  const arq = `Laudo ${l.exame} - ${l.paciente}`.replace(/[\\/:*?"<>|]/g, "");
  const assunto = encodeURIComponent(`Laudo ${l.exame} — ${l.paciente}`), texto = encodeURIComponent(`Segue o laudo de ${l.exame} do paciente ${l.paciente} (tutor: ${l.tutor || "—"}).\n\nO PDF está anexado.\n\n${CLINICA.nome}`);
  const barra = `<div class="barra-pdf"><span>Laudo pronto. Baixe o PDF e, se quiser, envie por e-mail.</span><button onclick="baixar()">⬇ Baixar PDF</button><button onclick="window.print()">🖨 Imprimir</button><button onclick="location.href='mailto:${esc(EMAIL_ATENDIMENTO || "")}?subject=${assunto}&body=${texto}'">✉ Enviar por e-mail</button></div>`;
  const w = window.open("", "_blank");
  w.document.write(`<html><head><meta charset="utf-8"><title>${esc(arq)}</title><style>@page{size:A4;margin:12mm}${LAUDO_CSS}
    .ass{margin-top:34px;text-align:center}.ass img{max-height:70px;max-width:220px;display:block;margin:0 auto -8px}.ass.sem{margin-top:22px}.linha{display:inline-block;padding-top:4px;min-width:260px}</style>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"><\/script></head><body>${barra}<div id="folha">${corpo}</div>
    <script>function baixar(){ if(!window.html2pdf){ alert('Na janela de impressão escolha "Salvar como PDF".'); return window.print(); }
      html2pdf().set({margin:[10,8,10,8],filename:${JSON.stringify(arq + ".pdf")},image:{type:"jpeg",quality:.96},html2canvas:{scale:2,useCORS:true},jsPDF:{unit:"mm",format:"a4"}}).from(document.getElementById("folha")).save(); }<\/script></body></html>`);
  w.document.close();
}
async function verLaudo(id) { const d = await getDoc(doc(db, "laudos", id)); if (d.exists()) abrirLaudo(d.data()); }
function abrirLaudo(l) {
  if (l.pdfLink) return window.open(l.pdfLink, "_blank");
  if (l.pdf) { const b = atob(l.pdf.split(",")[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return window.open(URL.createObjectURL(new Blob([u], { type: "application/pdf" })), "_blank"); }
  imprimirLaudo(l);
}

/* ================= PEDIDO DE COTAÇÃO ================= */
async function telaCotacao(v) {
  await carregarProdutos();
  const forn = (await getDocs(collection(db, "fornecedores"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const cots = (await getDocs(query(collection(db, "cotacoes"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>Pedidos de cotação</h2><button class="btn primary" id="novaCot">+ Nova cotação</button></div>
  <p class="muted small">Monte a lista, envie a vários fornecedores, anote os preços que cada um responder e veja o menor preço destacado.</p>
  ${cots.map((c) => {
    const fs = c.fornecedores.map((id) => forn.find((f) => f.id === id)).filter(Boolean);
    const precos = c.precos || {};
    const tot = (fid) => c.itens.reduce((s, it, i) => s + (Number(precos[fid]?.[i]) || 0) * it.qtd, 0);
    return `<div class="card" style="margin-bottom:14px" data-c="${c.id}">
      <div class="barra"><h3 style="margin:0;flex:1">${esc(c.titulo)} <span class="tag ${c.status === "Concluída" ? "ok" : "alerta"}">${c.status}</span></h3><span class="muted small">${fmtTs(c.criadoEm)} · ${esc(c.criadoPor)}</span></div>
      <div class="tabela-wrap"><table><thead><tr><th>Item</th><th>Qtd</th>${fs.map((f) => `<th>${esc(f.nome)}<div class="small muted">preço unit.</div></th>`).join("")}</tr></thead><tbody>
      ${c.itens.map((it, i) => { const vals = fs.map((f) => Number(precos[f.id]?.[i]) || 0).filter((x) => x > 0); const min = vals.length ? Math.min(...vals) : null;
        return `<tr><td>${esc(it.nome)}</td><td>${it.qtd} ${esc(it.medida || "")}</td>${fs.map((f) => { const val = Number(precos[f.id]?.[i]) || ""; return `<td class="${val && val === min ? "melhor" : ""}"><input type="number" step="0.01" min="0" style="width:90px" data-f="${f.id}" data-i="${i}" value="${val}"></td>`; }).join("")}</tr>`; }).join("")}
      <tr><td colspan="2"><b>Total</b></td>${fs.map((f) => `<td><b>${brl(tot(f.id))}</b></td>`).join("")}</tr></tbody></table></div>
      <div class="barra" style="margin-top:8px">${fs.map((f) => `${f.whatsapp ? `<button class="btn small primary" data-wa="${f.id}">WhatsApp ${esc(f.nome)}</button>` : ""}${f.email ? `<button class="btn small" data-em="${f.id}">E-mail ${esc(f.nome)}</button>` : ""}`).join("")}
        <button class="btn small" data-cp="1">Copiar texto</button><span style="flex:1"></span>
        <button class="btn small" data-sv="1">Salvar preços</button>${c.status !== "Concluída" ? `<button class="btn small" data-ok="1">Concluir</button>` : ""}${isMaster() ? `<button class="btn small danger" data-rm="1">Excluir</button>` : ""}</div></div>`;
  }).join("") || `<p class="muted">Nenhuma cotação.</p>`}`;
  $("#novaCot").onclick = () => {
    abrirModal("Nova cotação", `
      <label>Título<input name="titulo" required value="Cotação ${fmtData(hoje())}"></label>
      <label>Produtos cadastrados (segure Ctrl para escolher vários)<select name="prods" multiple size="8">${produtos.map((p) => `<option value="${p.id}" ${!p.naoComprar && total(p.lotesEstoque) <= Number(p.minimo || 0) ? "selected" : ""}>${p.naoComprar ? "🚫 " : ""}${esc(p.nome)} (${total(p.lotesEstoque)}/${p.ideal})</option>`).join("")}</select></label>
      <label>Itens novos, um por linha no formato <i>nome; quantidade</i><textarea name="novos" rows="3" placeholder="Monitor multiparamétrico; 1"></textarea></label>
      <p class="small"><b>Enviar para:</b></p>${forn.map((f) => `<label style="flex-direction:row;gap:6px;align-items:center;margin:2px 0"><input type="checkbox" name="f_${f.id}">${esc(f.nome)} <span class="muted small">(${esc(f.distribuidora)})</span></label>`).join("") || `<p class="muted small">Cadastre fornecedores primeiro.</p>`}`,
    async (f, form) => {
      const sel = [...form.prods.selectedOptions].map((o) => produtos.find((p) => p.id === o.value));
      const itens = sel.map((p) => ({ produtoId: p.id, nome: p.nome, medida: p.medida, qtd: Math.max(1, Number(p.ideal || 0) - total(p.lotesEstoque)) }))
        .concat(f.novos.split("\n").map((l) => l.split(";")).filter((a) => a[0].trim()).map((a) => ({ produtoId: null, nome: a[0].trim(), medida: "", qtd: Number(a[1]) || 1 })));
      const fs = forn.filter((x) => f["f_" + x.id]).map((x) => x.id);
      if (!itens.length) throw new Error("Escolha ao menos um item."); if (!fs.length) throw new Error("Escolha ao menos um fornecedor.");
      await addDoc(collection(db, "cotacoes"), { titulo: f.titulo, itens, fornecedores: fs, precos: {}, status: "Aberta", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
      toast("Cotação criada. Ajuste as quantidades se precisar e envie aos fornecedores.");
    }, "Criar");
  };
  v.querySelectorAll("[data-c]").forEach((card) => {
    const c = cots.find((x) => x.id === card.dataset.c);
    const texto = (f) => `Olá${f ? " " + f.nome : ""}! Gostaríamos de uma cotação para:\n\n${c.itens.map((it) => `• ${it.nome} — ${it.qtd} ${it.medida || ""}`).join("\n")}\n\nPor favor, informe preço unitário, prazo de entrega e condições de pagamento. Obrigado!`;
    card.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return; const f = forn.find((x) => x.id === (b.dataset.wa || b.dataset.em));
      if (b.dataset.wa) window.open(`https://wa.me/${f.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(texto(f))}`, "_blank");
      if (b.dataset.em) location.href = `mailto:${f.email}?subject=${encodeURIComponent("Pedido de cotação - " + c.titulo)}&body=${encodeURIComponent(texto(f))}`;
      if (b.dataset.cp) { await navigator.clipboard.writeText(texto()); toast("Texto copiado."); }
      if (b.dataset.sv || b.dataset.ok) {
        const precos = {}; card.querySelectorAll("input[data-f]").forEach((i) => { (precos[i.dataset.f] ??= {})[i.dataset.i] = Number(i.value) || 0; });
        await updateDoc(doc(db, "cotacoes", c.id), { precos, ...(b.dataset.ok ? { status: "Concluída" } : {}) }); toast("Cotação salva."); render();
      }
      if (b.dataset.rm && confirm("Excluir cotação?")) { await deleteDoc(doc(db, "cotacoes", c.id)); render(); }
    };
  });
}

/* ================= GERADOR DE RELATÓRIOS ================= */
const FONTES = {
  // ordem: solicitações, estoque, setores
  movimentos: { nome: "Movimentações de estoque (entradas, reposições, consumo, limbo)", data: true, soma: "Quantidade",
    async carregar(ini, fim) { const s = await getDocs(query(collection(db, "movimentos"), where("data", ">=", ini), where("data", "<=", fim), orderBy("data", "desc")));
      return s.docs.map((d) => d.data()).map((m) => ({ Data: fmtTs(m.data), Tipo: m.tipo, Produto: m.produtoNome, Quantidade: Number(m.qtd), Validade: fmtData(m.validade), Local: nomeSala(m.local), "Quem repôs": m.responsavel || "", "Lançado por": m.usuarioNome, Obs: m.obs || "" })); } },
  estoqueAtual: { nome: "Posição atual do estoque central", soma: "Quantidade",
    async carregar() { await carregarProdutos(); return produtos.map((p) => ({ Produto: p.nome, Marca: p.marca || "", Distribuidora: p.categoria, Tipo: p.tipo === "consumo" ? "Setor" : "Estoque", Quantidade: total(p.lotesEstoque), Ideal: p.ideal, Mínimo: p.minimo, "Próx. validade": fmtData(proxValidade(p.lotesEstoque)), "Não comprar": p.naoComprar ? "Sim" : "" })); } },
  salasAtual: { nome: "Posição atual das salas", soma: "Quantidade",
    async carregar() { const r = []; for (const s of SALAS) (await getDocs(collection(db, "salas", s.id, "itens"))).forEach((d) => { const it = d.data(); r.push({ Sala: s.nome, Produto: it.nome, Quantidade: total(it.lotes), Ideal: it.ideal, Crítico: it.critico, "Próx. validade": fmtData(proxValidade(it.lotes)), "Última reposição": it.ultimaReposicao ? `${it.ultimaReposicao.por} ${fmtData(it.ultimaReposicao.em)}` : "" }); }); return r; } },
  limbo: { nome: "Limbo (vencidos guardados)", soma: "Quantidade",
    async carregar() { await carregarProdutos(); return produtos.flatMap((p) => (p.lotesLimbo || []).map((l) => ({ Produto: p.nome, Marca: p.marca || "", Quantidade: l.qtd, Validade: fmtData(l.validade), Distribuidora: p.categoria }))); } },
  pendencias: { nome: "Pendências (entradas e retiradas confirmadas/recusadas)", data: true, soma: "Quantidade",
    async carregar(ini, fim) { const s = await getDocs(query(collection(db, "pendencias"), where("criadoEm", ">=", ini), where("criadoEm", "<=", fim), orderBy("criadoEm", "desc")));
      return s.docs.map((d) => d.data()).map((x) => ({ Data: fmtTs(x.criadoEm), Tipo: x.tipo === "entrada" ? "Entrada" : "Retirada", Produto: x.produtoNome, Quantidade: x.qtdConfirmada ?? x.qtd, Destino: x.tipo === "entrada" ? "Estoque central" : nomeSala(x.sala), "Pedido por": x.solicitanteNome, Status: x.status, "Resolvido por": x.resolvidoPor || "", Motivo: x.motivo || "" })); } },
  contagens: { nome: "Contagens dos setores (divergências)", data: true,
    async carregar(ini, fim) { const s = await getDocs(query(collection(db, "contagens"), where("em", ">=", ini), where("em", "<=", fim), orderBy("em", "desc")));
      return s.docs.map((d) => d.data()).flatMap((c) => c.itens.map((i) => ({ Data: fmtTs(c.em), Setor: nomeSala(c.sala), Item: i.nome, "No sistema": i.sistema, Contado: i.contado, Diferença: i.diferenca, "Contado por": c.por }))); } },
  alertas: { nome: "Alertas (quantidade, validade, sem uso)",
    async carregar() { return (await calcAlertas()).map((a) => ({ Local: a.local, Produto: a.nome, Alerta: a.tipo, Detalhe: a.detalhe })); } },
  exames: { nome: "Exames (por profissional, laboratório, convênio, coletas…)", data: true, soma: "Pontos",
    async carregar(ini, fim) { const s = await getDocs(query(collection(db, "exames"), where("criadoEm", ">=", ini), where("criadoEm", "<=", fim), orderBy("criadoEm", "desc")));
      return s.docs.map((d) => d.data()).flatMap((x) => x.exames.map(normEx).map((e) => ({ Data: fmtTs(x.criadoEm), Realização: e.realizadoEm ? new Date(e.realizadoEm).toLocaleString("pt-BR") : "", Paciente: x.paciente, Espécie: x.especie, Tutor: x.tutor, Exame: e.nome, Grupo: e.grupo,
        "Realizado por": e.realizadoPor || "", "Laudo por": e.laudoPor || "", Laboratório: e.laboratorio || "", Pagamento: e.pagamento || x.pagamento || "Particular", Convênio: e.pagamento ? e.convenio || "" : x.convenio || "", Coleta: e.coleta?.status || "", "Coletado por": e.coleta?.por || "", Pontos: e.coleta?.status === "Coletado" ? e.pontos || 1 : 0, Solicitante: x.veterinario, Status: x.status }))); } },
  inventario: { nome: "Inventário / patrimônio", soma: "Valor total",
    async carregar() { return (await getDocs(collection(db, "inventario"))).docs.map((d) => d.data()).map((x) => ({ Item: x.nome, Patrimônio: x.patrimonio || "", Descrição: x.descricao || "", Categoria: x.categoria, Local: x.local, Quantidade: x.qtd, "Valor unit.": x.valorUnit, "Valor total": x.qtd * x.valorUnit, Aquisição: fmtData(x.dataAquisicao), Fornecedor: x.fornecedor || "", NF: x.nf || "", Estado: x.estado, Situação: x.status || "Ativo" })); } },
  solicitacoes: { nome: "Solicitações de reposição", data: true, soma: "Quantidade",
    async carregar(ini, fim) { const s = await getDocs(query(collection(db, "solicitacoes"), where("criadoEm", ">=", ini), where("criadoEm", "<=", fim), orderBy("criadoEm", "desc")));
      return s.docs.map((d) => d.data()).map((x) => ({ Data: fmtTs(x.criadoEm), Produto: x.produtoNome, Novo: x.novo ? "Sim" : "Não", Quantidade: x.qtd, Para: nomeSala(x.sala), Urgência: x.urgencia, Solicitante: x.solicitanteNome, Status: x.status, "Atendido por": x.atendidoPor || "" })); } }
};

async function telaRelatorios(v, preset = "") {
  v.innerHTML = `<div class="card no-print" style="margin-bottom:14px"><h2 style="margin-top:0">Gerador de relatórios</h2>
    <div class="duas"><label>Relatório<select id="rF">${Object.entries(FONTES).map(([k, f]) => `<option value="${k}">${f.nome}</option>`).join("")}</select></label>
    <div class="duas" id="rDatas"><label>De<input type="date" id="rIni" value="${addDias(-30)}"></label><label>Até<input type="date" id="rFim" value="${hoje()}"></label></div></div>
    <div class="duas"><label>Filtrar (contém)<input id="rBusca" placeholder="Ex.: Centro Cirúrgico, Petlove, TECSA, Dra. Paula…"></label>
    <label>Agrupar por (resumo)<select id="rG"></select></label></div>
    <div class="barra"><button class="btn primary" id="rGerar">Gerar relatório</button><button class="btn" id="rCsv">Exportar CSV (Excel)</button><button class="btn" onclick="print()">Imprimir / PDF</button></div></div>
  <div id="rRes"></div>`;
  let linhas = [], cols = [];
  const fonte = () => FONTES[$("#rF").value];
  $("#rF").onchange = () => { $("#rDatas").classList.toggle("hidden", !fonte().data); $("#rG").innerHTML = `<option value="">— sem resumo —</option>`; $("#rRes").innerHTML = ""; };
  if (preset) { $("#rF").value = preset; }
  $("#rF").onchange();
  const gerar = async () => {
    const f = fonte();
    const ini = Timestamp.fromDate(new Date($("#rIni").value + "T00:00:00")), fim = Timestamp.fromDate(new Date($("#rFim").value + "T23:59:59"));
    const todas = await f.carregar(ini, fim);
    cols = todas.length ? Object.keys(todas[0]) : [];
    const gAtual = $("#rG").value;
    $("#rG").innerHTML = `<option value="">— sem resumo —</option>` + cols.filter((c) => !["Data", "Obs", "Detalhe", "Quantidade", "Valor total", "Valor unit."].includes(c)).map((c) => `<option ${c === gAtual ? "selected" : ""}>${c}</option>`).join("");
    const b = $("#rBusca").value.toLowerCase();
    linhas = todas.filter((l) => !b || Object.values(l).join(" ").toLowerCase().includes(b));
    const g = $("#rG").value, campoSoma = f.soma;
    let resumo = "";
    if (g) {
      const m = {}; linhas.forEach((l) => { const k = l[g] || "(vazio)"; m[k] ??= { n: 0, s: 0 }; m[k].n++; m[k].s += Number(l[campoSoma]) || 0; });
      resumo = `<h3>Resumo por ${esc(g)}</h3><table style="margin-bottom:16px"><thead><tr><th>${esc(g)}</th><th>Registros</th>${campoSoma ? `<th>${campoSoma}</th>` : ""}</tr></thead><tbody>
        ${Object.entries(m).sort((a, b) => b[1].n - a[1].n).map(([k, x]) => `<tr><td>${esc(k)}</td><td><b>${x.n}</b></td>${campoSoma ? `<td><b>${campoSoma === "Valor total" ? brl(x.s) : x.s}</b></td>` : ""}</tr>`).join("")}</tbody></table>`;
    }
    const fmt = (c, val) => (["Valor total", "Valor unit."].includes(c) ? brl(val) : esc(val));
    $("#rRes").innerHTML = `<h2>${esc(f.nome)}</h2><p class="muted small">${f.data ? `Período ${fmtData($("#rIni").value)} a ${fmtData($("#rFim").value)} · ` : ""}${linhas.length} registro(s)${b ? ` · filtro "${esc(b)}"` : ""} · gerado em ${new Date().toLocaleString("pt-BR")} por ${esc(usuario.nome)}</p>
      ${resumo}<div class="tabela-wrap"><table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
      ${linhas.map((l) => `<tr>${cols.map((c) => `<td>${fmt(c, l[c])}</td>`).join("")}</tr>`).join("") || `<tr><td class="muted">Sem dados.</td></tr>`}</tbody></table></div>`;
  };
  $("#rGerar").onclick = () => gerar().catch((e) => ($("#rRes").innerHTML = `<p class="erro">${esc(e.message)}</p>`));
  $("#rG").onchange = $("#rGerar").onclick;
  $("#rCsv").onclick = () => {
    if (!linhas.length) return toast("Gere o relatório primeiro.");
    const csv = [cols.join(";"), ...linhas.map((l) => cols.map((c) => String(l[c] ?? "").replace(/;/g, ",").replace(/\n/g, " ")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `relatorio_${$("#rF").value}_${hoje()}.csv`; a.click();
  };
}

/* ================= CATÁLOGO DE EXAMES ================= */
async function telaCatalogo(v) {
  const cat = (await getDocs(query(collection(db, "catalogoExames"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const custos = isMaster() ? Object.fromEntries((await getDocs(collection(db, "catalogoCustos"))).docs.map((d) => [d.id, d.data().valorLaboratorio])) : {};
  v.innerHTML = `<div class="barra"><h2>Catálogo de exames</h2>
    ${isMaster() && !cat.length ? `<button class="btn" id="seed">Importar sugestão inicial</button>` : ""}
    ${isMaster() ? `<button class="btn" id="impCat">Importar catálogo completo (JSON/CSV)</button><button class="btn" id="impC">Importar lista</button><button class="btn primary" id="novoC">+ Novo exame</button>` : ""}</div>
  <p class="muted small">Cada exame já fica ligado ao laboratório para onde vai. Ao escolher "Perfil renal — VETER" na requisição, ele vai direto para o VETER. Um mesmo exame pode aparecer com dois laboratórios diferentes, se vocês usarem os dois. Os <b>pontos</b> são o que o membro da equipe ganha ao fazer a coleta.</p>
  <table><thead><tr><th>Exame</th><th>Tipo</th><th>Laboratório</th>${isMaster() ? "<th>Valor lab.</th>" : ""}<th>Valor Vet Plus</th><th>Pontos por coleta</th><th>Situação</th><th></th></tr></thead><tbody>
  ${cat.map((c) => `<tr><td><b>${esc(c.nome)}</b></td><td>${esc(c.grupo)}</td><td>${isPrest(c) ? `<span class="muted">feito na clínica</span>` : `<span class="tag neutro">${esc(c.laboratorio)}</span>`}</td>
    ${isMaster() ? `<td>${custos[c.id] != null ? brl(custos[c.id]) : "—"}</td>` : ""}<td>${c.valor ? brl(c.valor) : "—"}</td><td>${isPrest(c) ? "—" : c.pontos ?? 1}</td><td>${c.ativo !== false ? `<span class="tag ok">Ativo</span>` : `<span class="tag neutro">Inativo</span>`}</td>
    <td>${isMaster() ? `<button class="btn small" data-e="${c.id}">Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Catálogo vazio.</td></tr>`}</tbody></table>`;
  const modal = (c = {}) => abrirModal(c.id ? "Editar exame" : "Novo exame do catálogo", `
    <label>Nome do exame<input name="nome" required value="${esc(c.nome)}" placeholder="Ex.: Perfil renal"></label>
    <div class="duas"><label>Tipo<select name="grupo" id="cGr">${opts(["Laboratorial", "Imagem", "Prestador"], c.grupo)}</select></label>
    <label id="cLabBox">Laboratório<select name="laboratorio">${opts(LABORATORIOS, c.laboratorio)}</select></label></div>
    <div class="duas"><label id="cPtsBox">Pontos por coleta<input type="number" min="0" name="pontos" value="${c.pontos ?? 1}"></label>
    <label>Situação<select name="ativo"><option value="1">Ativo</option><option value="0" ${c.ativo === false ? "selected" : ""}>Inativo</option></select></label></div>`,
    async (f) => { const d = { nome: f.nome.trim(), grupo: f.grupo, laboratorio: f.grupo !== "Laboratorial" ? "" : f.laboratorio, pontos: Number(f.pontos || 0), ativo: f.ativo === "1" };
      c.id ? await updateDoc(doc(db, "catalogoExames", c.id), d) : await addDoc(collection(db, "catalogoExames"), d); catalogoCache = null; toast("Catálogo salvo."); });
  const tg = () => { const img = $("#cGr")?.value !== "Laboratorial"; $("#cLabBox")?.classList.toggle("hidden", img); $("#cPtsBox")?.classList.toggle("hidden", img); };
  $("#novoC") && ($("#novoC").onclick = () => { modal(); $("#cGr").onchange = tg; tg(); });
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => { modal(cat.find((c) => c.id === b.dataset.e)); $("#cGr").onchange = tg; tg(); }));
  $("#impC") && ($("#impC").onclick = () => abrirModal("Importar catálogo de exames", `
    <p class="small">Cole um exame por linha no formato <b>Exame; Laboratório; Pontos</b> (pontos é opcional). Para imagem use <b>Exame; Imagem</b>; para consultas/anestesia de volante use <b>Serviço; Prestador</b>.<br>Dá para colar direto de uma planilha do Excel (colunas separadas por tabulação também funcionam).</p>
    <textarea name="txt" rows="12" placeholder="Perfil renal; VETER; 1&#10;Hemograma completo; TECSA; 1&#10;Ultrassonografia abdominal; Imagem"></textarea>`,
    async (f) => {
      const linhas = f.txt.split("\n").map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((a) => a[0]);
      if (!linhas.length) throw new Error("Nada para importar.");
      for (const [nome, dest = "", pts] of linhas) { const img = /^(imagem|prestador)$/i.test(dest);
        await addDoc(collection(db, "catalogoExames"), { nome, grupo: img ? (/^p/i.test(dest) ? "Prestador" : "Imagem") : "Laboratorial", laboratorio: img ? "" : dest.toUpperCase(), pontos: Number(pts) || 1, ativo: true }); }
      toast(`${linhas.length} exames importados.`);
    }, "Importar"));
  $("#impCat") && ($("#impCat").onclick = () => abrirModal("Importar catálogo completo", `<p class="small">Escolha o arquivo <b>catalogo_exames.json</b> (ou o .csv). Exames com o mesmo nome e laboratório são atualizados (preço, tubos, prazo); os novos entram. Entra tudo: preço Vet Plus, <b>valor do laboratório (visível só ao Master)</b>, tubos, composição e prazo. Exames antigos (lista sem preço) e exames de imagem fora da lista inicial ficam inativos.</p><label>Arquivo<input type="file" name="arq" accept=".json,.csv" required></label>`,
    async (f, form) => {
      const novos = lerCatalogo(await form.arq.files[0].text()); if (!novos.length) throw new Error("Não encontrei exames no arquivo.");
      const ids = new Set(novos.map((n) => slugId(n.nome, n.laboratorio)));
      for (let i = 0; i < novos.length; i += 200) { const b = writeBatch(db);
        novos.slice(i, i + 200).forEach((n) => { const { custo, ...pub } = n, id = slugId(n.nome, n.laboratorio);
          b.set(doc(db, "catalogoExames", id), pub); b.set(doc(db, "catalogoCustos", id), { nome: n.nome, laboratorio: n.laboratorio, valorLaboratorio: custo || 0 }); }); await b.commit(); }
      const imgIds = new Set(EXAMES_IMAGEM.map((n) => slugId(n, "imagem")));
      const velhos = cat.filter((c) => c.ativo !== false && ((c.grupo === "Laboratorial" && !ids.has(c.id) && !c.tubos) || (isPrest(c) && !imgIds.has(c.id) && !EXAMES_IMAGEM.some((n) => norm(n) === norm(c.nome))))); // lista antiga
      for (let i = 0; i < velhos.length; i += 400) { const b = writeBatch(db); velhos.slice(i, i + 400).forEach((c) => b.update(doc(db, "catalogoExames", c.id), { ativo: false })); await b.commit(); }
      for (const n of EXAMES_IMAGEM) { const ja = cat.find((c) => isPrest(c) && norm(c.nome) === norm(n)); await setDoc(doc(db, "catalogoExames", ja?.id || slugId(n, "imagem")), { nome: n, grupo: "Imagem", laboratorio: "", pontos: 0, ativo: true }, { merge: true }); }
      catalogoCache = null; toast(`${novos.length} exames importados (com valores do laboratório só para o Master)${velhos.length ? `, ${velhos.length} antigos desativados` : ""}. Imagem: ${EXAMES_IMAGEM.join(", ")}.`);
    }, "Importar"));
  $("#seed") && ($("#seed").onclick = async () => {
    for (const [nome, grupo, laboratorio] of CATALOGO_INICIAL) await addDoc(collection(db, "catalogoExames"), { nome, grupo, laboratorio, pontos: 1, ativo: true });
    toast("Sugestão importada. Ajuste os laboratórios se precisar."); render();
  });
}

/* ================= LIMBO (contagem própria) ================= */
async function telaLimbo(v) {
  await carregarProdutos();
  const lista = produtos.filter((p) => total(p.lotesLimbo) > 0);
  v.innerHTML = `<div class="barra"><h2>Limbo</h2><span class="muted small">Produtos vencidos guardados, separados do estoque e das salas.</span></div>
  <div class="grid"><div class="card kpi"><span class="muted">Produtos no limbo</span><b>${lista.length}</b></div><div class="card kpi"><span class="muted">Unidades no limbo</span><b>${lista.reduce((s, p) => s + total(p.lotesLimbo), 0)}</b></div></div>
  <div class="tabela-wrap"><table><thead><tr><th></th><th>Produto</th><th>Quantidade no limbo</th><th>Validades</th><th></th></tr></thead><tbody>
  ${lista.map((p) => `<tr><td>${fotoTag(p)}</td><td><b>${esc(p.nome)}</b><div class="muted small">${esc(p.marca || "")}</div></td><td><b>${total(p.lotesLimbo)}</b> ${esc(p.medida)}</td><td>${lotesHtml(p.lotesLimbo)}</td>
    <td>${podeConfirmar() ? `<button class="btn small" data-l="${p.id}">Movimentar / descartar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Limbo vazio.</td></tr>`}</tbody></table></div>`;
  v.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => modalLimbo(produtos.find((p) => p.id === b.dataset.l))));
}

/* ================= PENDÊNCIAS (confirmação da estoquista) ================= */
async function telaPendencias(v) {
  await carregarProdutos();
  const ps = (await getDocs(query(collection(db, "pendencias"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const abertas = ps.filter((x) => x.status === "Pendente"), hist = ps.filter((x) => x.status !== "Pendente").slice(0, 30);
  const linha = (x, acoes) => `<tr><td class="small">${fmtTs(x.criadoEm)}</td><td>${x.tipo === "entrada" ? `<span class="tag ok">Entrada</span>` : `<span class="tag alerta">Retirada</span>`}</td>
    <td><b>${esc(x.produtoNome)}</b></td><td>${x.qtd}</td><td>${x.tipo === "entrada" ? "Estoque central · val. " + fmtData(x.validade) : "→ " + esc(nomeSala(x.sala))}</td>
    <td>${esc(x.solicitanteNome)}</td><td class="small">${esc(x.obs || "")}</td><td>${acoes}</td></tr>`;
  v.innerHTML = `<div class="barra"><h2>Pendências de confirmação</h2></div>
  <p class="muted small">Entradas e retiradas lançadas pela equipe só mexem no estoque depois que a estoquista confirma.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th>Produto</th><th>Qtd</th><th>Destino</th><th>Pedido por</th><th>Obs.</th><th></th></tr></thead><tbody>
  ${abertas.map((x) => linha(x, podeConfirmar() ? `<button class="btn small primary" data-ok="${x.id}">Confirmar</button><button class="btn small danger" data-no="${x.id}">Recusar</button>` : `<span class="tag critico">Aguardando</span>`)).join("") || `<tr><td colspan="8" class="muted">Nada pendente. 👍</td></tr>`}</tbody></table></div>
  <h3>Últimas resolvidas</h3><div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th>Produto</th><th>Qtd</th><th>Destino</th><th>Pedido por</th><th>Obs.</th><th>Resultado</th></tr></thead><tbody>
  ${hist.map((x) => linha(x, `<span class="tag ${x.status === "Confirmada" ? "ok" : "neutro"}">${x.status}</span><div class="small muted">${esc(x.resolvidoPor || "")}</div>`)).join("")}</tbody></table></div>`;
  v.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => {
    const x = abertas.find((y) => y.id === b.dataset.ok); const p = produtos.find((y) => y.id === x.produtoId);
    if (!p) return toast("Produto não existe mais.");
    abrirModal(`Confirmar ${x.tipo === "entrada" ? "entrada" : "retirada"} — ${x.produtoNome}`, `
      <p class="muted small">Pedido por ${esc(x.solicitanteNome)}. Em estoque agora: <b>${total(p.lotesEstoque)}</b> ${lotesHtml(p.lotesEstoque)}</p>
      <div class="duas"><label>Quantidade conferida<input type="number" min="1" name="qtd" value="${x.qtd}" required></label>
      ${x.tipo === "entrada" ? `<label>Validade<input type="date" name="validade" value="${esc(x.validade)}" required></label>` : `<label>Setor<select name="sala">${opts(SALAS, x.sala)}</select></label>`}</div>`,
    async (f) => {
      if (x.tipo === "entrada") await darEntrada(p, f.qtd, f.validade, `Confirmado · lançado por ${x.solicitanteNome}${x.obs ? " · " + x.obs : ""}`);
      else await darBaixa(p, f.sala, f.qtd, x.responsavel || x.solicitanteNome, `Confirmado por ${usuario.nome}${x.obs ? " · " + x.obs : ""}`);
      await updateDoc(doc(db, "pendencias", x.id), { status: "Confirmada", qtdConfirmada: Number(f.qtd), resolvidoPor: usuario.nome, resolvidoEm: serverTimestamp() });
      toast("Confirmado e lançado no estoque.");
    }, "Confirmar");
  }));
  v.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => abrirModal("Recusar lançamento", `<label>Motivo<input name="motivo" required></label>`,
    async (f) => { await updateDoc(doc(db, "pendencias", b.dataset.no), { status: "Recusada", motivo: f.motivo, resolvidoPor: usuario.nome, resolvidoEm: serverTimestamp() }); toast("Recusado."); }, "Recusar")));
}

/* ================= CONTAGEM DO SETOR ================= */
function modalContagem(itens) {
  if (!itens.length) return toast("Este setor ainda não tem itens configurados.");
  abrirModal(`Contagem — ${nomeSala(salaAtual)}`, `
    <p class="muted small">Conte cada item fisicamente e digite o que encontrou. Diferenças são ajustadas e ficam registradas.</p>
    ${regrasContagemHtml(salaAtual)}
    <table class="tab-contagem"><thead><tr><th></th><th>Item</th><th>No sistema</th><th>Contado</th></tr></thead><tbody>
    ${itens.map((it) => `<tr class="${it.controlado ? "linha-ctrl" : ""}"><td>${fotoTag(it.prod || {}).replace('class="foto"', 'class="foto foto-g"')}</td>
      <td><b>${esc(it.nome)}</b>${it.controlado ? ` <span class="tag critico">🔒 contar 1 a 1</span>` : ""}<div class="lotes">${lotesHtml(it.lotes)}</div>
      ${(it.lotes || []).some((l) => vencido(l.validade)) ? `<div class="small" style="color:var(--vermelho)">⚠️ Tem lote vencido: separe para o limbo</div>` : ""}
      ${salaAtual === "geladeira_vacina" ? ordemGeladeira(it.lotes) : ""}</td><td>${it.avulso ? Number(it.qtd || 0) : total(it.lotes)}</td>
      <td><input type="number" min="0" name="c_${it.id}" style="width:80px" required></td></tr>`).join("")}</tbody></table>
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    const res = [];
    for (const it of itens) {
      const contado = Number(f["c_" + it.id]), sist = it.avulso ? Number(it.qtd || 0) : total(it.lotes), dif = contado - sist;
      res.push({ produtoId: it.id, nome: it.nome, sistema: sist, contado, diferenca: dif });
      if (!dif) continue;
      if (it.avulso) { await setDoc(doc(db, "salas", salaAtual, "itens", it.id), { qtd: contado }, { merge: true }); await log({ tipo: "ajuste", produtoId: it.id, produtoNome: it.nome, qtd: dif, local: salaAtual, obs: `Contagem (item da sala): sistema ${sist}, contado ${contado}${f.obs ? " · " + f.obs : ""}` }); continue; }
      await runTransaction(db, async (t) => {
        const ref = doc(db, "salas", salaAtual, "itens", it.id); const d = (await t.get(ref)).data(); let lotes = d.lotes || [];
        if (dif < 0) lotes = retirarFEFO(lotes, -dif).lotes;
        else { const ult = [...lotes].sort((a, b) => b.validade.localeCompare(a.validade))[0]; lotes = addLote(lotes, dif, ult?.validade || addDias(365)); }
        t.update(ref, { lotes });
      });
      await log({ tipo: "ajuste", produtoId: it.id, produtoNome: it.nome, qtd: dif, local: salaAtual, obs: `Contagem: sistema ${sist}, contado ${contado}${f.obs ? " · " + f.obs : ""}` });
    }
    await addDoc(collection(db, "contagens"), { sala: salaAtual, itens: res, divergencias: res.filter((r) => r.diferenca).length, obs: f.obs, por: usuario.nome, em: serverTimestamp() });
    const n = res.filter((r) => r.diferenca).length;
    toast(n ? `Contagem salva com ${n} divergência(s) ajustada(s).` : "Contagem salva. Tudo bateu! ✅");
  }, "Salvar contagem");
}

/* ================= IMPORTAR LISTA DE PRODUTOS ================= */
function modalImportarProdutos() {
  abrirModal("Importar lista de produtos", `
    <p class="small">Cole um produto por linha (pode copiar direto do Excel):<br><b>Nome; Distribuidora; Medida; Marca; Ideal; Mínimo</b><br>
    Distribuidora: ${DISTRIBUIDORAS.map((d) => d.replace("Distribuidora ", "")).join(", ")}. Medida: ${MEDIDAS.join(", ")}.<br>Só o nome é obrigatório. As fotos você coloca depois em cada produto (botão "Buscar foto no Google").</p>
    <textarea name="txt" rows="12" placeholder="Cateter Nº 22 (Azul); hospitalar; Unidade; BD Insyte; 50; 20&#10;Seringa 1 ml; hospitalar; Unidade; ; 200; 50"></textarea>`,
  async (f) => {
    const linhas = f.txt.split("\n").map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((a) => a[0]);
    if (!linhas.length) throw new Error("Nada para importar.");
    const acha = (lista, t, def) => lista.find((x) => x.toLowerCase().includes((t || "").toLowerCase()) && t) || def;
    await carregarProdutos(); let n = 0, dup = 0;
    for (const [nome, dist, med, marca, ideal, minimo] of linhas) {
      if (produtos.some((p) => p.nome.toLowerCase() === nome.toLowerCase())) { dup++; continue; }
      await addDoc(collection(db, "produtos"), { nome, categoria: acha(DISTRIBUIDORAS, dist, DISTRIBUIDORAS[0]), medida: acha(MEDIDAS, med, "Unidade"), marca: marca || "", tipo: "estoque",
        ideal: Number(ideal) || 0, minimo: Number(minimo) || 0, lotesEstoque: [], lotesLimbo: [], fotoUrl: "", naoComprar: false, criadoEm: serverTimestamp() });
      n++;
    }
    toast(`${n} produto(s) importado(s)${dup ? `, ${dup} já existiam` : ""}.`);
  }, "Importar");
}

/* ================= IA (Gemini) PARA LER QUANTIDADES DA NOTA ================= */
async function interpretarComIA(itens) {
  const prompt = `Você é estoquista de uma clínica veterinária no Brasil. Para cada item de nota fiscal abaixo, descubra quantas UNIDADES individuais vêm em cada unidade comercial vendida.
Exemplos: "SERINGA 1ML CX C/100" vendida em CX -> fator 100, unidade "unidades". "LUVA PROC M CX 100UN" -> fator 100. "SORO FISIOL 500ML" vendido em UN -> fator 1, unidade "frascos". "AGULHA 25X7 C/100" em CX -> 100.
Se não houver indicação de quantidade por embalagem, use fator 1. Sugira também um nome curto e claro em português para o produto.
Responda APENAS um JSON: [{"i": índice, "fator": número, "unidade": "unidades|frascos|ampolas|...", "nome": "nome sugerido", "explicacao": "frase curta"}]
Itens: ${JSON.stringify(itens.map((it) => ({ i: it.i, descricao: it.nome, unidadeComercial: it.unid, quantidade: it.qtd })))}`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0 } }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.status);
  return JSON.parse(j.candidates[0].content.parts[0].text);
}

/* ================= ORÇAMENTOS ================= */
// servico: { nome, categoria, especie: "Ambas"|"Canina"|"Felina", porPeso, faixas: [{ de, ate, precos: { PARTICULAR: 300, PETLOVE: 120, ... } }] }
const numBR = (v) => (v === "" || v == null ? null : Number(String(v).includes(",") ? String(v).replace(/\./g, "").replace(",", ".") : v));
async function carregarServicos() { return (await getDocs(query(collection(db, "servicos"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.ativo !== false); }
function faixaDe(sv, peso) {
  if (!sv.porPeso) return sv.faixas?.[0];
  return (sv.faixas || []).find((f) => peso >= Number(f.de) && peso <= Number(f.ate)) || (peso > 0 ? (sv.faixas || []).find((f) => peso <= Number(f.ate)) : null); // tolera o "buraco" entre 5 e 5,1 kg
}
// Regra: preço da tabela escolhida; se o plano não cobre (sem preço), cobra PARTICULAR e marca "por fora".
function precoServico(sv, tabela, peso) {
  const f = faixaDe(sv, peso);
  if (!f) return { valor: null, aviso: `sem faixa para ${peso} kg` };
  const v = f.precos?.[tabela];
  if (v != null && v !== "") return { valor: Number(v), fonte: tabela, faixa: f };
  const p = f.precos?.PARTICULAR;
  if (tabela !== "PARTICULAR" && p != null && p !== "") return { valor: Number(p), fonte: "PARTICULAR", fora: true, faixa: f };
  return { valor: null, aviso: "sem preço" };
}
const faixaTxt = (sv, f) => (sv.porPeso && f ? `${String(f.de).replace(".", ",")}–${String(f.ate).replace(".", ",")} kg` : "");
const especieOk = (sv, esp) => !sv.especie || sv.especie === "Ambas" || !esp || sv.especie === esp;

/* ---------- Tabela de serviços ---------- */
async function telaServicos(v) {
  const svs = await carregarServicos();
  let busca = "";
  v.innerHTML = `<div class="barra"><h2>Tabela de serviços e preços</h2><input id="sB" placeholder="Buscar serviço…">
    ${isMaster() ? `<button class="btn" id="sImp">Importar planilha</button><button class="btn primary" id="sNovo">+ Novo serviço</button>` : ""}</div>
  <p class="muted small">Cada serviço pode ter preço único ou <b>faixas de peso</b>, e um preço por tabela (${TABELAS_PRECO.join(", ")}). <b>Preço em branco numa tabela de plano = o plano não cobre</b>, e o orçamento cobra esse item como particular, avisando que é "por fora".</p>
  <div class="tabela-wrap"><table><thead><tr><th>Serviço</th><th>Categoria</th><th>Espécie</th><th>Faixa</th>${TABELAS_PRECO.map((t) => `<th>${t}</th>`).join("")}<th></th></tr></thead><tbody id="sTb"></tbody></table></div>`;
  const desenhar = () => {
    $("#sTb").innerHTML = svs.filter((s) => !busca || s.nome.toLowerCase().includes(busca)).flatMap((sv) => (sv.faixas || [{}]).map((f, i) => `<tr>
      ${i === 0 ? `<td rowspan="${sv.faixas?.length || 1}"><b>${esc(sv.nome)}</b></td><td rowspan="${sv.faixas?.length || 1}">${esc(sv.categoria || "")}</td><td rowspan="${sv.faixas?.length || 1}">${esc(sv.especie || "Ambas")}</td>` : ""}
      <td class="small">${sv.porPeso ? faixaTxt(sv, f) : "único"}</td>
      ${TABELAS_PRECO.map((t) => `<td>${f.precos?.[t] != null && f.precos[t] !== "" ? brl(f.precos[t]) : `<span class="muted small">${t === "PARTICULAR" ? "—" : "não cobre"}</span>`}</td>`).join("")}
      ${i === 0 ? `<td rowspan="${sv.faixas?.length || 1}">${isMaster() ? `<button class="btn small" data-e="${sv.id}">Editar</button>` : ""}</td>` : ""}</tr>`)).join("") || `<tr><td colspan="${5 + TABELAS_PRECO.length}" class="muted">Nenhum serviço. Importe sua planilha de preços.</td></tr>`;
  };
  desenhar();
  $("#sB").oninput = (e) => { busca = e.target.value.toLowerCase(); desenhar(); };
  $("#sNovo") && ($("#sNovo").onclick = () => modalServico());
  $("#sImp") && ($("#sImp").onclick = modalImportarServicos);
  $("#sTb").onclick = (e) => { const b = e.target.closest("[data-e]"); if (b) modalServico(svs.find((s) => s.id === b.dataset.e)); };
}

function modalServico(sv = { faixas: [{ de: 0, ate: 999, precos: {} }] }) {
  let faixas = (sv.faixas || []).map((f) => ({ ...f, precos: { ...f.precos } }));
  abrirModal(sv.id ? "Editar serviço" : "Novo serviço", `
    <label>Nome do serviço<input name="nome" required value="${esc(sv.nome)}" placeholder="Ex.: OSH (castração fêmea)"></label>
    <div class="duas"><label>Categoria<select name="categoria">${opts(CATEGORIAS_SERVICO, sv.categoria)}</select></label><label>Espécie<select name="especie">${opts(["Ambas", "Canina", "Felina"], sv.especie)}</select></label></div>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="porPeso" id="svPeso" ${sv.porPeso ? "checked" : ""}> Preço varia conforme o peso</label>
    <div id="svFx"></div><button type="button" class="btn small" id="svAdd">+ Faixa de peso</button>
    <label>Situação<select name="ativo"><option value="1">Ativo</option><option value="0" ${sv.ativo === false ? "selected" : ""}>Inativo</option></select></label>`,
  async (f) => {
    ler(); const d = { nome: f.nome.trim(), categoria: f.categoria, especie: f.especie, porPeso: !!f.porPeso, ativo: f.ativo === "1",
      faixas: (f.porPeso ? faixas : faixas.slice(0, 1).map((x) => ({ ...x, de: 0, ate: 999 }))).sort((a, b) => a.de - b.de) };
    sv.id ? await updateDoc(doc(db, "servicos", sv.id), d) : await addDoc(collection(db, "servicos"), d); toast("Serviço salvo.");
  });
  function ler() { $("#svFx").querySelectorAll("[data-i]").forEach((r) => { const x = faixas[r.dataset.i]; x.de = numBR(r.querySelector(".fde")?.value) ?? 0; x.ate = numBR(r.querySelector(".fate")?.value) ?? 999;
    TABELAS_PRECO.forEach((t) => { const val = r.querySelector(`[data-t="${t}"]`).value; x.precos[t] = val === "" ? "" : numBR(val); }); }); }
  function desenhar() {
    const pp = $("#svPeso").checked; const lista = pp ? faixas : faixas.slice(0, 1);
    $("#svFx").innerHTML = `<table><thead><tr>${pp ? "<th>De (kg)</th><th>Até (kg)</th>" : ""}${TABELAS_PRECO.map((t) => `<th class="small">${t}</th>`).join("")}${pp ? "<th></th>" : ""}</tr></thead><tbody>
      ${lista.map((x, i) => `<tr data-i="${i}">${pp ? `<td><input class="fde" value="${x.de ?? ""}" style="width:60px"></td><td><input class="fate" value="${x.ate ?? ""}" style="width:60px"></td>` : ""}
        ${TABELAS_PRECO.map((t) => `<td><input data-t="${t}" value="${x.precos?.[t] ?? ""}" style="width:72px" placeholder="${t === "PARTICULAR" ? "R$" : "não cobre"}"></td>`).join("")}
        ${pp ? `<td><button type="button" class="btn small danger" data-rm="${i}">✕</button></td>` : ""}</tr>`).join("")}</tbody></table>`;
    $("#svFx").querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { ler(); faixas.splice(b.dataset.rm, 1); desenhar(); }));
    $("#svAdd").classList.toggle("hidden", !pp);
  }
  $("#svPeso").onchange = () => { ler(); desenhar(); };
  $("#svAdd").onclick = () => { ler(); const ult = faixas[faixas.length - 1]; faixas.push({ de: ult ? Number(ult.ate) + 0.1 : 0, ate: "", precos: {} }); desenhar(); };
  desenhar();
}

function modalImportarServicos() {
  abrirModal("Importar tabela de serviços", `
    <p class="small">Envie uma planilha (.xlsx/.csv) ou cole do Excel com as colunas:<br>
    <b>Serviço · Categoria · Espécie · Peso de · Peso até · ${TABELAS_PRECO.join(" · ")}</b><br>
    Uma linha por faixa de peso (repita o nome do serviço). Sem peso: deixe "Peso de/até" em branco. Preço em branco num plano = não coberto.</p>
    <input type="file" id="svArq" accept=".xlsx,.xls,.csv"><p class="small muted">…ou cole aqui (colunas separadas por TAB ou ;):</p>
    <textarea name="txt" rows="8" placeholder="OSH (castração fêmea)\tCirurgia\tCanina\t0\t10\t900\t450\t300"></textarea>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="substituir"> Apagar a tabela atual antes de importar</label>`,
  async (f) => {
    let linhas = [];
    const arq = $("#svArq").files[0];
    if (arq) { await carregarXLSX(); const wb = XLSX.read(await arq.arrayBuffer(), { type: "array" }); linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" }); }
    else linhas = f.txt.split("\n").map((l) => l.split(/\t|;/));
    linhas = linhas.filter((l) => String(l[0] || "").trim() && !/^servi/i.test(norm(l[0])));
    if (!linhas.length) throw new Error("Nada para importar.");
    const grupos = {};
    for (const l of linhas) {
      const [nome, cat, esp, de, ate, ...pr] = l.map((c) => String(c ?? "").trim());
      const g = (grupos[norm(nome)] ??= { nome, categoria: CATEGORIAS_SERVICO.find((c) => norm(c) === norm(cat)) || cat || "Outros", especie: /fel|gat/i.test(esp) ? "Felina" : /can|cão|cao|cach/i.test(esp) ? "Canina" : "Ambas", faixas: [], ativo: true });
      const precos = {}; TABELAS_PRECO.forEach((t, i) => (precos[t] = pr[i] === "" || pr[i] == null ? "" : numBR(pr[i])));
      g.faixas.push({ de: de === "" ? 0 : numBR(de), ate: ate === "" ? 999 : numBR(ate), precos });
    }
    if (f.substituir) for (const d of (await getDocs(collection(db, "servicos"))).docs) await deleteDoc(d.ref);
    for (const g of Object.values(grupos)) { g.porPeso = g.faixas.length > 1 || g.faixas[0].ate < 999; g.faixas.sort((a, b) => a.de - b.de); await addDoc(collection(db, "servicos"), g); }
    toast(`${Object.keys(grupos).length} serviços importados.`);
  }, "Importar");
}

/* ---------- Pacotes (ex.: Castração) ---------- */
async function telaPacotes(v) {
  const [pcs, svsA, bancoP, docsM] = await Promise.all([getDocs(query(collection(db, "pacotes"), orderBy("nome"))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), carregarServicos(), BANCO.carregarBanco().catch(() => []), getDocs(collection(db, "modelosDoc")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => [])]), svs = [...svsA, ...BANCO.servicosDoBanco(bancoP)];
  const PLANOS = TABELAS_PRECO.filter((t) => !["PARTICULAR", "SOCIAL"].includes(t)), nomeSv = (id, it) => svs.find((s) => s.id === id)?.nome || (it?.nome ? "⚠ " + it.nome + " (ligar ao serviço)" : "(removido)");
  v.innerHTML = `<div class="barra"><h2>Pacotes de orçamento</h2><input id="pkB" placeholder="Buscar pacote…">${isMaster() ? `<button class="btn primary" id="pkNovo">+ Novo pacote</button><button class="btn" id="pkManual" title="Cria os procedimentos do manual da clínica (sem valores)">📖 Carregar procedimentos do manual</button><button class="btn" id="pkLigar" title="Liga ao banco de serviços os itens que ainda estão sem serviço">🔗 Ligar itens ao banco</button>` : ""}</div>
  <p class="muted small">Um <b>pacote</b> é o que um procedimento engloba (ex.: <i>Biópsia de fígado</i> = anestesia inalatória + internação cirúrgica + biópsia + laparotomia + histopatológico). No <b>Novo orçamento</b>, ao digitar o nome do procedimento ele aparece com 📦 e já traz tudo. Cada pacote também guarda: os <b>exames mínimos</b> (sangue e coração), <b>em quais planos fazemos</b>, os <b>TCLE/contratos</b> e o <b>roteiro de explicação</b>. Os serviços vêm do <a href="#banco-servicos">Banco de serviços VetPlus</a>.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Pacote</th><th>Engloba</th><th>Exames mínimos</th><th>Planos</th><th></th></tr></thead><tbody id="pkTb"></tbody></table></div>`;
  const des = (q = "") => { $("#pkTb").innerHTML = pcs.filter((p) => !q || norm(p.nome + " " + (p.termos || "")).includes(norm(q))).map((p) => `<tr><td><b>${esc(p.nome)}</b>${p.termos ? `<div class="small muted">${esc(p.termos)}</div>` : ""}</td><td class="small">${(p.itens || []).map((i) => `${i.qtd > 1 ? i.qtd + "× " : ""}${esc(nomeSv(i.servicoId, i))}${i.soPart ? " 🅿" : ""}${i.soPlano ? " ➕plano" : ""}`).join(" · ")}</td>
    <td class="small">${(p.examesMin || []).map((i) => esc(nomeSv(i.servicoId))).join(" · ") || "—"}</td><td class="small">${(p.planos || []).map(esc).join(", ") || "só particular"}</td>
    <td>${isMaster() ? `<button class="btn small" data-e="${p.id}">Editar</button><button class="btn small danger" data-x="${p.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nenhum pacote. Clique em “+ Novo pacote”.</td></tr>`;
    v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modal(pcs.find((p) => p.id === b.dataset.e))));
    v.querySelectorAll("[data-x]").forEach((b) => (b.onclick = async () => { if (confirm("Excluir pacote?")) { await deleteDoc(doc(db, "pacotes", b.dataset.x)); render(); } })); };
  const modal = (p = { itens: [], examesMin: [] }) => {
    const L = { itens: (p.itens || []).map((i) => ({ ...i })), examesMin: (p.examesMin || []).map((i) => ({ ...i })) };
    abrirModal(p.id ? "Editar pacote" : "Novo pacote", `<label>Nome do procedimento<input name="nome" required value="${esc(p.nome || "")}" placeholder="Ex.: Biópsia de fígado"></label>
      <label>Outros nomes para achar (opcional)<input name="termos" value="${esc(p.termos || "")}" placeholder="ex.: biópsia hepática, hepatopatia"></label>
      <h4 style="margin:8px 0 2px">O que engloba</h4><label>Adicionar serviço<input list="dlSv" id="pkAdd" placeholder="Digite o serviço…"></label><div id="pkIt"></div>
      <h4 style="margin:8px 0 2px">Exames mínimos (ex.: sangue e coração)</h4><label>Adicionar exame<input list="dlSv" id="pkAddM" placeholder="Digite o exame…"></label><div id="pkMi"></div>
      <datalist id="dlSv">${svs.map((s) => `<option value="${esc(s.nome)}">`).join("")}</datalist>
      <h4 style="margin:8px 0 2px">Fazemos pelo plano?</h4><div class="barra">${PLANOS.map((t) => `<label style="flex-direction:row;gap:4px;margin:0"><input type="checkbox" class="pkPl" value="${t}" ${(p.planos || []).includes(t) ? "checked" : ""}>${t}</label>`).join("") || "<span class='muted small'>Nenhum plano em TABELAS_PRECO.</span>"}</div>
      <h4 style="margin:8px 0 2px">TCLE e contratos deste procedimento</h4><div class="barra">${docsM.map((d) => `<label style="flex-direction:row;gap:4px;margin:0"><input type="checkbox" class="pkDoc" value="${d.id}" ${(p.docs || []).includes(d.id) ? "checked" : ""}>${esc(d.titulo)}</label>`).join("") || `<span class="muted small">Cadastre em “TCLE e contratos” primeiro.</span>`}</div>
      <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" name="soPac" ${p.soParticular ? "checked" : ""}> Este procedimento é <b>sempre particular</b> (não fazemos pelo plano, ex.: linfadenectomia)</label>
      <label>Roteiro de explicação (para falar ou gravar áudio)<textarea name="roteiro" rows="5" placeholder="Como explicar este procedimento ao tutor…">${esc(p.roteiro || "")}</textarea></label>`,
    async (f) => { if (!L.itens.length) throw new Error("Adicione os serviços que o procedimento engloba."); const d = { nome: f.nome.trim(), termos: (f.termos || "").trim(), itens: L.itens, examesMin: L.examesMin, planos: [...v.ownerDocument.querySelectorAll(".pkPl:checked")].map((c) => c.value), docs: [...v.ownerDocument.querySelectorAll(".pkDoc:checked")].map((c) => c.value), docsManual: p.docsManual || [], soParticular: !!f.soPac, roteiro: f.roteiro || "" };
      p.id ? await updateDoc(doc(db, "pacotes", p.id), d) : await addDoc(collection(db, "pacotes"), d); toast("Pacote salvo."); render(); });
    const lista = (chave, alvo) => { $(alvo).innerHTML = `<table>${L[chave].map((i, k) => `<tr><td>${esc(nomeSv(i.servicoId, i))}</td><td><input type="number" min="1" value="${i.qtd || 1}" data-q="${k}" style="width:60px"></td>${chave === "itens" ? `<td class="small"><label style="flex-direction:row;gap:3px;margin:0" title="Nunca pelo plano: cobrar como particular"><input type="checkbox" data-sp="${k}" ${i.soPart ? "checked" : ""}>só particular</label> <label style="flex-direction:row;gap:3px;margin:0" title="Só entra quando o paciente é de plano (itens extras para ter o mesmo alcance do particular)"><input type="checkbox" data-pl="${k}" ${i.soPlano ? "checked" : ""}>só no plano</label>${i.servicoId ? "" : ` <input list="dlSv" data-lg="${k}" placeholder="ligar ao serviço…" style="width:170px">`}</td>` : ""}<td><button type="button" class="btn small danger" data-r="${k}">✕</button></td></tr>`).join("")}</table>`;
      $(alvo).querySelectorAll("[data-sp]").forEach((x) => (x.onchange = () => (L[chave][x.dataset.sp].soPart = x.checked)));
      $(alvo).querySelectorAll("[data-pl]").forEach((x) => (x.onchange = () => (L[chave][x.dataset.pl].soPlano = x.checked)));
      $(alvo).querySelectorAll("[data-lg]").forEach((x) => (x.onchange = () => { const s = svs.find((s) => s.nome === x.value); if (s) { L[chave][x.dataset.lg].servicoId = s.id; lista(chave, alvo); } }));
      $(alvo).querySelectorAll("[data-q]").forEach((x) => (x.onchange = () => (L[chave][x.dataset.q].qtd = Number(x.value) || 1)));
      $(alvo).querySelectorAll("[data-r]").forEach((x) => (x.onclick = () => { L[chave].splice(x.dataset.r, 1); lista(chave, alvo); })); };
    [["#pkAdd", "itens", "#pkIt"], ["#pkAddM", "examesMin", "#pkMi"]].forEach(([inp, chave, alvo]) => { $(inp).onchange = (e) => { const s = svs.find((s) => s.nome === e.target.value); if (s) { L[chave].push({ servicoId: s.id, qtd: 1 }); e.target.value = ""; lista(chave, alvo); } }; lista(chave, alvo); });
  };
  const acharSv = (nome) => { const n = norm(nome); if (!n) return null; const ok = (s) => !/\s[–-]\s*dra?\./i.test(s.nome); const curto = (l) => l.sort((x, y) => x.nome.length - y.nome.length)[0] || null;
    return svs.find((s) => norm(s.nome) === n) || curto(svs.filter((s) => ok(s) && norm(s.nome).startsWith(n))) || curto(svs.filter((s) => ok(s) && norm(s.nome).includes(n))); };
  $("#pkManual") && ($("#pkManual").onclick = async () => { if (!confirm(`Criar os ${PROCEDIMENTOS_MANUAL.length} procedimentos do manual que ainda não existem? Os valores NÃO vêm do manual: vêm do banco de serviços (importe a planilha antes, senão os itens ficam sem serviço ligado).`)) return;
    const ja = new Set(pcs.map((p) => norm(p.nome))); let n = 0, lig = 0, sem = 0;
    for (const m of PROCEDIMENTOS_MANUAL) { if (ja.has(norm(m.nome))) continue;
      const itens = m.itens.map((i) => { const s = acharSv(i.nome); s ? lig++ : sem++; return { servicoId: s?.id || "", nome: i.nome, qtd: i.qtd || 1, ...(i.adic ? { adic: true } : {}), ...(i.obs ? { obs: i.obs } : {}), ...(i.verificar ? { verificar: true } : {}), ...(m.soParticular ? { soPart: true } : {}) }; });
      await addDoc(collection(db, "pacotes"), { nome: m.nome, termos: m.termos || "", itens, examesMin: [], planos: [], docs: [], docsManual: m.docs || [], roteiro: "", soParticular: !!m.soParticular, origem: "manual", criadoEm: serverTimestamp() }); n++; }
    toast(`${n} procedimentos criados · ${lig} itens ligados ao banco · ${sem} sem serviço (ligue em Editar ou use 🔗).`); render(); });
  $("#pkLigar") && ($("#pkLigar").onclick = async () => { let n = 0;
    for (const p of pcs) { let mudou = false; const itens = (p.itens || []).map((i) => { if (i.servicoId) return i; const s = acharSv(i.nome); if (s) { mudou = true; n++; return { ...i, servicoId: s.id }; } return i; }); if (mudou) await updateDoc(doc(db, "pacotes", p.id), { itens }); }
    toast(`${n} itens ligados ao banco de serviços.`); render(); });
  des(); $("#pkB").oninput = (e) => des(e.target.value);
  $("#pkNovo") && ($("#pkNovo").onclick = () => modal());
}

/* ---------- Novo orçamento ---------- */
let orcRascunho = null;
async function telaOrcamento(v) {
  const [svsAntigos, pcs, profsO, banco, docsM] = await Promise.all([carregarServicos(), getDocs(collection(db, "pacotes")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), carregarProfissionais(), BANCO.carregarBanco().catch(() => []), getDocs(collection(db, "modelosDoc")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => [])]);
  const svsBanco = BANCO.servicosDoBanco(banco), svs = [...svsAntigos, ...svsBanco], imgTabO = BANCO.imagemDoBanco(banco, IMAGEM_TABELA);
  const nomesProfO = [...new Set([...EXECUTORES_IMAGEM, ...imgTabO.map((t) => t.profissional), ...profsO.map((p) => p.nome)])].filter(Boolean);
  if (!svs.length) return (v.innerHTML = `<p>Importe o <a href="#banco-servicos">Banco de serviços VetPlus</a> primeiro.</p>`);
  const o = orcRascunho || (orcRascunho = { pet: "", tutor: "", telefone: "", especie: "Canina", raca: "", idade: "", peso: "", titulo: "", tabelas: ["PARTICULAR"], itens: [], desconto: "", obs: "" });
  v.innerHTML = `<div class="barra"><h2>Novo orçamento</h2><button class="btn" id="oLimpar">Limpar</button></div>
  <div class="grid" style="grid-template-columns:1fr 1.4fr;align-items:start">
  <div class="card">
    <div class="duas"><label>Nome e sobrenome do pet<input id="oPet" value="${esc(o.pet)}"></label><label>Nome e sobrenome do tutor<input id="oTutor" value="${esc(o.tutor)}"></label></div>
    <div class="duas"><label>Telefone do tutor<input id="oTel" value="${esc(o.telefone)}"></label><label>Espécie<select id="oEsp">${opts(["Canina", "Felina", "Outra"], o.especie)}</select></label></div>
    <div class="duas"><label>Raça<input id="oRaca" value="${esc(o.raca)}"></label><label>Idade<input id="oIdade" value="${esc(o.idade)}"></label></div>
    <label>Peso (kg) — define as faixas de preço<input id="oPeso" value="${esc(o.peso)}" placeholder="Ex.: 12,5" style="font-size:1.1rem;font-weight:700"></label>
    <label>Pacote<select id="oPac"><option value="">— escolher pacote —</option>${pcs.map((p) => `<option value="${p.id}" ${p.id === o.pacoteId ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></label><div id="oPacBox"></div>
    <p class="small"><b>Tabela(s) de preço</b> — marque mais de uma para um <b>orçamento comparativo</b>:</p>
    <div class="barra">${TABELAS_PRECO.map((t) => `<label style="flex-direction:row;gap:4px;margin:0"><input type="checkbox" class="oTab" value="${t}" ${o.tabelas.includes(t) ? "checked" : ""}>${t}</label>`).join("")}</div>
    <label>Nome do orçamento<input id="oTit" value="${esc(o.titulo)}" placeholder="Ex.: Orçamento de castração — plano Petlove"></label>
    <label>Procedimento ou serviço (digite: os pacotes aparecem com 📦 e já trazem tudo que engloba)<input list="dlSv2" id="oAdd" placeholder="Ex.: ultrassom gestacional, castração…"></label><datalist id="dlSv2">${pcs.map((p) => `<option value="📦 ${esc(p.nome)}" label="${esc(p.termos || "pacote")}">`).join("")}${svs.map((s) => `<option value="${esc(s.nome)}">`).join("")}</datalist>
    <div class="duas"><label>Desconto (R$)<input id="oDesc" value="${esc(o.desconto)}"></label><label>Observações no PDF<input id="oObs" value="${esc(o.obs)}"></label></div>
  </div>
  <div><div id="oPrev"></div>
    <div class="acoes"><button class="btn primary" id="oGerar">💾 Salvar e gerar PDF</button></div></div></div>`;
  const ids = { pet: "#oPet", tutor: "#oTutor", telefone: "#oTel", especie: "#oEsp", raca: "#oRaca", idade: "#oIdade", peso: "#oPeso", titulo: "#oTit", desconto: "#oDesc", obs: "#oObs" };
  const sync = () => { Object.entries(ids).forEach(([k, s]) => (o[k] = $(s).value)); o.tabelas = [...v.querySelectorAll(".oTab:checked")].map((c) => c.value);
    if (!o.titulo || o._autoTit) { const pac = pcs.find((p) => p.id === o.pacoteId); o.titulo = pac ? `Orçamento de ${pac.nome.toLowerCase()} — ${o.tabelas.length > 1 ? "comparativo " + o.tabelas.join(" × ") : o.tabelas[0] === "PARTICULAR" ? "particular" : o.tabelas[0] === "SOCIAL" ? "social" : "plano " + o.tabelas[0]}` : o.titulo; o._autoTit = !!pac; $("#oTit").value = o.titulo; } };
  const calc = () => calcularOrcamento(o, svs);
  const prev = () => {
    sync(); const r = calc(); const comp = o.tabelas.length > 1;
    $("#oPrev").innerHTML = `<div class="card"><h3 style="margin-top:0">${esc(o.titulo || "Orçamento")}</h3>
      ${!numBR(o.peso) ? `<p class="erro">Informe o peso para calcular as faixas.</p>` : ""}
      <datalist id="dlProfO">${nomesProfO.map((n) => `<option value="${esc(n)}">`).join("")}</datalist><table><thead><tr><th>Serviço</th><th>Qtd</th><th>Médico / prestador</th>${o.tabelas.map((t) => `<th>${t}</th>`).join("")}<th></th></tr></thead><tbody>
      ${r.linhas.map((l, k) => `<tr><td>${esc(l.nome)}${l.faixa ? `<div class="muted small">${l.faixa}</div>` : ""}${l.ignorado ? `<div class="small" style="color:var(--amarelo)">não se aplica a ${esc(o.especie)}</div>` : ""}</td>
        <td><input type="number" min="1" value="${l.qtd}" data-q="${k}" style="width:55px"></td>
        <td><input data-p="${k}" list="dlProfO" value="${esc(l.prof)}" placeholder="médico / prestador" style="width:150px"></td>
        ${o.tabelas.map((t) => { const c = l.col[t]; return `<td>${c.valor == null ? `<span class="erro small">${c.aviso || "—"}</span>` : brl(c.valor * l.qtd)}${c.fora ? `<div class="tag alerta" title="Não coberto pelo plano">por fora · particular</div>` : ""}</td>`; }).join("")}
        <td><button class="btn small danger" data-r="${k}">✕</button></td></tr>`).join("") || `<tr><td colspan="${4 + o.tabelas.length}" class="muted">Escolha um pacote ou adicione serviços.</td></tr>`}
      </tbody><tfoot>
        ${o.tabelas.some((t) => r.tot[t].fora) ? `<tr><td colspan="2" class="small">· coberto pelo plano / tabela<br>· por fora (particular)</td>${o.tabelas.map((t) => `<td class="small">${brl(r.tot[t].plano)}<br>${brl(r.tot[t].fora)}</td>`).join("")}<td></td></tr>` : ""}
        ${numBR(o.desconto) ? `<tr><td colspan="2">Desconto</td>${o.tabelas.map(() => `<td>- ${brl(numBR(o.desconto))}</td>`).join("")}<td></td></tr>` : ""}
        <tr><td colspan="2"><b>TOTAL</b></td>${o.tabelas.map((t) => `<td><b style="font-size:1.1rem">${brl(r.tot[t].total)}</b></td>`).join("")}<td></td></tr>
        ${comp ? `<tr><td colspan="2" class="small">Mais em conta</td>${o.tabelas.map((t) => `<td>${t === r.melhor ? `<span class="tag ok">✓ melhor opção</span>` : `<span class="small muted">+ ${brl(r.tot[t].total - r.tot[r.melhor].total)}</span>`}</td>`).join("")}<td></td></tr>` : ""}
      </tfoot></table><p class="muted small">Válido por ${VALIDADE_ORCAMENTO_DIAS} dias · até ${fmtData(addDias(VALIDADE_ORCAMENTO_DIAS))}</p></div>`;
    $("#oPrev").querySelectorAll("[data-q]").forEach((x) => (x.onchange = () => { o.itens[x.dataset.q].qtd = Number(x.value) || 1; prev(); }));
    $("#oPrev").querySelectorAll("[data-p]").forEach((x) => (x.onchange = () => { o.itens[x.dataset.p].prof = x.value.trim(); }));
    $("#oPrev").querySelectorAll("[data-r]").forEach((x) => (x.onclick = () => { o.itens.splice(x.dataset.r, 1); prev(); }));
  };
  v.querySelectorAll("input,select").forEach((el) => el.id !== "oAdd" && el.id !== "oPac" && el.addEventListener("change", prev));
  $("#oTit").addEventListener("input", () => (o._autoTit = false));
  const PLANOS_O = TABELAS_PRECO.filter((t) => !["PARTICULAR", "SOCIAL"].includes(t)), pacAtual = () => pcs.find((p) => p.id === o.pacoteId);
  const ajustaPlano = () => { const p = pacAtual(), pl = o.atend === "Plano"; o.tabelas = pl && o.planoSel ? [o.planoSel] : ["PARTICULAR"]; o.planoCobre = pl && o.planoSel && !p?.soParticular && (p?.planos || []).includes(o.planoSel) ? [o.planoSel] : []; v.querySelectorAll(".oTab").forEach((c) => (c.checked = o.tabelas.includes(c.value))); };
  const aplicaMin = () => { const p = pacAtual(); o.itens = o.itens.filter((i) => !i.min); if (p && o.incMin) o.itens.push(...(p.examesMin || []).map((i) => ({ ...i, min: true }))); };
  const montaItens = () => { const p = pacAtual(), pl = o.atend === "Plano"; const man = (o.itens || []).filter((i) => i.manual);
    const base = p ? (p.itens || []).filter((i) => i.servicoId && !(i.soPlano && !pl)).map((i) => ({ servicoId: i.servicoId, qtd: i.qtd || 1, soPart: !!(i.soPart || p.soParticular), adic: !!i.adic, pac: true })) : [];
    o.itens = [...base, ...man];
    if (o.addAnest) { const sv = svs.find((s) => norm(s.nome) === "ADICIONAL DE ANESTESIA") || svs.filter((s) => norm(s.nome).startsWith("ADICIONAL DE ANESTESIA") && !norm(s.nome).includes("PLANTAO"))[0]; if (sv) o.itens.push({ servicoId: sv.id, qtd: 1, ext: true, soPart: true }); else toast("Não achei \"Adicional de anestesia\" no banco de serviços."); }
    aplicaMin(); };
  const msgCliente = () => { sync(); const r = calc(), p = pacAtual(), pl = o.atend === "Plano", t = o.tabelas[0], T = r.tot[t] || { fora: 0, total: 0 };
    const lin = r.linhas.filter((l) => !l.ignorado).map((l) => `• ${l.qtd > 1 ? l.qtd + "× " : ""}${l.nome}${pl && l.col[t]?.fora ? " (particular)" : ""}`).join("\n");
    const reg = (REGRAS_RECEBIMENTO[pl ? "plano" : "particular"] || []).map((x) => "• " + x).join("\n") + (T.total ? "\n• " + textoPagamento(T.total, pl ? "conv" : "part") : "");
    return `Olá, ${o.tutor || "tutor(a)"}! Segue o orçamento do(a) ${o.pet || "pet"}${p ? " — " + p.nome : ""} (${pl ? "Plano " + (o.planoSel || "") : "Particular"}).\n\n*O que está incluso:*\n${lin}\n\n*Valor:* ${brl(T.total)}${pl && T.fora ? ` (sendo ${brl(T.fora)} particular, por fora do plano)` : ""}\n\n*Forma de recebimento:*\n${reg}${p?.roteiro ? "\n\n" + p.roteiro : ""}\n\nOrçamento válido por ${VALIDADE_ORCAMENTO_DIAS} dias.`; };
  const roteiroPag = async () => { try { const s = await getDoc(doc(db, "taxasPagamento", "_roteiro")); return s.exists() ? s.data().texto || "" : ""; } catch { return ""; } };
  const copiar = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast(msg); } catch { prompt("Copie:", t); } };
  const painelPac = () => { const p = pacAtual(), bx = $("#oPacBox"); if (!p) return (bx.innerHTML = ""); const pl = o.atend === "Plano", aceita = pl && !p.soParticular && (p.planos || []).includes(o.planoSel);
    bx.innerHTML = `<div class="card" style="padding:8px 12px;margin:6px 0;border-left:4px solid #1565c0"><b>📦 ${esc(p.nome)}</b>${p.termos ? `<div class="small muted">Também chamado de: ${esc(p.termos)}</div>` : ""}<div class="small" style="margin-top:3px">Engloba (${pl ? "pelo plano" : "particular"}): ${(p.itens || []).filter((i) => !(i.soPlano && !pl)).map((i) => `${i.qtd > 1 ? i.qtd + "× " : ""}${i.servicoId ? esc(svs.find((s) => s.id === i.servicoId)?.nome || "(removido)") : `<span class="erro">⚠ ${esc(i.nome || "?")} (sem serviço no banco: não entra no valor)</span>`}${pl && (i.soPart || p.soParticular) ? " <b>(particular)</b>" : ""}${i.adic ? " <i>(adicional por peça)</i>" : ""}${i.verificar ? ` <i>(verificar ${esc(i.obs || "")})</i>` : ""}`).join(" + ")}</div>
      <div class="barra" style="margin:6px 0"><label style="flex-direction:row;gap:4px;margin:0"><input type="radio" name="oAt" value="Particular" ${!pl ? "checked" : ""}> Particular</label><label style="flex-direction:row;gap:4px;margin:0"><input type="radio" name="oAt" value="Plano" ${pl ? "checked" : ""}> Plano de saúde</label>
        ${pl ? `<select id="oPl"><option value="">— qual plano? —</option>${PLANOS_O.map((t) => `<option ${t === o.planoSel ? "selected" : ""}>${t}</option>`).join("")}</select>` : ""}</div>
      ${pl && p.soParticular ? `<div class="small erro">⚠ Este procedimento é sempre particular: não fazemos pelo plano.</div>` : ""}${pl && o.planoSel && !p.soParticular ? (aceita ? `<div class="small" style="color:#0b6b3a">✔ Fazemos este procedimento pelo plano ${esc(o.planoSel)}.</div>` : `<div class="small erro">⚠ Este procedimento não está marcado como feito pelo plano ${esc(o.planoSel)}: será cobrado como particular (por fora).</div>`) : ""}
      ${(p.examesMin || []).length ? `<label style="flex-direction:row;gap:6px;align-items:center;margin:4px 0"><input type="checkbox" id="oMin" ${o.incMin ? "checked" : ""}> Incluir exames mínimos: <span class="small">${p.examesMin.map((i) => esc(svs.find((s) => s.id === i.servicoId)?.nome || "?")).join(", ")}</span></label>` : ""}
      <label style="flex-direction:row;gap:6px;align-items:center;margin:4px 0"><input type="checkbox" id="oAn" ${o.addAnest ? "checked" : ""}> Mais de um procedimento cirúrgico no mesmo dia → incluir <b>adicional de anestesia</b> (sempre particular, por fora)</label>
      <details class="regras" open><summary>💵 Forma de recebimento — ${pl ? "Plano de saúde" : "Particular"}</summary><ul>${(REGRAS_RECEBIMENTO[pl ? "plano" : "particular"] || []).map((x) => `<li>${esc(x)}</li>`).join("")}${(o.itens || []).some((i) => i.adic) ? `<li>${esc(REGRAS_RECEBIMENTO.histo)}</li>` : ""}</ul></details>
      ${(p.docsManual || []).length ? `<div class="small muted">Documentos citados no manual: ${p.docsManual.map(esc).join("; ")}</div>` : ""}
      <div class="barra" style="margin:4px 0">${(p.docs || []).map((id) => docsM.find((d) => d.id === id)).filter(Boolean).map((d) => `<span class="tag alerta" title="O texto do documento fica fora do sistema">📄 Exige: ${esc(d.titulo)} · assinar o documento da clínica</span> `).join("")}
        <button type="button" class="btn small" id="oMsg">📲 Mensagem para o cliente</button><button type="button" class="btn small" id="oRot">🗣 Roteiro de explicação</button><button type="button" class="btn small" id="oRotPg">💳 Roteiro: formas de pagamento</button><button type="button" class="btn small" id="oMaq">🧮 Como receber (maquininha)</button></div></div>`;
    bx.querySelectorAll("[name=oAt]").forEach((r) => (r.onchange = () => { o.atend = r.value; if (r.value === "Particular") o.planoSel = ""; ajustaPlano(); montaItens(); painelPac(); prev(); }));
    $("#oPl") && ($("#oPl").onchange = (e) => { o.planoSel = e.target.value; ajustaPlano(); montaItens(); painelPac(); prev(); });
    $("#oAn").onchange = (e) => { o.addAnest = e.target.checked; montaItens(); prev(); };
    $("#oMaq").onclick = () => { sync(); const r = calc(), t = o.tabelas[0], T = r.tot[t] || { total: 0 }; MAQUIN.abrirCalculadora(T.total, o.atend === "Plano" ? "conv" : "part"); };
    $("#oMsg").onclick = () => copiar(msgCliente(), "Mensagem copiada. Cole no WhatsApp do tutor.");
    $("#oMin") && ($("#oMin").onchange = (e) => { o.incMin = e.target.checked; aplicaMin(); prev(); });
    $("#oRot").onclick = () => (p.roteiro ? copiar(p.roteiro, "Roteiro copiado. Cole no WhatsApp ou leia para gravar o áudio.") : toast("Este pacote ainda não tem roteiro. Escreva em Orçamentos → Roteiros."));
    $("#oRotPg").onclick = async () => { const t = await roteiroPag(); t ? copiar(t, "Roteiro de pagamento copiado.") : toast("Escreva o roteiro em Orçamentos → Roteiros de explicação."); }; };
  const aplicaPacote = (p) => { o.pacoteId = p.id; o._autoTit = true; o.titulo = ""; if (o.incMin == null) o.incMin = true; o.atend ||= "Particular"; o.itens = []; o.addAnest = false; ajustaPlano(); montaItens(); painelPac(); prev(); };
  $("#oPac").onchange = (e) => { const p = pcs.find((p) => p.id === e.target.value); if (p) aplicaPacote(p); };
  $("#oAdd").onchange = (e) => { const pk = String(e.target.value).startsWith("📦 ") && pcs.find((p) => "📦 " + p.nome === e.target.value); if (pk) { aplicaPacote(pk); e.target.value = ""; return; } const s = svs.find((s) => s.nome === e.target.value); if (s) { o.itens.push({ servicoId: s.id, qtd: 1, prof: s.profBanco || "", manual: true }); e.target.value = ""; prev(); } };
  $("#oLimpar").onclick = () => { orcRascunho = null; render(); };
  $("#oGerar").onclick = async () => {
    sync(); const r = calc();
    if (!o.pet.trim() || !o.tutor.trim()) return toast("Informe o nome do pet e do tutor.");
    if (!numBR(o.peso)) return toast("Informe o peso.");
    if (!o.tabelas.length) return toast("Marque ao menos uma tabela.");
    if (!r.linhas.filter((l) => !l.ignorado).length) return toast("Adicione serviços.");
    if (r.linhas.some((l) => !l.ignorado && o.tabelas.some((t) => l.col[t].valor == null))) return toast("Há serviço sem preço/faixa para este peso. Ajuste a tabela de serviços.");
    const dados = { pet: o.pet.trim(), tutor: o.tutor.trim(), telefone: o.telefone, especie: o.especie, raca: o.raca, idade: o.idade, peso: numBR(o.peso), titulo: o.titulo || "Orçamento",
      tabelas: o.tabelas, atendimento: o.atend || "Particular", plano: o.planoSel || "", pacoteNome: pacAtual()?.nome || "", comparativo: o.tabelas.length > 1, desconto: numBR(o.desconto) || 0, obs: o.obs,
      linhas: r.linhas.filter((l) => !l.ignorado).map((l) => ({ nome: l.nome, categoria: l.categoria, profissional: l.prof || "", faixa: l.faixa, qtd: l.qtd, col: Object.fromEntries(o.tabelas.map((t) => [t, { unit: l.col[t].valor, total: l.col[t].valor * l.qtd, fora: !!l.col[t].fora }])) })),
      totais: r.tot, melhor: r.melhor, emitidoEm: hoje(), validoAte: addDias(VALIDADE_ORCAMENTO_DIAS), criadoPor: usuario.nome, criadoEm: serverTimestamp() };
    const s = await getDocs(collection(db, "orcamentos")); dados.numero = `${new Date().getFullYear()}-${String(s.size + 1).padStart(4, "0")}`;
    await addDoc(collection(db, "orcamentos"), dados);
    await gerarPdfOrcamento(dados); toast(`Orçamento ${dados.numero} salvo.`); orcRascunho = null; location.hash = "#orcamentos";
  };
  painelPac(); prev();
}

function calcularOrcamento(o, svs) {
  const peso = numBR(o.peso) || 0;
  const linhas = o.itens.map((i) => { const sv = svs.find((s) => s.id === i.servicoId); if (!sv) return null;
    const col = Object.fromEntries(o.tabelas.map((t) => [t, precoServico(sv, t, peso)]));
    if (i.soPart) o.tabelas.forEach((t) => { if (t !== "PARTICULAR") { const pp = precoServico(sv, "PARTICULAR", peso); col[t] = { ...pp, fora: true }; } }); // só particular: nunca pelo plano
    if (sv.doBanco && !i.soPart && o.planoCobre?.length) o.tabelas.forEach((t) => { if (o.planoCobre.includes(t) && col[t]?.fora) col[t] = { valor: col[t].valor, fonte: t, faixa: col[t].faixa }; });
    const f = faixaDe(sv, peso);
    return { nome: sv.nome, categoria: sv.categoria, prof: i.prof || "", qtd: i.qtd || 1, faixa: faixaTxt(sv, f), ignorado: !especieOk(sv, o.especie), col }; }).filter(Boolean);
  const tot = Object.fromEntries(o.tabelas.map((t) => { let plano = 0, fora = 0;
    linhas.filter((l) => !l.ignorado).forEach((l) => { const c = l.col[t]; if (c.valor == null) return; (c.fora ? (fora += c.valor * l.qtd) : (plano += c.valor * l.qtd)); });
    return [t, { plano, fora, total: Math.max(0, plano + fora - (numBR(o.desconto) || 0)) }]; }));
  const melhor = o.tabelas.slice().sort((a, b) => tot[a].total - tot[b].total)[0];
  return { linhas, tot, melhor };
}

/* ---------- PDF ---------- */
async function carregarJsPDF() {
  if (window.jspdf?.jsPDF?.API?.autoTable) return true;
  const load = (src) => new Promise((ok, err) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
  try { if (!window.jspdf) await load("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"); await load("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"); return true; }
  catch { return false; }
}
async function gerarPdfOrcamento(o) {
  const nomeArq = `Orcamento_${o.numero}_${o.pet.replace(/\s+/g, "_")}.pdf`;
  if (!(await carregarJsPDF())) return imprimirOrcamentoHtml(o); // sem internet p/ biblioteca: usa impressão (Salvar como PDF)
  const { jsPDF } = window.jspdf; const d = new jsPDF({ unit: "mm", format: "a4" });
  const azul = [21, 101, 192], W = 210;
  d.setFillColor(...azul); d.rect(0, 0, W, 26, "F"); d.setTextColor(255); d.setFontSize(16); d.setFont(undefined, "bold"); d.text(CLINICA.nome, 14, 12);
  d.setFontSize(9); d.setFont(undefined, "normal"); d.text(`${CLINICA.endereco} · ${CLINICA.telefone}`, 14, 19);
  d.setFontSize(10); d.text(`Orçamento nº ${o.numero}`, W - 14, 12, { align: "right" }); d.text(`Emitido em ${fmtData(o.emitidoEm)}`, W - 14, 19, { align: "right" });
  d.setTextColor(13, 60, 120); d.setFontSize(14); d.setFont(undefined, "bold"); d.text(o.titulo, 14, 36);
  d.setTextColor(40); d.setFontSize(10); d.setFont(undefined, "normal");
  d.autoTable({ startY: 40, theme: "plain", styles: { fontSize: 10, cellPadding: 1.2 }, body: [
    [`Pet: ${o.pet}`, `Tutor: ${o.tutor}${o.telefone ? " · " + o.telefone : ""}`],
    [`Espécie: ${o.especie}${o.raca ? " · Raça: " + o.raca : ""}`, `Idade: ${o.idade || "—"} · Peso: ${String(o.peso).replace(".", ",")} kg`]] });
  const comp = o.tabelas.length > 1;
  const head = [["Serviço", "Qtd", ...o.tabelas.map((t) => (comp ? t : "Valor"))]];
  const body = o.linhas.map((l) => [l.nome + (l.faixa ? `\n(${l.faixa})` : ""), l.qtd, ...o.tabelas.map((t) => brl(l.col[t].total) + (l.col[t].fora ? "\n* particular" : ""))]);
  const foot = [];
  if (o.tabelas.some((t) => o.totais[t].fora)) foot.push(["Coberto pela tabela / plano", "", ...o.tabelas.map((t) => brl(o.totais[t].plano))], ["* Por fora (particular, não coberto)", "", ...o.tabelas.map((t) => brl(o.totais[t].fora))]);
  if (o.desconto) foot.push(["Desconto", "", ...o.tabelas.map(() => "- " + brl(o.desconto))]);
  foot.push(["TOTAL", "", ...o.tabelas.map((t) => brl(o.totais[t].total))]);
  d.autoTable({ startY: d.lastAutoTable.finalY + 4, head, body, foot, theme: "grid", headStyles: { fillColor: azul }, footStyles: { fillColor: [227, 240, 252], textColor: [13, 60, 120], fontStyle: "bold" },
    styles: { fontSize: 9, cellPadding: 2 }, columnStyles: { 1: { halign: "center", cellWidth: 12 }, ...Object.fromEntries(o.tabelas.map((_, i) => [i + 2, { halign: "right" }])) } });
  let y = d.lastAutoTable.finalY + 8;
  if (comp) { d.setFont(undefined, "bold"); d.setTextColor(31, 157, 85); d.text(`Opção mais em conta: ${o.melhor} (${brl(o.totais[o.melhor].total)})`, 14, y); y += 7; d.setFont(undefined, "normal"); d.setTextColor(40); }
  if (o.linhas.some((l) => o.tabelas.some((t) => l.col[t].fora))) { d.setFontSize(8.5); d.text("* Serviços não cobertos pelo plano de saúde são cobrados como particular.", 14, y); y += 6; }
  if (o.obs) { d.setFontSize(9.5); d.text(d.splitTextToSize("Observações: " + o.obs, W - 28), 14, y); y += 10; }
  d.setFillColor(253, 243, 220); d.roundedRect(14, y, W - 28, 12, 2, 2, "F"); d.setTextColor(120, 80, 0); d.setFontSize(10); d.setFont(undefined, "bold");
  d.text(`Orçamento válido por ${VALIDADE_ORCAMENTO_DIAS} dias — até ${fmtData(o.validoAte)}`, W / 2, y + 7.5, { align: "center" });
  d.setFont(undefined, "normal"); d.setFontSize(8); d.setTextColor(120);
  d.text("Valores sujeitos a alteração conforme avaliação clínica, intercorrências e materiais utilizados.", W / 2, 285, { align: "center" });
  d.text(`Emitido por ${o.criadoPor}`, W / 2, 290, { align: "center" });
  d.save(nomeArq);
}
function imprimirOrcamentoHtml(o) {
  docImpressao(`<div class="cab"><b>${esc(CLINICA.nome)}</b><br><small>${esc(CLINICA.endereco)} · ${esc(CLINICA.telefone)}</small></div><h1>${esc(o.titulo)}</h1>
    <p>Nº ${esc(o.numero)} · ${fmtData(o.emitidoEm)}<br><b>Pet:</b> ${esc(o.pet)} · <b>Tutor:</b> ${esc(o.tutor)}<br>${esc(o.especie)} ${esc(o.raca || "")} · ${esc(o.idade || "")} · ${o.peso} kg</p>
    <table><tr><th align="left">Serviço</th><th>Qtd</th>${o.tabelas.map((t) => `<th align="right">${t}</th>`).join("")}</tr>
    ${o.linhas.map((l) => `<tr><td>${esc(l.nome)} <small>${esc(l.faixa || "")}</small></td><td align="center">${l.qtd}</td>${o.tabelas.map((t) => `<td align="right">${brl(l.col[t].total)}${l.col[t].fora ? "*" : ""}</td>`).join("")}</tr>`).join("")}
    <tr><td><b>TOTAL</b></td><td></td>${o.tabelas.map((t) => `<td align="right"><b>${brl(o.totais[t].total)}</b></td>`).join("")}</tr></table>
    <p><small>* não coberto pelo plano, cobrado como particular.</small></p><p><b>Válido até ${fmtData(o.validoAte)}.</b></p>`, "a4", "Orçamento " + o.numero);
}

/* ---------- Emitidos ---------- */
async function telaOrcamentos(v) {
  const os = (await getDocs(query(collection(db, "orcamentos"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.dataLaudo || "").localeCompare(a.dataLaudo || "") || (b.liberadoEm?.seconds || 0) - (a.liberadoEm?.seconds || 0));
  let busca = "";
  v.innerHTML = `<div class="barra"><h2>Orçamentos emitidos</h2><input id="obB" placeholder="Buscar pet, tutor, título…"><a class="btn primary" href="#orcamento">+ Novo orçamento</a></div>
  <div class="tabela-wrap"><table><thead><tr><th>Nº</th><th>Emissão</th><th>Pet / tutor</th><th>Orçamento</th><th>Peso</th><th>Total</th><th>Validade</th><th>Por</th><th></th></tr></thead><tbody id="obTb"></tbody></table></div>`;
  const des = () => { $("#obTb").innerHTML = os.filter((o) => !busca || `${o.pet} ${o.tutor} ${o.titulo}`.toLowerCase().includes(busca)).map((o) => `<tr>
    <td>${esc(o.numero)}</td><td>${fmtData(o.emitidoEm)}</td><td><b>${esc(o.pet)}</b><div class="muted small">${esc(o.tutor)}</div></td><td>${esc(o.titulo)}</td><td>${String(o.peso).replace(".", ",")} kg</td>
    <td class="small">${o.tabelas.map((t) => `${o.comparativo ? t + ": " : ""}<b>${brl(o.totais[t].total)}</b>`).join("<br>")}</td>
    <td>${o.validoAte >= hoje() ? `<span class="tag ok">até ${fmtData(o.validoAte)}</span>` : `<span class="tag neutro">vencido</span>`}</td><td class="small">${esc(o.criadoPor)}</td>
    <td class="acoes-linha"><button class="btn small" data-pdf="${o.id}">PDF</button><button class="btn small" data-dup="${o.id}">Refazer</button>${isMaster() ? `<button class="btn small danger" data-x="${o.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="9" class="muted">Nenhum orçamento.</td></tr>`; };
  des(); $("#obB").oninput = (e) => { busca = e.target.value.toLowerCase(); des(); };
  $("#obTb").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const o = os.find((x) => x.id === Object.values(b.dataset)[0]);
    if (b.dataset.pdf) gerarPdfOrcamento(o);
    if (b.dataset.dup) { // refaz com preços atuais e nova validade
      const svs = await carregarServicos();
      orcRascunho = { pet: o.pet, tutor: o.tutor, telefone: o.telefone, especie: o.especie, raca: o.raca, idade: o.idade, peso: String(o.peso).replace(".", ","), titulo: o.titulo, tabelas: o.tabelas,
        itens: o.linhas.map((l) => ({ servicoId: svs.find((s) => s.nome === l.nome)?.id, qtd: l.qtd })).filter((i) => i.servicoId), desconto: o.desconto || "", obs: o.obs || "" };
      location.hash = "#orcamento";
    }
    if (b.dataset.x && confirm("Excluir orçamento?")) { await deleteDoc(doc(db, "orcamentos", o.id)); render(); }
  };
}

/* ================= 7 · VACINAS: PETS, TUTORES E PORTAL ================= */
const soDig = (t) => String(t || "").replace(/\D/g, "");
const fmtCpf = (c) => soDig(c).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
function cpfValido(c) { c = soDig(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += c[i] * (t + 1 - i); if (((s * 10) % 11) % 10 != c[t]) return false; } return true; }
async function sha256(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
const waLink = (tel, txt) => `https://wa.me/${(soDig(tel).length <= 11 ? "55" : "") + soDig(tel)}?text=${encodeURIComponent(txt)}`;
const idadeDe = (nasc) => { if (!nasc) return ""; const m = Math.floor((Date.now() - new Date(nasc)) / (30.44 * 864e5)); return m < 12 ? `${m} meses` : `${Math.floor(m / 12)} ano(s)`; };
async function carregarPets() { return (await getDocs(query(collection(db, "pets"), orderBy("nome")))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.ativo !== false); }
async function carregarVacinacoes() { return (await getDocs(collection(db, "vacinacoes"))).docs.map((d) => ({ id: d.id, ...d.data() })); }

// Situação de cada (pet, vacina): última dose aplicada, próxima dose e agendamentos
function situacaoVacinas(pets, vacs) {
  const linhas = [];
  for (const p of pets) {
    if (p.obito) continue; // paciente falecido: sai das listas de atraso/vencimento (o histórico fica no perfil)
    const doPet = vacs.filter((v) => v.petId === p.id && (!v.tipo || v.tipo === "Vacina"));
    for (const nome of [...new Set(doPet.map((v) => v.vacina))]) {
      const ds = doPet.filter((v) => v.vacina === nome);
      const ult = ds.filter((v) => v.status === "Aplicada").sort((a, b) => b.data.localeCompare(a.data))[0];
      const ag = ds.filter((v) => v.status === "Agendada" && !v.previsto).sort((a, b) => a.data.localeCompare(b.data))[0];
      const plano = ds.filter((v) => v.status === "Agendada" && v.previsto).sort((a, b) => a.data.localeCompare(b.data))[0]; // dose prevista no protocolo, ainda sem horário marcado
      const faltou = ds.filter((v) => v.status === "Faltou").sort((a, b) => b.data.localeCompare(a.data))[0];
      const prox = ag?.data || plano?.data || ult?.proximaDose || "";
      let st = "Em dia";
      if ((ag && ag.data < hoje()) || (faltou && (!ult || faltou.data > ult.data))) st = "Não veio";
      else if (prox && prox < hoje()) st = "Atrasado";
      else if (prox && prox <= addDias(DIAS_A_VENCER)) st = "A vencer";
      linhas.push({ p, vacina: nome, ult, ag, plano, prox, st, diasAtraso: prox && prox < hoje() ? Math.round((new Date(hoje()) - new Date(prox)) / 864e5) : 0 });
    }
  }
  return linhas;
}
const corSt = { "Em dia": "ok", "A vencer": "alerta", "Atrasado": "critico", "Não veio": "critico" };
const msgVacina = (l) => `Olá, ${l.p.tutorNome?.split(" ")[0] || ""}! Aqui é da ${CLINICA.nome} 🐾\n${l.st === "A vencer" ? `A vacina *${l.vacina}* do(a) *${l.p.nome}* vence em ${fmtData(l.prox)}.` : `A vacina *${l.vacina}* do(a) *${l.p.nome}* está ${l.st === "Não veio" ? "pendente (o agendamento não foi realizado)" : `atrasada desde ${fmtData(l.prox)}`}.`}\nVamos agendar? É só responder esta mensagem. 💉`;

let vacF = { st: "Atrasado", vacina: "", busca: "" };
async function telaVacinas(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  const todas = situacaoVacinas(pets, vacs);
  const nomes = [...new Set([...VACINAS.map((x) => x.nome), ...todas.map((l) => l.vacina)])];
  v.innerHTML = `<div class="barra"><h2>Situação das vacinas</h2>
    <input id="vB" placeholder="Buscar pet ou tutor…" value="${esc(vacF.busca)}">
    <select id="vVac"><option value="">Todas as vacinas</option>${opts(nomes, vacF.vacina)}</select>
    <button class="btn" id="vGrupo">📋 Texto para o grupo</button><button class="btn" id="vCsv">Exportar contatos</button></div>
  <div class="grid">${["Em dia", "A vencer", "Atrasado", "Não veio"].map((st) => `<div class="card kpi" data-st="${st}" style="cursor:pointer;${vacF.st === st ? "outline:3px solid var(--azul)" : ""}"><span class="muted">${st}${st === "A vencer" ? ` (≤${DIAS_A_VENCER} dias)` : ""}</span><b style="color:var(--${{ "Em dia": "verde", "A vencer": "amarelo", Atrasado: "vermelho", "Não veio": "vermelho" }[st]})">${todas.filter((l) => l.st === st && (!vacF.vacina || l.vacina === vacF.vacina)).length}</b></div>`).join("")}
    <div class="card kpi" data-st="" style="cursor:pointer;${!vacF.st ? "outline:3px solid var(--azul)" : ""}"><span class="muted">Todos</span><b>${todas.length}</b></div></div>
  <div class="tabela-wrap"><table><thead><tr><th>Pet</th><th>Tutor / telefone</th><th>Vacina</th><th>Última dose</th><th>Próxima dose</th><th>Situação</th><th></th></tr></thead><tbody id="vTb"></tbody></table></div>`;
  let vis = [];
  const des = () => { const b = vacF.busca.toLowerCase();
    vis = todas.filter((l) => (!vacF.st || l.st === vacF.st) && (!vacF.vacina || l.vacina === vacF.vacina) && (!b || `${l.p.nome} ${l.p.tutorNome}`.toLowerCase().includes(b))).sort((a, b) => (a.prox || "").localeCompare(b.prox || ""));
    $("#vTb").innerHTML = vis.map((l, i) => `<tr><td><b>${esc(l.p.nome)}</b><div class="muted small">${esc(l.p.especie || "")} ${esc(l.p.raca || "")}</div></td>
      <td>${esc(l.p.tutorNome || "")}<div class="muted small">${esc(l.p.telefone || "")}</div></td><td>${esc(l.vacina)}</td>
      <td>${l.ult ? fmtData(l.ult.data) : "—"}</td><td>${l.prox ? fmtData(l.prox) : "—"}${l.ag ? ` <span class="tag neutro">agendada</span>` : ""}</td>
      <td><span class="tag ${corSt[l.st]}">${l.st}${l.diasAtraso ? ` · ${l.diasAtraso}d` : ""}</span></td>
      <td class="acoes-linha">${(l.p.whatsapp || l.p.telefone) && l.st !== "Em dia" ? `<a class="btn small primary" target="_blank" href="${waLink(l.p.whatsapp || l.p.telefone, msgVacina(l))}">WhatsApp</a>` : ""}
        <button class="btn small" data-ap="${i}">Aplicar</button><button class="btn small" data-ag="${i}">Agendar</button>${l.ag ? `<button class="btn small" data-fa="${i}">Faltou</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Ninguém nesta situação. 👍</td></tr>`; };
  des();
  v.querySelectorAll("[data-st]").forEach((c) => (c.onclick = () => { vacF.st = c.dataset.st; render(); }));
  $("#vVac").onchange = (e) => { vacF.vacina = e.target.value; render(); };
  $("#vB").oninput = (e) => { vacF.busca = e.target.value; des(); };
  $("#vTb").onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const l = vis[Object.values(b.dataset)[0]];
    if (b.dataset.ap) modalVacina(l.p, { vacina: l.vacina, agendamento: l.ag || l.plano, hist: vacs.filter((x) => x.petId === l.p.id) });
    if (b.dataset.ag) modalAgendarVacina(l.p, l.vacina, l.prox);
    if (b.dataset.fa) { await updateDoc(doc(db, "vacinacoes", l.ag.id), { status: "Faltou", atualizadoPor: usuario.nome }); toast("Marcado: não veio."); render(); } };
  $("#vGrupo").onclick = () => {
    const por = {}; vis.forEach((l) => (por[l.vacina] ??= []).push(l));
    const txt = Object.entries(por).map(([vac, ls]) => `💉 *${vac}* — ${vacF.st || "lista"}\n${ls.map((l) => `• ${l.p.nome} (${l.p.tutorNome?.split(" ")[0] || ""})${l.prox ? " – " + fmtData(l.prox) : ""}`).join("\n")}`).join("\n\n");
    abrirModal("Texto para o grupo de WhatsApp", `<p class="muted small">Copie e cole no grupo. Para mandar a cada tutor em particular, use o botão WhatsApp de cada linha.</p><textarea rows="14" id="gTxt">${esc(`Olá, pessoal! 🐾 Lembrete da ${CLINICA.nome}:\n\n${txt}\n\nResponda aqui ou no privado para agendar!`)}</textarea>`,
      async () => { await navigator.clipboard.writeText($("#gTxt").value); toast("Texto copiado."); }, "Copiar texto");
  };
  $("#vCsv").onclick = () => {
    const csv = [["pet", "tutor", "telefone", "vacina", "ultima_dose", "proxima_dose", "situacao", "link_whatsapp"].join(";"),
      ...vis.map((l) => [l.p.nome, l.p.tutorNome, l.p.telefone, l.vacina, fmtData(l.ult?.data), fmtData(l.prox), l.st, (l.p.whatsapp || l.p.telefone) ? waLink(l.p.whatsapp || l.p.telefone, msgVacina(l)) : ""].map((c) => String(c ?? "").replace(/;/g, ",").replace(/\n/g, " ")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `vacinas_${(vacF.st || "todos").replace(" ", "_")}_${hoje()}.csv`; a.click();
  };
}

function modalVacina(p, { vacina = "", agendamento = null, hist = [] } = {}) {
  const futuro = (vac) => hist.filter((x) => x.vacina === vac && x.status === "Agendada" && x.id !== agendamento?.id && (!x.tipo || x.tipo === "Vacina")).map((x) => x.data).sort()[0] || "";
  const jaTomou = (vac) => hist.some((x) => x.vacina === vac && x.status === "Aplicada");
  const cat = VACINAS.filter((x) => x.especie === "Ambas" || x.especie === p.especie || !p.especie);
  abrirModal(`Aplicar vacina — ${p.nome}`, `
    <label>Vacina<input name="vacina" list="dlVac" required value="${esc(vacina)}" id="mvVac"></label><datalist id="dlVac">${cat.map((x) => `<option value="${esc(x.nome)}">`).join("")}</datalist>
    <div class="duas"><label>Data da aplicação<input type="date" name="data" required value="${hoje()}" id="mvData"></label><label>Próxima dose em (dias)<input type="number" name="dias" id="mvDias" value="${cat.find((x) => x.nome === vacina)?.reforcoDias || 365}"></label></div>
    <label>Data da próxima dose<input type="date" name="proximaDose" id="mvProx"></label>
    <div class="duas"><label>Dose<select name="dose" id="mvDose">${opts(["1ª dose", "2ª dose", "3ª dose", "4ª dose", "Reforço anual", "Dose única"], agendamento?.dose || (vacina && jaTomou(vacina) ? "Reforço anual" : ""))}</select></label><label>Lote<input name="lote"></label></div>
    <div class="duas"><label>Fabricante<input name="fabricante"></label><label>Veterinário<input name="veterinario" value="${esc(usuario.nome)}"></label></div>
    <label>Nome comercial (aparece na etiqueta do cartão)<input name="produto" id="mvProd" list="dlCom" placeholder="Escolha ou digite: Vanguard Plus, Rabisin…"></label><datalist id="dlCom"></datalist>
    <div id="mvRot" style="max-width:220px;margin:-4px 0 10px"></div>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="baixa" checked> Dar baixa de 1 dose na <b>Geladeira de Vacina</b> (se o produto existir lá)</label>`,
  async (f, form) => {
    await addDoc(collection(db, "vacinacoes"), { produto: f.produto.trim(), cor: VACINAS.find((x) => x.nome === f.vacina.trim())?.cor || "", petId: p.id, petNome: p.nome, tutorUid: p.tutorUid || "", tutorCpf: p.tutorCpf || "", vacina: f.vacina.trim(), data: f.data, proximaDose: f.proximaDose, dose: f.dose,
      lote: f.lote, fabricante: f.fabricante, veterinario: f.veterinario, status: "Aplicada", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    if (agendamento) { await updateDoc(doc(db, "vacinacoes", agendamento.id), { status: "Realizada", dataPrevista: agendamento.data, atrasoDias: Math.max(0, difDias(agendamento.data, f.data)) }); const n = await deslocarSeguintes(agendamento, f.data); if (n) toast(`${n} data(s) seguinte(s) recalculada(s).`); }
    // Renovação anual automática: aplicou uma dose única/reforço e não há outra prevista → deixa o próximo reforço na agenda
    if (["Reforço anual", "Dose única"].includes(f.dose) && f.proximaDose && !futuro(f.vacina.trim()))
      await addDoc(collection(db, "vacinacoes"), { petId: p.id, petNome: p.nome, tutorUid: p.tutorUid || "", tutorCpf: p.tutorCpf || "", vacina: f.vacina.trim(), tipo: "Vacina", data: f.proximaDose, dose: "Reforço anual", status: "Agendada", previsto: true, protocolo: agendamento?.protocolo || "", protocoloGrupo: agendamento?.protocoloGrupo || "", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    if (f.baixa) { const its = await getDocs(collection(db, "salas", "geladeira_vacina", "itens")); const it = its.docs.find((d) => parecido(d.data().nome, f.vacina));
      if (it) { try { await runTransaction(db, async (t) => { const d = (await t.get(it.ref)).data(); t.update(it.ref, { lotes: retirarFEFO(d.lotes, 1).lotes }); });
        await log({ tipo: "consumo", produtoId: it.id, produtoNome: it.data().nome, qtd: 1, local: "geladeira_vacina", obs: `Vacina em ${p.nome}` }); } catch (e) { toast("Vacina salva, mas sem estoque na geladeira: " + e.message); } } }
    toast("Vacina registrada no cartão.");
  }, "Registrar");
  const calc = (usaFuturo = true) => { const fu = futuro($("#mvVac").value.trim()); $("#mvProx").value = (usaFuturo && fu && somaDias(fu, agendamento?.protocoloGrupo ? difDias(agendamento.data, $("#mvData").value) : 0)) || addDiasA($("#mvData").value, Number($("#mvDias").value || 0)); };
  $("#mvVac").onchange = () => { const c = VACINAS.find((x) => x.nome === $("#mvVac").value); if (c) $("#mvDias").value = c.reforcoDias; if (!agendamento) $("#mvDose").value = jaTomou($("#mvVac").value.trim()) ? "Reforço anual" : "Dose única"; calc(); };
  $("#mvData").onchange = () => calc(); $("#mvDias").oninput = () => calc(false); calc();
  if (!document.getElementById("cvCss")) { const st = document.createElement("style"); st.id = "cvCss"; st.textContent = CARTAO_CSS; document.head.appendChild(st); }
  const prev = () => ($("#mvRot").innerHTML = `<div class="cv-rot">${rotulo({ produto: $("#mvProd").value, vacina: $("#mvVac").value, cor: VACINAS.find((x) => x.nome === $("#mvVac").value)?.cor })}</div>`);
  const coms = () => { const t = $("#mvVac").value; $("#dlCom").innerHTML = VACINAS_COMERCIAIS.filter((c) => !t || c.tipo === t || !VACINAS.some((x) => x.nome === t)).map((c) => `<option value="${esc(c.produto)}">${esc(c.fabricante)}</option>`).join(""); };
  $("#mvProd").oninput = () => { const c = VACINAS_COMERCIAIS.find((c) => c.produto === $("#mvProd").value); if (c) { if (!$("#mvVac").value) { $("#mvVac").value = c.tipo; $("#mvVac").dispatchEvent(new Event("change")); } $("#modalCorpo [name=fabricante]").value = c.fabricante; } prev(); };
  $("#mvVac").addEventListener("input", () => { coms(); prev(); }); $("#mvVac").addEventListener("change", () => { coms(); prev(); }); coms(); prev();
}
const addDiasA = (iso, n) => { if (!iso) return ""; const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function modalAgendarVacina(p, vacina = "", data = "") {
  abrirModal(`Agendar vacina — ${p.nome}`, `<label>Vacina<input name="vacina" list="dlVac2" required value="${esc(vacina)}"></label><datalist id="dlVac2">${VACINAS.map((x) => `<option value="${esc(x.nome)}">`).join("")}</datalist>
    <div class="duas"><label>Data<input type="date" name="data" required value="${data && data >= hoje() ? data : hoje()}"></label><label>Hora<input type="time" name="hora"></label></div>`,
  async (f) => { await addDoc(collection(db, "vacinacoes"), { petId: p.id, petNome: p.nome, tutorUid: p.tutorUid || "", tutorCpf: p.tutorCpf || "", vacina: f.vacina.trim(), data: f.data, hora: f.hora, status: "Agendada", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    toast("Agendado."); }, "Agendar");
}

/* ================= 7b · PACIENTES E PROTOCOLOS DE VACINAÇÃO ================= */
// Tudo fica na coleção `vacinacoes` (sem regra nova). Campo `tipo`: Vacina (padrão) | Medicação | Notificação.
// Doses futuras dos protocolos entram como Agendada + previsto:true (planejadas, ainda sem horário marcado).
let protoPet = "", protoBusca = "";
const ICONE_TIPO = { Vacina: "💉", Medicação: "💊", Exame: "🧪", Notificação: "🔔" };
const zapDe = (p) => p?.whatsapp || p?.telefone || "";

async function telaProtocolos(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes(), carregarProtoCustom()]);
  const p = pets.find((x) => x.id === protoPet);
  const hist = p ? vacs.filter((x) => x.petId === p.id && (x.tipo || "Vacina") === "Vacina") : [];
  v.innerHTML = `<div class="barra"><h2>Pacientes e protocolos</h2><input id="pcB" placeholder="Buscar pet, tutor ou CPF…" value="${esc(protoBusca)}"><button class="btn primary" id="pcNovo">+ Novo paciente</button></div>
  <p class="muted small">Primeiro o tutor (CPF e telefone), depois o pet. Escolha o paciente para aplicar protocolo ou vacina. Medicações, exames, quimioterapia e lembretes ficam no módulo <a href="#agenda">Agenda</a>.</p>
  <div id="pcLista"></div><div id="pcPainel"></div>`;
  const lista = () => { const b = protoBusca.toLowerCase().trim(), bd = soDig(protoBusca);
    const ach = b ? pets.filter((x) => `${x.nome} ${x.tutorNome}`.toLowerCase().includes(b) || (bd && x.tutorCpf?.includes(bd))).slice(0, 12) : [];
    $("#pcLista").innerHTML = ach.length ? `<div class="card" style="padding:8px;display:flex;flex-wrap:wrap;gap:6px">${ach.map((x) => `<button class="btn small ${x.id === protoPet ? "primary" : ""}" data-pet="${x.id}">${x.semAviso ? "🚫 " : ""}${esc(x.nome)} <span class="muted">· ${esc(x.tutorNome || "")}</span></button>`).join("")}</div>` : b ? `<p class="muted">Nenhum paciente encontrado. Use “+ Novo paciente”.</p>` : ""; };
  const linhaAg = (it, pet, geral) => { const atras = it.data < hoje(); const tp = it.tipo || "Vacina";
    return `<tr><td><b>${fmtData(it.data)}</b><div class="muted small">${atras ? `<span style="color:var(--vermelho)">atrasado</span>` : it.data === hoje() ? "hoje" : ""}</div></td>
      ${geral ? `<td><b>${esc(pet?.nome || it.petNome || "")}</b><div class="muted small">${esc(pet?.tutorNome || "")}</div></td>` : ""}
      <td>${ICONE_TIPO[tp] || ""} ${esc(it.vacina)}${it.categoria ? ` <span class="tag neutro">${esc(it.categoria)}</span>` : ""}<div class="muted small">${esc([it.dose, it.protocolo, it.obs].filter(Boolean).join(" · "))}</div></td>
      <td class="acoes-linha">${tp === "Vacina" ? `<button class="btn small primary" data-aplicar="${it.id}">Aplicar</button>` : `<button class="btn small primary" data-fim="${it.id}">Concluído</button>`}
        <button class="btn small" data-mudar="${it.id}">Mudar data</button>${geral && zapDe(pet) ? `<a class="btn small" target="_blank" href="${waLink(zapDe(pet), `Olá, ${pet.tutorNome?.split(" ")[0] || ""}! Aqui é da ${CLINICA.nome} 🐾\nLembrete: ${it.vacina} do(a) ${pet.nome} em ${fmtData(it.data)}. Vamos agendar?`)}">WhatsApp</a>` : ""}
        <button class="btn small" data-canc="${it.id}">Cancelar</button></td></tr>`; };
  const tabAg = (arr, geral) => `<div class="tabela-wrap"><table><thead><tr><th>Data</th>${geral ? "<th>Paciente</th>" : ""}<th>O que</th><th></th></tr></thead><tbody>${arr.map((it) => linhaAg(it, geral ? pets.find((x) => x.id === it.petId) : p, geral)).join("") || `<tr><td colspan="${geral ? 4 : 3}" class="muted">Nada na agenda.</td></tr>`}</tbody></table></div>`;
  const painel = () => {
    if (p) {
      const ag = hist.filter((x) => x.status === "Agendada").sort((a, b) => a.data.localeCompare(b.data));
      const feitos = hist.filter((x) => ["Aplicada", "Realizada"].includes(x.status)).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 15);
      $("#pcPainel").innerHTML = `<div class="card" style="padding:12px;margin-top:8px"><h3 style="margin:0">${esc(p.nome)} <span class="muted small">${esc([p.especie, p.raca, p.sexo, idadeDe(p.nascimento)].filter(Boolean).join(" · "))}</span></h3>
        <div class="muted">Tutor: <b>${esc(p.tutorNome || "")}</b> · CPF ${fmtCpf(p.tutorCpf)} · Tel. ${esc(p.telefone || "—")} · WhatsApp ${esc(p.whatsapp || p.telefone || "—")}</div>
        ${p.semAviso ? `<div class="tag critico" style="margin-top:6px">🚫 Notificações canceladas — ${esc(p.motivoSemAviso || "")}${p.semAvisoEm ? " (desde " + fmtData(p.semAvisoEm) + ")" : ""}</div>` : ""}
        <div class="acoes-linha" style="margin-top:8px"><button class="btn primary" id="pcProto">📋 Aplicar protocolo</button><button class="btn" id="pcVac">💉 Vacina avulsa</button><button class="btn" id="pcEd">Editar paciente</button><button class="btn" id="pcBloq">${p.semAviso ? "✅ Reativar notificações" : "🚫 Cancelar notificações"}</button></div></div>
        <h3>Agenda do paciente</h3>${tabAg(ag, false)}
        <h3>Já realizado (últimos 15)</h3><div class="tabela-wrap"><table><tbody>${feitos.map((x) => `<tr><td>${fmtData(x.data)}</td><td>${ICONE_TIPO[x.tipo || "Vacina"]} ${esc(x.vacina)}${x.categoria ? ` <span class="tag neutro">${esc(x.categoria)}</span>` : ""}</td><td class="muted small">${esc([x.dose, x.produto, x.lote && "lote " + x.lote].filter(Boolean).join(" · "))}</td></tr>`).join("") || `<tr><td class="muted">Nada ainda.</td></tr>`}</tbody></table></div>`;
      $("#pcProto").onclick = () => modalProtocolo(p, hist);
      $("#pcVac").onclick = () => modalVacina(p, { hist });
            $("#pcEd").onclick = () => modalPet(p); $("#pcBloq").onclick = () => modalSemAviso(p, hist);
    } else {
      const lim = addDias(30), ag = vacs.filter((x) => x.status === "Agendada" && x.data <= lim && (x.tipo || "Vacina") === "Vacina").sort((a, b) => a.data.localeCompare(b.data));
      $("#pcPainel").innerHTML = `<h3>Agenda geral — atrasados e próximos 30 dias <span class="muted small">(${ag.length})</span></h3>${tabAg(ag, true)}`;
    }
  };
  lista(); painel();
  $("#pcB").oninput = (e) => { protoBusca = e.target.value; lista(); };
  $("#pcNovo").onclick = () => modalPet();
  v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.pet) { protoPet = d.pet; protoBusca = ""; return render(); }
    const it = vacs.find((x) => x.id === (d.aplicar || d.fim || d.mudar || d.canc)); if (!it) return;
    const pet = pets.find((x) => x.id === it.petId);
    if (d.aplicar) modalVacina(pet, { vacina: it.vacina, agendamento: it, hist: vacs.filter((x) => x.petId === it.petId) });
    if (d.fim) modalConcluir(it);
    if (d.canc && confirm(`Cancelar “${it.vacina}” de ${fmtData(it.data)}?`)) { await updateDoc(doc(db, "vacinacoes", it.id), { status: "Cancelada", atualizadoPor: usuario.nome }); render(); }
    if (d.mudar) abrirModal("Mudar data", `<p><b>${esc(it.vacina)}</b></p><label>Nova data<input type="date" name="data" required value="${esc(it.data)}"></label>`,
      async (f) => { await updateDoc(doc(db, "vacinacoes", it.id), { data: f.data, atualizadoPor: usuario.nome }); toast("Data alterada."); }, "Salvar"); };
}


// Cancelar (ou reativar) o envio de notificações do paciente. Óbito também tira da agenda o que estava pendente; o histórico fica.
function modalSemAviso(p, hist) {
  if (p.semAviso) return abrirModal(`Reativar notificações — ${p.nome}`, `<p>Voltar a incluir <b>${esc(p.nome)}</b> nas listas de mensagens?${p.obito ? "<br><b>Atenção:</b> está marcado como óbito." : ""}</p>`,
    async () => { await updateDoc(doc(db, "pets", p.id), { semAviso: false, obito: false, motivoSemAviso: "" }); toast("Notificações reativadas."); }, "Reativar");
  const pend = hist.filter((x) => x.status === "Agendada").length;
  abrirModal(`Cancelar notificações — ${p.nome}`, `<label>Motivo<select name="motivo">${opts(["Óbito", "Tutor pediu para não receber", "Mudou de cidade / não é mais paciente", "Outro"])}</select></label>
    <label>Observação<input name="obs"></label>
    <p class="muted small">O paciente fica como <b>bloqueado</b> nas Mensagens do dia e sai das listas de vacinas atrasadas. O histórico (vacinas, medicações, quimioterapia) continua no perfil.${pend ? `<br>Em caso de <b>óbito</b>, os ${pend} item(ns) pendentes da agenda serão cancelados.` : ""}</p>`,
  async (f) => {
    await updateDoc(doc(db, "pets", p.id), { semAviso: true, motivoSemAviso: f.motivo + (f.obs ? " — " + f.obs : ""), semAvisoEm: hoje(), obito: f.motivo === "Óbito" });
    if (f.motivo === "Óbito") for (const x of hist.filter((h) => h.status === "Agendada")) await updateDoc(doc(db, "vacinacoes", x.id), { status: "Cancelada", motivoCancelamento: "Óbito", atualizadoPor: usuario.nome });
    toast("Notificações canceladas.");
  }, "Cancelar notificações");
}

const baseDoc = (p) => ({ petId: p.id, petNome: p.nome, tutorUid: p.tutorUid || "", tutorCpf: p.tutorCpf || "", criadoPor: usuario.nome, criadoEm: serverTimestamp() });

// Aplicar um ou mais protocolos: escolhe, ajusta doses/intervalos/datas e confere antes de gravar
function modalProtocolo(p, hist) {
  const lista = protosDoPet(p.especie), sel = {};
  abrirModal(`Aplicar protocolo — ${p.nome}`, `
    <p class="muted small">Marque um ou mais protocolos. As datas são calculadas sozinhas (e o reforço anual também). Pode mudar qualquer data na conferência.</p>
    <label>Data da 1ª dose<input type="date" id="prIni" value="${hoje()}"></label>
    ${lista.map((pr) => `<div class="card" style="padding:8px;margin:6px 0"><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" data-pr="${pr.id}"> <b>${esc(pr.nome)}</b></label><div data-op="${pr.id}" style="display:none;margin-top:6px"></div></div>`).join("")}
    <h4 style="margin:10px 0 4px">Conferência</h4><div id="prPrev" class="muted small">Marque um protocolo acima.</div>`,
  async () => {
    const ids = Object.keys(sel); if (!ids.length) throw new Error("Marque pelo menos um protocolo.");
    for (const id of ids) { const { pr, itens } = sel[id]; const grupo = `${pr.id}-${Date.now()}`;
      for (const [k, it] of itens.entries()) { if (!it.data) throw new Error("Falta data em " + it.vacina);
        const prox = itens.filter((x, j) => j > k && x.parte === it.parte && x.tipo === "Vacina")[0]?.data || "";
        const d = { ...baseDoc(p), vacina: it.vacina, tipo: it.tipo, data: it.data, dose: it.dose, protocolo: pr.nome, protocoloGrupo: grupo };
        if (it.tipo === "Notificação") await addDoc(collection(db, "vacinacoes"), { ...d, status: it.feito ? "Realizada" : "Agendada" });
        else if (it.feito) await addDoc(collection(db, "vacinacoes"), { ...d, cor: VACINAS.find((x) => x.nome === it.vacina)?.cor || "", status: "Aplicada", proximaDose: prox, veterinario: usuario.nome });
        else await addDoc(collection(db, "vacinacoes"), { ...d, status: "Agendada", previsto: true }); } }
    toast("Protocolo criado na agenda do paciente.");
  }, "Criar agenda");
  const refazer = (id) => { const s = sel[id]; s.itens = montarCronograma(s.pr, s.esc, $("#prIni").value).map((i) => ({ ...i, feito: i.data <= hoje() && i.tipo === "Vacina" })); };
  const prev = () => { const ids = Object.keys(sel);
    $("#prPrev").innerHTML = ids.length ? ids.map((id) => `<div style="margin-bottom:8px"><b>${esc(sel[id].pr.nome)}</b><table style="width:100%"><thead><tr><th>Data</th><th>O quê</th><th>Dose</th><th title="Marque se já foi feito">Já feito</th></tr></thead><tbody>${sel[id].itens.map((it, k) =>
      `<tr><td><input type="date" data-it="${id}|${k}" value="${esc(it.data)}"></td><td>${ICONE_TIPO[it.tipo]} ${esc(it.vacina)}</td><td>${esc(it.dose)}</td><td style="text-align:center"><input type="checkbox" data-ft="${id}|${k}" ${it.feito ? "checked" : ""}></td></tr>`).join("")}</tbody></table></div>`).join("") : "Marque um protocolo acima."; };
  const opcoes = (id) => { const { pr, esc: es } = sel[id];
    $(`[data-op="${id}"]`).innerHTML = pr.partes.map((pt, i) => pt.tipo === "Notificação" ? (pt.variantes ? `<label>🔔 Teste antes (entra na agenda)<select data-o="${id}|${i}|variante">${opts(pt.variantes, es[i].variante)}</select></label>` : `<div class="muted small">🔔 ${esc(pt.nome)} (entra na agenda)</div>`) :
      `<div class="duas" style="align-items:end"><b style="grid-column:1/-1">${esc(pt.vacina)}</b>
      ${pt.variantes ? `<label>Qual vacina<select data-o="${id}|${i}|variante">${opts(pt.variantes, es[i].variante)}</select></label>` : ""}
      ${pt.doses.ops.length > 1 ? `<label>Doses<select data-o="${id}|${i}|doses">${opts(pt.doses.ops.map(String), String(es[i].doses))}</select></label>` : ""}
      ${pt.intervalo ? `<label>Intervalo (${pt.intervalo.un})<input type="number" min="1" data-o="${id}|${i}|intervalo" value="${es[i].intervalo}" list="dlIv${i}"><datalist id="dlIv${i}">${pt.intervalo.ops.map((o) => `<option value="${o}">`).join("")}</datalist></label>` : ""}
      <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" data-o="${id}|${i}|anual" ${es[i].anual ? "checked" : ""}> Repetir todo ano</label></div>`).join(""); };
  const corpo = $("#modalCorpo");
  corpo.onchange = corpo.oninput = (e) => { const t = e.target;
    if (t.dataset.pr) { const pr = lista.find((x) => x.id === t.dataset.pr);
      if (t.checked) { sel[pr.id] = { pr, esc: escolhasPadrao(pr) }; refazer(pr.id); opcoes(pr.id); $(`[data-op="${pr.id}"]`).style.display = ""; } else { delete sel[pr.id]; $(`[data-op="${pr.id}"]`).style.display = "none"; }
      return prev(); }
    if (t.id === "prIni") { Object.keys(sel).forEach(refazer); return prev(); }
    if (t.dataset.o) { const [id, i, c] = t.dataset.o.split("|"); sel[id].esc[i][c] = t.type === "checkbox" ? t.checked : t.value; refazer(id); return prev(); }
    if (t.dataset.it) { const [id, k] = t.dataset.it.split("|"); sel[id].itens[k].data = t.value; if (e.type === "change") { const it = sel[id].itens[k]; if (it.tipo === "Vacina") it.feito = it.data <= hoje(); prev(); } }
    if (t.dataset.ft) { const [id, k] = t.dataset.ft.split("|"); sel[id].itens[k].feito = t.checked; } };
}

// Medicação ou exame de acompanhamento: uma vez, dias seguidos, a cada X dias ou dias específicos
function modalAcompanhamento(p, tipoIni = "Medicação") {
  let datas = [], modo = "uma";
  abrirModal(`${tipoIni === "Exame" ? "Exame / acompanhamento" : "Medicação"} — ${p.nome}`, `
    <div class="duas"><label>O que é<select name="tipo" id="acTipo">${opts(["Medicação", "Exame"], tipoIni)}</select></label><label>Nome<input name="nome" required placeholder="Ex.: Dexametasona, Hemograma, Ultrassom…"></label></div>
    <label>Como repetir<select id="acModo"><option value="uma">Só uma vez</option><option value="seguidos">Dias seguidos (1, 2, 3… dias)</option><option value="cada">A cada X dias (7, 14, 21, 30…)</option><option value="datas">Dias específicos (escolho as datas)</option></select></label>
    <div class="duas" id="acRegra"><label>Primeira data<input type="date" id="acIni" value="${hoje()}"></label>
      <label id="acNL">Quantos dias seguidos<input type="number" min="1" id="acN" value="1"></label>
      <label id="acCL">A cada (dias)<input type="number" min="1" id="acCada" value="7" list="dlAc"><datalist id="dlAc"><option value="7"><option value="14"><option value="21"><option value="30"></datalist></label></div>
    <div id="acEsp" style="display:none" class="duas"><label>Adicionar data<input type="date" id="acAdd"></label><button type="button" class="btn" id="acAddBtn" style="align-self:end">+ Adicionar</button></div>
    <div id="acPrev" class="small" style="margin:6px 0"></div>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="feitoHoje" checked> O de hoje já foi feito (marcar como concluído)</label>
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    if (!datas.length) throw new Error("Escolha pelo menos uma data.");
    const grupo = "ac-" + Date.now();
    for (const data of [...datas].sort()) await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: f.nome.trim(), tipo: f.tipo, data, obs: f.obs, protocoloGrupo: grupo,
      status: f.feitoHoje && data === hoje() ? "Realizada" : "Agendada", ...(f.feitoHoje && data === hoje() ? { realizadoEm: hoje(), veterinario: usuario.nome } : {}) });
    toast(`${datas.length} registro(s) na agenda do paciente.`);
  }, "Salvar na agenda");
  const prev = () => { $("#acPrev").innerHTML = datas.length ? `<b>${datas.length} data(s):</b> ` + [...datas].sort().map((d) => `<span class="tag neutro" style="margin:2px">${fmtData(d)} <a href="#" data-rm="${d}">✕</a></span>`).join("") : `<span class="muted">Nenhuma data ainda.</span>`; };
  const gerar = () => { modo = $("#acModo").value; const ini = $("#acIni").value, n = Math.max(1, Number($("#acN").value || 1)), cada = Math.max(1, Number($("#acCada").value || 1));
    $("#acNL").style.display = modo === "seguidos" || modo === "cada" ? "" : "none"; $("#acCL").style.display = modo === "cada" ? "" : "none"; $("#acRegra").style.display = modo === "datas" ? "none" : ""; $("#acEsp").style.display = modo === "datas" ? "" : "none";
    $("#acNL").firstChild.textContent = modo === "cada" ? "Quantas vezes" : "Quantos dias seguidos";
    if (modo === "uma") datas = ini ? [ini] : []; else if (modo === "seguidos") datas = ini ? sessoes(ini, n, 1) : []; else if (modo === "cada") datas = ini ? sessoes(ini, n, cada) : []; prev(); };
  const c = $("#modalCorpo");
  c.oninput = c.onchange = (e) => { if (["acModo", "acIni", "acN", "acCada"].includes(e.target.id)) gerar(); };
  c.onclick = (e) => { const rm = e.target.closest("[data-rm]"); if (rm) { e.preventDefault(); datas = datas.filter((d) => d !== rm.dataset.rm); prev(); }
    if (e.target.id === "acAddBtn") { const d = $("#acAdd").value; if (d && !datas.includes(d)) datas.push(d); $("#acAdd").value = ""; prev(); } };
  gerar();
}

// Aviso na agenda: quimioterapia (várias sessões + exames pré-quimio automáticos), teste, retorno…
function modalNotificacao(p) {
  abrirModal(`Notificação avulsa — ${p.nome}`, `
    <div class="duas"><label>Tipo<select name="categoria" id="ntCat">${opts(TIPOS_NOTIFICACAO)}</select></label><label>Título (quimioterápico, teste…)<input name="titulo" id="ntTit" required list="dlQt" placeholder="Ex.: Doxorrubicina, Teste FIV/FeLV…"></label></div>
    <datalist id="dlQt">${QUIMIOTERAPICOS.map((q) => `<option value="${esc(q.nome)}">`).join("")}</datalist>
    <div class="duas"><label>Data (1ª sessão)<input type="date" name="data" required value="${hoje()}"></label><label>Hora<input type="time" name="hora"></label></div>
    <div class="duas"><label>Quantas sessões<input type="number" min="1" name="n" value="1"></label><label>A cada (dias: 7, 14, 21…)<input type="number" min="0" name="cada" id="ntCada" value="21"></label></div>
    <label id="ntPreL" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pre" checked> Criar o aviso de <b>hemograma + bioquímica</b> 48–72 h antes de cada sessão</label>
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    const n = Number(f.n || 1), ds = sessoes(f.data, n, Number(f.cada || 0)), grupo = "nt-" + Date.now(), qt = f.categoria === "Quimioterapia";
    for (const [k, data] of ds.entries()) {
      await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: n > 1 ? `${f.titulo.trim()} — sessão ${k + 1}/${n}` : f.titulo.trim(), tipo: "Notificação", categoria: f.categoria, data, hora: f.hora, obs: f.obs, status: "Agendada", protocoloGrupo: grupo });
      if (qt && f.pre) await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: "Hemograma + bioquímica (pré-quimio)", tipo: "Exame", categoria: "Exame pré-quimio", data: somaDias(data, -2), sessao: data, obs: "Coletar de 48 a 72 h antes da sessão", status: "Agendada", protocoloGrupo: grupo });
    }
    toast(n > 1 ? `${n} sessões criadas na agenda.` : "Aviso criado na agenda.");
  }, "Criar aviso");
  const alt = () => { const q = $("#ntCat").value === "Quimioterapia"; $("#ntPreL").style.display = q ? "" : "none"; };
  $("#ntCat").onchange = alt; alt();
  $("#ntTit").oninput = (e) => { const q = QUIMIOTERAPICOS.find((x) => x.nome === e.target.value); if (q) $("#ntCada").value = q.cada; };
}


// Quimioterapia: escolhe o quimioterápico (injetável ou oral feito na clínica), a data da 1ª sessão, quantas sessões e o intervalo. Gera as sessões na agenda
// (tipo Notificação / categoria Quimioterapia, que já entra na régua de lembretes) e, se marcado, o hemograma + bioquímica antes de cada sessão e o hemograma de controle depois.
function modalQuimio(p) {
  const inj = QUIMIOTERAPICOS.filter((q) => q.via !== "Oral"), ora = QUIMIOTERAPICOS.filter((q) => q.via === "Oral");
  abrirModal(`Quimioterapia / Imunoterapia — ${p.nome}`, `
    <label>Tipo de tratamento<select name="trat"><option>Quimioterapia</option><option>Imunoterapia</option></select></label>
    <label>Quimioterápico / imunoterápico<select name="drug" id="qtDrug" required><option value="">— escolha —</option><optgroup label="Injetáveis">${inj.map((q) => `<option>${esc(q.nome)}</option>`).join("")}</optgroup><optgroup label="Orais (feitos na clínica)">${ora.map((q) => `<option>${esc(q.nome)}</option>`).join("")}</optgroup><option value="__outro">Outro (digitar)…</option></select></label>
    <label id="qtOutroL" class="hidden">Nome do quimioterápico<input name="outro" id="qtOutro"></label>
    <p class="small" id="qtAviso" style="color:var(--vermelho);margin:0"></p>
    <label>Data da 1ª sessão<input type="date" name="data" id="qtData" required value="${hoje()}"></label>
    <b class="small">Como se repete?</b>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0" id="qtRep"><button type="button" class="btn small" data-c="7">Toda semana (7 dias)</button><button type="button" class="btn small" data-c="14">A cada 14 dias</button><button type="button" class="btn small" data-c="21">A cada 21 dias</button><button type="button" class="btn small" data-c="28">A cada 28 dias</button><button type="button" class="btn small" data-c="3">A cada 3 dias</button><button type="button" class="btn small" data-c="1">Dias seguidos</button><button type="button" class="btn small" data-c="var">📅 Dias variados (escolho as datas)</button></div>
    <div class="duas" id="qtAuto"><label>Quantos ciclos (repetições)<input type="number" min="1" name="n" id="qtN" value="4"></label><label>Repetir o ciclo a cada (dias, contando da 1ª aplicação)<input type="number" min="1" name="cada" id="qtCada" value="21"></label></div>
    <label id="qtBlocoL">Dias seguidos em cada ciclo (1 = só um dia; 2, 3, 4, 5… = aplicação em dias seguidos)<input type="number" min="1" max="14" id="qtBloco" value="1"></label>
    <label id="qtSnapL" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="qtSnap" checked> Marcar sempre em <b>quarta ou sexta-feira</b> (dias de quimioterapia da clínica) — desmarque para usar as datas exatas</label>
    <div id="qtVarL" class="hidden duas"><label>Adicionar uma data<input type="date" id="qtVarD"></label><button type="button" class="btn" id="qtVarB" style="align-self:end">+ data</button></div>
    <div class="card" style="padding:8px;margin:6px 0"><b class="small">Sessões que serão criadas</b> <span class="muted small" id="qtCont"></span> <span class="muted small">— você pode ajustar cada data:</span><div id="qtLista"></div></div>
    <div class="card" style="padding:8px"><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pre" id="qtPre" checked> 🩸 Avisar o tutor para fazer hemograma + bioquímica <b>antes</b> de cada sessão — <b>72 h e 48 h antes da sessão</b><input type="hidden" name="preDias" value="3"></label>
    <p class="small muted" id="qtPreNota" style="margin:0 0 6px">Duas mensagens (72 h e 48 h antes): a sessão está programada e é importante fazer os exames de sangue entre 72 e 48 h antes e nos enviar. Só na 1ª sessão de cada bloco de dias seguidos.</p>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="acomp" checked> 💬 Perguntar ao tutor <b>como o paciente está</b> depois de cada sessão — dias depois: <input name="acDias" value="1, 4" style="width:110px"> <span class="small muted">(1 = 24 h depois, 4 = 4 dias depois; se cair no domingo, vai para a segunda)</span></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pos"> Marcar hemograma de controle <b>depois</b> de cada sessão — <input type="number" name="posDias" min="1" value="7" style="width:60px"> dia(s) depois</label></div>
    <p class="small" id="qtSeg" style="color:#b25e00;margin:0"></p>
    <label>Observação<input name="obs"></label>
    <p class="muted small">Aqui só se registra o <b>nome do medicamento</b> e as datas (sem dose, via ou horário). O intervalo e os avisos são sugestões — confirme com o oncologista. As datas podem ser mudadas depois (se uma sessão atrasar, as próximas são recalculadas ao concluir). Os avisos ao tutor saem em Mensagens do dia.</p>`,
  async (f) => {
    const nome = f.drug === "__outro" ? f.outro.trim() : f.drug; if (!nome) throw new Error("Escolha o quimioterápico.");
    const ds = [...new Set(S.filter(Boolean))].sort(); if (!ds.length) throw new Error("Não há nenhuma sessão: escolha a repetição ou adicione as datas.");
    const n = ds.length, grupo = "qt-" + Date.now(), domPara = (d, dir) => (new Date(d + "T12:00:00").getDay() === 0 ? somaDias(d, dir) : d); // domingo: avisos posteriores vão para a segunda; os anteriores, para o sábado
    for (const [k, data] of ds.entries()) {
      const gapAntes = k === 0 ? 99 : difDias(ds[k - 1], data), gapDepois = k === n - 1 ? 99 : difDias(data, ds[k + 1]); // dias seguidos: sem exame antes e pergunta "como está" só depois da última do bloco
      await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: n > 1 ? `${nome} — sessão ${k + 1}/${n}` : nome, tipo: "Notificação", categoria: "Quimioterapia", trat: f.trat || "Quimioterapia", data, obs: f.obs, marco: n > 1 ? (k === 0 ? "primeira" : k === n - 1 ? "ultima" : k === n - 2 ? "penultima" : "") : "", ordemSessao: k + 1, totalSessoes: n, status: "Agendada", protocoloGrupo: grupo });
      if (f.pre && gapAntes > 1) for (const h of [72, 48]) await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: `Hemograma + bioquímica (pré-quimio, aviso ${h} h)`, tipo: "Exame", categoria: "Exame pré-quimio", modelo: "preexame", trat: f.trat || "Quimioterapia", horas: h, umaVez: true, data: domPara(somaDias(data, h === 72 ? -3 : -2), -1), sessao: data, obs: `Antes da sessão ${k + 1} (${nome})`, status: "Agendada", protocoloGrupo: grupo });
      if (f.acomp && gapDepois > 1) for (const dd of String(f.acDias || "").split(/[,; ]+/).map(Number).filter((z) => z > 0))
        await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: `Como está o paciente (${dd === 1 ? "24 h" : dd === 3 ? "72 h" : dd + " dias"} após a quimio)`, tipo: "Notificação", categoria: "Pós-quimio", modelo: "posquimio", trat: f.trat || "Quimioterapia", apos: dd, umaVez: true, data: domPara(somaDias(data, dd), 1), sessao: data, obs: `Após a sessão ${k + 1} (${nome})`, status: "Agendada", protocoloGrupo: grupo });
      if (f.pos) await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: `Hemograma de controle (após ${nome})`, tipo: "Exame", categoria: "Exame de acompanhamento", data: somaDias(data, Math.max(1, Number(f.posDias || 7))), sessao: data, obs: `Depois da sessão ${k + 1}`, status: "Agendada", protocoloGrupo: grupo });
    }
    toast(`${n} sessão(ões) de quimioterapia na agenda.`);
  }, "Criar na agenda");
  const DS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], dow = (d) => new Date(d + "T12:00:00").getDay(), ehQS = (d) => [3, 5].includes(dow(d));
  const encaixa = (d) => { for (const o of [0, 1, -1, 2, -2, 3, -3]) { const c = somaDias(d, o); if (ehQS(c)) return c; } return d; }; // quarta ou sexta mais próxima
  let S = [], variados = false, base = null;
  const desenha = () => { S.sort(); const seg = S.some((d, i) => i && difDias(S[i - 1], d) <= 1);
    $("#qtCont").textContent = `(${S.length})`; $("#qtSeg").textContent = seg ? "Há sessões em dias seguidos: não pede exame antes dessas sessões; as perguntas “como está” saem só depois da última do bloco." : "";
    $("#qtLista").innerHTML = S.map((d, i) => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><b style="width:28px">${i + 1}ª</b><input type="date" value="${esc(d)}" data-i="${i}" style="width:auto"> <span class="small ${ehQS(d) ? "" : "muted"}" style="min-width:70px">${DS[dow(d)]}${ehQS(d) ? " ✔" : ""}</span><button type="button" class="btn small danger" data-x="${i}">✕</button></div>`).join("") || `<p class="muted small">Nenhuma sessão ainda.</p>`; };
  const gera = () => { if (variados) return desenha(); const d0 = $("#qtData").value; if (!d0) return; const cada = Math.max(1, Number($("#qtCada").value || 1)), n = Math.min(60, Math.max(1, Number($("#qtN").value || 1)));
    const bl = Math.max(1, Math.min(14, Number($("#qtBloco").value || 1))); S = [];
    for (let c = 0; c < n; c++) { const ini = $("#qtSnap").checked && cada > 1 && bl === 1 ? encaixa(somaDias(d0, c * cada)) : somaDias(d0, c * cada); for (let b = 0; b < bl; b++) S.push(somaDias(ini, b)); }
    S = [...new Set(S)]; desenha(); };
  const modo = (v2) => { variados = v2; $("#qtAuto").classList.toggle("hidden", v2); $("#qtSnapL").classList.toggle("hidden", v2); $("#qtBlocoL").classList.toggle("hidden", v2); $("#qtVarL").classList.toggle("hidden", !v2); if (v2) S = []; gera(); };
  $("#qtRep").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const c = b.dataset.c;
    if (c === "var") return modo(true); if (variados) modo(false);
    if (c === "sug") { const q = QUIMIOTERAPICOS.find((x) => x.nome === $("#qtDrug").value); if (!q) return toast("Escolha o quimioterápico primeiro."); $("#qtCada").value = q.cada; } else $("#qtCada").value = c;
    gera(); };
  ["qtData", "qtN", "qtCada", "qtBloco"].forEach((id) => ($("#" + id).oninput = gera)); $("#qtSnap").onchange = gera;
  $("#qtVarB").onclick = () => { const d = $("#qtVarD").value; if (!d) return toast("Escolha a data."); if (!S.includes(d)) S.push(d); $("#qtVarD").value = ""; desenha(); };
  $("#qtLista").onchange = (e) => { const i = e.target.dataset?.i; if (i !== undefined) { S[Number(i)] = e.target.value; desenha(); } };
  $("#qtLista").onclick = (e) => { const x = e.target.closest("[data-x]"); if (x) { S.splice(Number(x.dataset.x), 1); desenha(); } };
  $("#qtDrug").onchange = (e) => { const q = QUIMIOTERAPICOS.find((x) => x.nome === e.target.value); $("#qtOutroL").classList.toggle("hidden", e.target.value !== "__outro");
    if (q) { $("#qtCada").value = q.cada; } $("#qtAviso").textContent = q?.aviso || ""; gera(); };
  gera();
}

// Exames seriados: um roteiro com vários exames (ou o mesmo exame várias vezes), cada um com sua data. Dá para gerar uma repetição e/ou adicionar linha por linha.
function modalSeriados(p) {
  const R = [], sug = ["Hemograma", "Bioquímica (ALT, FA, ureia, creatinina)", "Hemograma + bioquímica", "Ultrassom abdominal", "Radiografia de tórax", "Eletrocardiograma", "Ecocardiograma", "Urinálise", "Pressão arterial", "Citologia"];
  abrirModal(`Exames seriados — ${p.nome}`, `
    <p class="small muted">Monte o roteiro: o exame e a data de cada um. Ex.: hemograma hoje, de novo daqui a 7 dias, depois ultrassom em 30 dias.</p>
    <datalist id="dlSer">${sug.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
    <div class="card" style="padding:8px;background:#f5f8fd"><b class="small">Repetir um exame de uma vez</b>
      <div class="duas"><label>Exame<input id="srNome" list="dlSer" placeholder="ex.: Hemograma"></label><label>Primeira data<input type="date" id="srIni" value="${hoje()}"></label></div>
      <div class="duas"><label>A cada (dias)<input type="number" min="1" id="srCada" value="7"></label><label>Quantas vezes<input type="number" min="1" id="srQtd" value="4"></label></div>
      <button type="button" class="btn" id="srGer">➕ Gerar datas</button></div>
    <div class="duas" style="margin-top:8px"><label>Ou adicionar um exame à mão<input id="srNome2" list="dlSer" placeholder="ex.: Ultrassom abdominal"></label><label>Data<input type="date" id="srData2"></label></div>
    <button type="button" class="btn" id="srAdd">+ Adicionar ao roteiro</button>
    <h4 style="margin:10px 0 4px">Roteiro <span class="muted small" id="srCont"></span></h4><div id="srLista"></div>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="avisar" checked> Avisar o tutor por WhatsApp (entra em Mensagens do dia)</label>
    <label>Observação (vale para todos)<input name="obs"></label>`,
  async (f) => {
    if (!R.length) throw new Error("Coloque pelo menos um exame no roteiro.");
    if (R.some((x) => !x.nome.trim() || !x.data)) throw new Error("Todo exame do roteiro precisa de nome e data.");
    const ord = [...R].sort((a, b) => a.data.localeCompare(b.data)), grupo = "sr-" + Date.now(), tot = {}, cont = {}; ord.forEach((x) => (tot[norm(x.nome)] = (tot[norm(x.nome)] || 0) + 1));
    for (const [i, x] of ord.entries()) { const k = norm(x.nome); cont[k] = (cont[k] || 0) + 1;
      await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: tot[k] > 1 ? `${x.nome.trim()} (${cont[k]}/${tot[k]})` : x.nome.trim(), tipo: "Exame", categoria: "Exame seriado", data: x.data, obs: [x.obs, f.obs].filter(Boolean).join(" · "), ordem: i + 1, protocoloGrupo: grupo, status: "Agendada", ...(f.avisar ? {} : { semLembrete: true }) }); }
    toast(`${ord.length} exame(s) do roteiro na agenda.`);
  }, "Salvar roteiro");
  $("#modal .modal-card").style.width = "min(780px,100%)";
  const des = () => { R.sort((a, b) => (a.data || "9").localeCompare(b.data || "9")); $("#srCont").textContent = `(${R.length} exame${R.length === 1 ? "" : "s"})`;
    $("#srLista").innerHTML = R.map((x, i) => `<div class="card" data-i="${i}" style="margin:4px 0;padding:6px;display:grid;grid-template-columns:28px 2fr 1fr 1.5fr auto;gap:6px;align-items:center"><b>${i + 1}º</b><input data-k="nome" list="dlSer" value="${esc(x.nome)}"><input type="date" data-k="data" value="${esc(x.data)}"><input data-k="obs" placeholder="observação" value="${esc(x.obs || "")}"><button type="button" class="btn small danger" data-del="${i}">✕</button></div>`).join("") || `<p class="muted small">Nenhum exame ainda.</p>`; };
  des();
  const corpo = $("#modalCorpo");
  corpo.onkeydown = (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); };
  corpo.oninput = (e) => { const k = e.target.dataset?.k; if (k) R[Number(e.target.closest("[data-i]").dataset.i)][k] = e.target.value; };
  corpo.onchange = (e) => { if (e.target.dataset?.k === "data") des(); };
  corpo.onclick = (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.del !== undefined) { R.splice(Number(b.dataset.del), 1); return des(); }
    if (b.id === "srGer") { const nome = $("#srNome").value.trim(), ini = $("#srIni").value; if (!nome || !ini) return toast("Digite o exame e a primeira data."); const n = Math.min(60, Math.max(1, Number($("#srQtd").value || 1))), cada = Math.max(1, Number($("#srCada").value || 1));
      for (let k = 0; k < n; k++) R.push({ nome, data: somaDias(ini, k * cada), hora: "", obs: "" }); return des(); }
    if (b.id === "srAdd") { const nome = $("#srNome2").value.trim(), data = $("#srData2").value; if (!nome || !data) return toast("Digite o exame e escolha a data."); R.push({ nome, data, hora: "", obs: "" }); $("#srNome2").value = ""; $("#srData2").value = ""; return des(); } };
}

// Pós-operatório: a partir da alta, mensagens padronizadas ao tutor (como está o paciente e retirada de pontos). Uma vez cada, no dia certo, na lista de Mensagens do dia.
// Lembrete de retorno / procedimento: escreve só o que o paciente deve fazer e a(s) data(s). Avisos ao tutor: 5 dias antes, no dia, 10 dias e 1 mês de atraso.
function modalLembrete(p) {
  const D = [], sug = ["Eletroquimioterapia", "Reavaliação oncológica", "Check-up geral", "Retorno cardiológico", "Retorno para reavaliação", "Exames de controle", "Retirada de pontos", "Limpeza dentária"];
  const somaMeses = (iso, m) => { const d = new Date(iso + "T12:00:00"); d.setMonth(d.getMonth() + m); return d.toISOString().slice(0, 10); };
  abrirModal(`Lembrete — ${p.nome}`, `
    <label>O que o paciente deve fazer?<input name="texto" required list="dlLem" placeholder="ex.: Eletroquimioterapia / Reavaliação oncológica"></label><datalist id="dlLem">${sug.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
    <div class="card" style="padding:8px;background:#f5f8fd"><b class="small">Quando?</b>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${[["+15 dias", "d", 15], ["+1 mês", "m", 1], ["+2 meses", "m", 2], ["+3 meses", "m", 3], ["+6 meses", "m", 6], ["+12 meses", "m", 12]].map(([t, k, n]) => `<button type="button" class="btn small" data-rel="${k}|${n}">${t}</button>`).join("")}</div>
      <div class="duas"><label>A partir de<input type="date" id="lmBase" value="${hoje()}"></label><label>Ou escolha uma data<input type="date" id="lmData"></label></div><button type="button" class="btn small" id="lmAdd">+ adicionar esta data</button>
      <div id="lmLista" style="margin-top:6px"></div></div>
    <label>Observação (opcional)<input name="obs" placeholder="ex.: lembrar do jejum"></label>
    <p class="muted small">O tutor recebe a mensagem em <b>Mensagens do dia</b>: <b>5 dias antes</b>, <b>no dia</b>, <b>10 dias depois</b> (se atrasar) e <b>1 mês depois</b>. Quando o paciente fizer, marque ✔ Feito na Agenda geral e os avisos param.</p>`,
  async (f) => { const ds = [...new Set(D)].sort(); if (!ds.length) throw new Error("Escolha pelo menos uma data.");
    const g = "lm-" + Date.now();
    for (const data of ds) await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: f.texto.trim(), tipo: "Notificação", categoria: "Lembrete", modelo: "lembrete", data, obs: f.obs.trim(), status: "Agendada", lembreteGrupo: g });
    toast(`${ds.length} lembrete(s) criado(s).`); }, "Criar lembrete");
  const des = () => { D.sort(); $("#lmLista").innerHTML = D.map((d, i) => `<span class="tag neutro" style="margin:2px">${fmtData(d)} <a href="#" data-x="${i}">✕</a></span>`).join("") || `<span class="muted small">Nenhuma data ainda.</span>`; };
  $("#modalCorpo").onclick = (e) => { const r = e.target.closest("[data-rel]"), x = e.target.closest("[data-x]");
    if (r) { const [k, n] = r.dataset.rel.split("|"), b = $("#lmBase").value || hoje(), d = k === "m" ? somaMeses(b, Number(n)) : somaDias(b, Number(n)); if (!D.includes(d)) D.push(d); des(); }
    if (x) { e.preventDefault(); D.splice(Number(x.dataset.x), 1); des(); } };
  $("#lmAdd").onclick = () => { const d = $("#lmData").value; if (!d) return toast("Escolha a data."); if (!D.includes(d)) D.push(d); $("#lmData").value = ""; des(); };
  des();
}

function modalTeste(p) {
  abrirModal(`Teste antes da vacina — ${p.nome}`, `<label>Teste<select name="teste"><option>FIV/FeLV (teste rápido)</option><option>Dirofilariose (teste rápido / 4DX)</option><option value="__o">Outro</option></select></label>
    <label>Se for outro, qual?<input name="outro"></label><label>Antes de qual vacina?<input name="vacina" placeholder="ex.: 1ª dose de FeLV / ProHeart"></label>
    <label>Data do teste<input type="date" name="data" required value="${hoje()}"></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="avisar"> Avisar o tutor</label>
    <p class="muted small">Fica na agenda e na lista do paciente como lembrete para a equipe: realizar o teste ANTES de vacinar. Pode ser no mesmo dia da vacina.</p>`,
  async (f) => { const t = f.teste === "__o" ? (f.outro || "").trim() : f.teste; if (!t) throw new Error("Diga qual é o teste.");
    await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: `Realizar teste ${t}${f.vacina ? " antes da vacina " + f.vacina : ""}`, tipo: "Exame", categoria: "Teste pré-vacina", data: f.data, status: "Agendada", ...(f.avisar ? {} : { semLembrete: true }) }); toast("Teste na agenda."); }, "Salvar");
}
function modalPosOp(p) {
  const PAD = [{ d: 1, t: "posop", n: "24 h depois da alta — como está o paciente" }, { d: 3, t: "posop", n: "72 h depois — como está o paciente" }, { d: 5, t: "posop", n: "5 dias depois — como está o paciente" }, { d: 10, t: "pontos", n: "10 dias depois — já perto de retirar os pontos" }, { d: 15, t: "pontos2", n: "15 dias depois — hora de retirar os pontos" }];
  abrirModal(`Pós-operatório — ${p.nome}`, `
    <div class="duas"><label>Procedimento realizado<input name="proc" required placeholder="ex.: castração, mastectomia"></label><label>Data da alta<input type="date" name="data" required value="${hoje()}"></label></div>
    <h4 style="margin:8px 0 4px">Mensagens ao tutor</h4>
    ${PAD.map((x, i) => `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="m${i}" checked> <input type="number" min="1" name="d${i}" value="${x.d}" style="width:60px"> dia(s) depois — <span class="small">${esc(x.n.replace(/^[^—]+— /, ""))}</span></label>`).join("")}
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pontos" checked> Este procedimento tem pontos para retirar (desmarque se não tiver: as 2 mensagens de pontos não são criadas)</label>
    <p class="muted small">Cada mensagem aparece uma vez, no dia, em Vacinas → Mensagens do dia (filtro “Pós-operatório”). Você pode mudar os dias acima.</p>`,
  async (f) => { let n = 0;
    for (const [i, x] of PAD.entries()) { if (!f["m" + i] || (!f.pontos && x.t !== "posop")) continue; const dd = Math.max(1, Number(f["d" + i] || x.d));
      await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: x.t === "posop" ? `Como está o paciente (${dd} dia(s) após a alta — ${f.proc.trim()})` : `Retirada de pontos (${f.proc.trim()})`, tipo: "Notificação", categoria: "Pós-operatório", modelo: x.t, umaVez: true, procedimento: f.proc.trim(), data: somaDias(f.data, dd), sessao: f.data, status: "Agendada", protocoloGrupo: "po-" + f.data + "-" + norm(f.proc).slice(0, 12) }); n++; }
    toast(`${n} mensagem(ns) de pós-operatório programada(s).`); }, "Programar mensagens");
}

/* ================= VALIDADES ================= */
// Tira uma quantidade de UM lote (validade) do estoque central ou de uma sala e dá o destino: consumido, limbo ou descartado.
async function destinarLote({ prod, local, validade, qtd, destino, resp, obs }) {
  qtd = Number(qtd);
  await runTransaction(db, async (t) => {
    const pref = doc(db, "produtos", prod.id), pd = (await t.get(pref)).data() || {};
    const sref = local === "estoque" ? null : doc(db, "salas", local, "itens", prod.id), sd = sref ? (await t.get(sref)).data() : null;
    const tirar = (lotes) => { const l = (lotes || []).map((x) => ({ ...x })), e = l.find((x) => x.validade === validade); if (!e || Number(e.qtd) < qtd) throw new Error(`Não há ${qtd} com a validade ${fmtData(validade)}.`); e.qtd = Number(e.qtd) - qtd; return l.filter((x) => Number(x.qtd) > 0); };
    const upd = {};
    if (sref) t.update(sref, { lotes: tirar(sd?.lotes) }); else upd.lotesEstoque = tirar(pd.lotesEstoque);
    if (destino === "limbo") upd.lotesLimbo = addLote(pd.lotesLimbo, qtd, validade);
    if (Object.keys(upd).length) t.update(pref, upd);
  });
  await log({ tipo: destino === "consumido" ? "consumo" : destino === "limbo" ? "limbo" : "descarte", produtoId: prod.id, produtoNome: prod.nome, qtd, validade, local, responsavel: resp, obs: obs || "" });
}

async function resumoDestinos() {
  const s = await getDocs(query(collection(db, "movimentos"), where("data", ">=", Timestamp.fromDate(new Date(Date.now() - 90 * 864e5)))));
  const m = {}; s.docs.map((d) => d.data()).filter((x) => ["consumo", "descarte", "limbo"].includes(x.tipo)).forEach((x) => { const r = (m[x.produtoId || x.produtoNome] ??= { nome: x.produtoNome, consumo: 0, descarte: 0, limbo: 0 }); r[x.tipo] += Number(x.qtd || 0); });
  const rows = Object.values(m).map((r) => ({ ...r, perda: r.descarte + r.limbo, pct: Math.round(((r.descarte + r.limbo) / ((r.consumo + r.descarte + r.limbo) || 1)) * 100) })).sort((a, b) => b.pct - a.pct || b.perda - a.perda);
  const box = $("#vlDest"); if (!box) return;
  box.innerHTML = `<div class="tabela-wrap"><table><thead><tr><th>Produto</th><th>Consumido</th><th>Descartado</th><th>Limbo</th><th>% de perda</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.nome)}</td><td>${r.consumo}</td><td>${r.descarte}</td><td>${r.limbo}</td><td><span class="tag ${r.pct >= 30 ? "critico" : r.pct > 0 ? "alerta" : "ok"}">${r.pct}%</span></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Ainda sem registros. Eles aparecem conforme você faz as reposições e retiradas.</td></tr>`}</tbody></table></div>`;
}
let valFiltro = "todos", valLocal = "";
async function telaValidades(v) {
  await carregarProdutos();
  const linhas = [], add = (p, local, l) => { if (!p || !l?.validade || !(Number(l.qtd) > 0)) return; linhas.push({ p, local, l, dias: difDias(hoje(), fimMes(l.validade)) }); };
  produtos.forEach((p) => (p.lotesEstoque || []).forEach((l) => add(p, "estoque", l)));
  const snaps = await Promise.all(SALAS.map((s) => getDocs(collection(db, "salas", s.id, "itens"))));
  snaps.forEach((sn, i) => sn.docs.forEach((d) => { const p = produtos.find((x) => x.id === d.id); (d.data().lotes || []).forEach((l) => add(p, SALAS[i].id, l)); }));
  const faixa = (x) => (x.dias < 0 ? "vencidos" : x.dias <= 10 ? "10d" : x.dias <= 30 ? "1m" : x.dias <= 90 ? "3m" : "ok");
  const F = [["vencidos", "🔴 Já venceram", "critico"], ["10d", "🟠 Vencem em até 10 dias", "alerta"], ["1m", "🟡 Vencem em até 1 mês", "alerta"], ["3m", "🔵 Vencem em até 3 meses", "neutro"]];
  const cont = (k) => linhas.filter((x) => faixa(x) === k && (!valLocal || x.local === valLocal)).reduce((s, x) => s + Number(x.l.qtd), 0);
  const lista = linhas.filter((x) => faixa(x) !== "ok" && (valFiltro === "todos" || faixa(x) === valFiltro) && (!valLocal || x.local === valLocal)).sort((a, b) => a.dias - b.dias);
  v.innerHTML = `<div class="barra"><h2>Validades</h2><select id="vlLocal"><option value="">Estoque central + todas as salas</option><option value="estoque">Só estoque central</option>${SALAS.map((s) => `<option value="${s.id}">${esc(s.nome)}</option>`).join("")}</select><button class="btn" onclick="print()">🖨 Imprimir</button></div>
    <div class="cards">${F.map(([k, t]) => `<button class="card ${valFiltro === k ? "ativo" : ""}" data-f="${k}" style="text-align:left;cursor:pointer"><div class="muted small">${t}</div><div style="font-size:26px;font-weight:700">${cont(k)}</div><div class="muted small">unidades</div></button>`).join("")}<button class="card ${valFiltro === "todos" ? "ativo" : ""}" data-f="todos" style="text-align:left;cursor:pointer"><div class="muted small">Ver tudo</div><div style="font-size:26px;font-weight:700">${lista.length}</div><div class="muted small">lotes</div></button></div>
    <p class="muted small">A validade vale até o fim do mês. Em “Retirar”, escolha: <b>consumido</b>, <b>limbo</b> ou <b>descartado</b> — o histórico fica registrado.</p>
    <div class="tabela-wrap"><table><thead><tr><th></th><th>Produto</th><th>Onde</th><th>Qtd.</th><th>Validade</th><th>Situação</th><th></th></tr></thead><tbody>${lista.map((x, i) => `<tr><td>${fotoTag(x.p).replace('class="foto"', 'class="foto foto-g"')}</td><td><b>${esc(x.p.nome)}</b>${x.p.controlado ? ' <span class="tag critico">🔒</span>' : ""}</td><td>${x.local === "estoque" ? "Estoque central" : esc(nomeSala(x.local))}</td><td><b>${x.l.qtd}</b></td><td>${fmtData(x.l.validade)}</td>
      <td><span class="tag ${F.find(([k]) => k === faixa(x))[2]}">${x.dias < 0 ? `venceu há ${-x.dias} dia(s)` : x.dias === 0 ? "vence hoje" : `vence em ${x.dias} dia(s)`}</span></td><td><button class="btn small primary" data-r="${i}">Retirar</button></td></tr>`).join("") || `<tr><td colspan="7" class="muted">Nada nessa faixa. 👍</td></tr>`}</tbody></table></div>
    <h3>O que aconteceu com os itens (últimos 90 dias)</h3><p class="muted small">Consumido = uso normal (demanda real, vale continuar comprando). Descartado e limbo = perda. Quanto maior o % de perda, mais vale rever a quantidade comprada.</p><div id="vlDest" class="muted">Carregando…</div>`;
  resumoDestinos();
  $("#vlLocal").value = valLocal; $("#vlLocal").onchange = (e) => { valLocal = e.target.value; render(); };
  v.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { valFiltro = b.dataset.f; render(); }));
  v.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { const x = lista[b.dataset.r];
    abrirModal(`Retirar — ${x.p.nome}`, `<p class="small">${x.local === "estoque" ? "Estoque central" : esc(nomeSala(x.local))} · lote ${fmtData(x.l.validade)} · disponível <b>${x.l.qtd}</b></p>
      <label>O que fazer?<select name="destino"><option value="${x.dias < 0 ? "limbo" : "consumido"}">${x.dias < 0 ? "Enviar ao limbo" : "Consumido"}</option>${x.dias < 0 ? "" : '<option value="limbo">Enviar ao limbo</option>'}${x.dias < 0 ? '<option value="consumido">Consumido</option>' : ""}<option value="descartado">Descartado</option></select></label>
      <div class="duas"><label>Quantidade<input type="number" min="1" max="${x.l.qtd}" name="qtd" required value="${x.l.qtd}"></label><label>Quem fez<input name="resp" required value="${esc(usuario.nome)}"></label></div>
      ${x.p.controlado ? `<div class="aviso-ctrl">🔒 Controlado: registre no livro. <label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" name="livro" required> Já anotei no livro</label></div>` : ""}
      <label>Observação<input name="obs"></label>`,
    async (f) => { if (Number(f.qtd) > Number(x.l.qtd)) throw new Error("Quantidade maior que a do lote."); await destinarLote({ prod: x.p, local: x.local, validade: x.l.validade, qtd: f.qtd, destino: f.destino, resp: f.resp, obs: f.obs }); toast("Registrado."); }, "Confirmar"); }));
}

/* ---------- Recalcular datas quando algo atrasa ---------- */
const difDias = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5); // b − a, em dias
// Item previsto para it.data foi feito em dataReal: empurra (ou adianta) os próximos do mesmo acompanhamento pelo mesmo número de dias.
async function deslocarSeguintes(it, dataReal) {
  const delta = difDias(it.data, dataReal);
  if (!delta || !it.protocoloGrupo) return 0;
  let n = 0;
  for (const d of (await getDocs(query(collection(db, "vacinacoes"), where("petId", "==", it.petId)))).docs) { const x = d.data();
    if (d.id === it.id || x.protocoloGrupo !== it.protocoloGrupo || x.status !== "Agendada" || x.data <= it.data) continue;
    if ((it.tipo || "Vacina") === "Vacina" && x.vacina !== it.vacina) continue;
    await updateDoc(d.ref, { data: somaDias(x.data, delta), ...(x.sessao ? { sessao: somaDias(x.sessao, delta) } : {}), ajustadoEm: hoje(), ajustadoPor: usuario.nome }); n++; }
  return n;
}
function modalConcluir(it) {
  abrirModal(`Concluir — ${it.vacina}`, `<p>Previsto para <b>${fmtData(it.data)}</b>.</p><label>Data em que foi feito de verdade<input type="date" name="data" required value="${hoje()}"></label>
    <p class="muted small">Se a data for diferente da prevista, fica registrado o atraso e as próximas datas deste acompanhamento (sessões, doses, exames) são recalculadas.</p>`,
  async (f) => { const dif = difDias(it.data, f.data);
    await updateDoc(doc(db, "vacinacoes", it.id), { status: "Realizada", data: f.data, dataPrevista: it.data, atrasoDias: Math.max(0, dif), realizadoEm: f.data, atualizadoPor: usuario.nome });
    const n = await deslocarSeguintes(it, f.data); toast(n ? `Concluído. ${n} data(s) seguinte(s) recalculada(s).` : "Concluído."); }, "Concluir");
}


/* ================= ANÁLISE DA AGENDA (resumo do dia, faltas, retornos repetidos, serviços frequentes) ================= */
async function analiseAgenda(el, A, vacs, pets) {
  const h = hoje(), ag = (await getDocs(collection(db, "agendaAtend")).catch(() => ({ docs: [] }))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const dif = (x, y) => Math.abs(difDias(x, y)), k = (x) => norm(`${x.pet || ""}|${x.tutor || ""}`), nome = (x) => `${x.pet || "?"} <span class="muted small">(${esc(x.tutor || "")})</span>`;
  const abertos = A.filter((x) => !x.feito), dia = abertos.filter((x) => x.data === h), atr = abertos.filter((x) => x.data < h);
  const porTipo = {}; dia.forEach((x) => (porTipo[x.tipo] = (porTipo[x.tipo] || 0) + 1));
  const agrup = (L, f) => { const m = {}; L.forEach((x) => (m[k(x)] ??= []).push(x)); return Object.values(m).filter(f); };
  const d90 = addDias(-90), faltas = agrup(ag.filter((x) => x.status === "Faltou" && x.data >= d90), (g) => g.length >= 1).sort((x, y) => y.length - x.length);
  // retorno marcado mais de uma vez em 30 dias (consultas com "retorno" no procedimento + lembretes de retorno)
  const ret = [...ag.filter((x) => x.status !== "Cancelado" && /retorno/i.test(x.procedimento || "")).map((x) => ({ pet: x.pet, tutor: x.tutor, data: x.data })), ...A.filter((x) => x.tipo === "Lembrete / retorno" && !x.cancelado).map((x) => ({ pet: x.pet, tutor: x.tutor, data: x.data }))];
  const retRep = agrup(ret, (g) => g.some((a1, i) => g.some((b, j) => i < j && dif(a1.data, b.data) <= 30)));
  const m2 = {}; ag.filter((x) => x.status !== "Cancelado" && x.data >= d90 && x.procedimento).forEach((x) => { const c = `${k(x)}|${norm(x.procedimento)}`; (m2[c] ??= []).push(x); });
  const repet = Object.values(m2).filter((g) => g.length >= 3).sort((x, y) => y.length - x.length);
  const card = (t, cor, corpo) => `<div class="card" style="padding:10px;border-left:5px solid ${cor};min-width:250px;flex:1">${`<b>${t}</b>`}<div class="small" style="margin-top:6px">${corpo}</div></div>`;
  el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px;margin:8px 0">
    ${card("📋 Resumo do dia", "#1565c0", `Hoje (${fmtData(h)}): <b>${dia.length}</b> a fazer · <b style="color:#c0392b">${atr.length}</b> atrasado(s)${Object.keys(porTipo).length ? "<br>" + Object.entries(porTipo).map(([t, n]) => `${esc(t)}: ${n}`).join(" · ") : ""}${new Date(h + "T12:00:00").getDay() === 0 ? "<br>☀️ Domingo: sem mensagens." : ""}`)}
    ${card("🚫 Faltas (90 dias)", "#c0392b", faltas.length ? faltas.slice(0, 8).map((g) => `${nome(g[0])}: <b>${g.length}</b> falta(s)${g.length >= 2 ? ' <span class="tag critico">repetida</span>' : ""}`).join("<br>") : "Nenhuma falta registrada. (Marque “Faltou” na Agenda de consultas.)")}
    ${card("🔁 Retorno marcado mais de 1 vez em 30 dias", "#e67e22", retRep.length ? retRep.slice(0, 8).map((g) => `${nome(g[0])}: ${g.length} retornos`).join("<br>") : "Nenhum caso.")}
    ${card("⭐ Mesmo serviço 3 ou mais vezes (90 dias)", "#1f9d55", repet.length ? repet.slice(0, 8).map((g) => `${nome(g[0])}: ${esc(g[0].procedimento)} — <b>${g.length}x</b>`).join("<br>") : "Nenhum caso.")}</div>`;
}

/* ================= AGENDA GERAL ================= */
// Junta tudo que está marcado (vacinas, medicações, quimio, exames de acompanhamento, pós-operatório, roteiro do ambulatório) em uma lista só, com busca.
let agF = { q: "", proc: "", vista: "abertos", de: "", ate: "", faixa: "" };
/* ================= QUIMIOTERAPIA E IMUNOTERAPIA ================= */
let qmF = { vis: "sessoes", faixa: "7", q: "" };
async function telaQuimio(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  const pm = Object.fromEntries(pets.map((p) => [p.id, p]));
  const S = vacs.filter((x) => x.categoria === "Quimioterapia" && x.status !== "Cancelada").map((x) => { const p = pm[x.petId] || {}; return { ...x, pet: x.petNome || p.nome || "", tutor: p.tutorNome || "", tel: p.whatsapp || p.telefone || "", feito: ["Realizada", "Aplicada"].includes(x.status), morto: !!(p.obito || p.tutorInativo) }; }).filter((x) => !x.morto);
  const t = hoje(), dsem = (d) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(d + "T12:00:00").getDay()];
  const lim = (n) => { const d = new Date(t + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const q = norm(qmF.q);
  const pass = (x) => !q || norm(`${x.pet} ${x.tutor} ${x.vacina}`).includes(q);
  const abertas = S.filter((x) => !x.feito).sort((x, y) => x.data.localeCompare(y.data));
  const nAtr = abertas.filter((x) => x.data < t).length;
  const FX = [["atr", `Atrasadas (${nAtr})`], ["0", "Hoje"], ["3", "3 dias"], ["7", "7 dias"], ["30", "30 dias"], ["todas", "Todas"]];
  const noFx = (x) => qmF.faixa === "atr" ? x.data < t : qmF.faixa === "todas" ? x.data >= t : x.data >= t && x.data <= lim(Number(qmF.faixa));
  const grupos = {}; S.forEach((x) => { (grupos[x.petId] = grupos[x.petId] || []).push(x); });
  const cards = Object.values(grupos).map((g) => { const ab = g.filter((x) => !x.feito).sort((a, b) => a.data.localeCompare(b.data)); if (!ab.length) return null; const fe = g.filter((x) => x.feito).sort((a, b) => b.data.localeCompare(a.data));
    return { g, p: g[0], ab, fe: fe[0], nf: fe.length, meds: [...new Set(g.map((x) => (x.vacina || "").replace(/\s*[—-]\s*sessão.*$/i, "")))].join(", ") }; }).filter(Boolean).filter((c) => pass(c.p)).sort((a, b) => a.ab[0].data.localeCompare(b.ab[0].data));
  const tab = qmF.vis === "sessoes"
    ? `<div class="tabs">${FX.map(([k, n]) => `<button class="${qmF.faixa === k ? "ativo" : ""}" data-fx="${k}">${n}</button>`).join("")}</div>
      <table><thead><tr><th>Data</th><th>Paciente</th><th>Tutor</th><th>Medicamento</th><th>Sessão</th><th></th></tr></thead><tbody>${abertas.filter(noFx).filter(pass).map((x) => `<tr${x.data < t ? ' style="background:#fdecec"' : x.data === t ? ' style="background:#e8f3ff"' : ""}><td><b>${fmtData(x.data)}</b> <span class="muted small">${dsem(x.data)}</span></td><td>${esc(x.pet)}</td><td>${esc(x.tutor || "—")}</td><td>${esc((x.vacina || "").replace(/\s*[—-]\s*sessão.*$/i, ""))}</td><td>${x.ordemSessao ? `${x.ordemSessao}/${x.totalSessoes}` : "—"}${x.marco === "ultima" ? " · última" : ""}</td><td><button class="btn small" data-ok="${x.id}">✔ Feito</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nenhuma sessão nesta faixa.</td></tr>`}</tbody></table>`
    : `<table><thead><tr><th>Paciente</th><th>Tutor</th><th>Medicamento</th><th>Feitas</th><th>Última</th><th>Próximas sessões</th></tr></thead><tbody>${cards.map((c) => `<tr><td><b>${esc(c.p.pet)}</b></td><td>${esc(c.p.tutor || "—")}</td><td>${esc(c.meds)}</td><td>${c.nf}/${c.g.length}</td><td>${c.fe ? fmtData(c.fe.data) : "—"}</td><td>${c.ab.slice(0, 3).map((x) => `<div${x.data < t ? ' style="color:#b3261e"' : ""}>${fmtData(x.data)} <span class="muted small">${dsem(x.data)}${x.ordemSessao ? ` · ${x.ordemSessao}/${x.totalSessoes}` : ""}</span></div>`).join("")}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nenhum paciente em tratamento.</td></tr>`}</tbody></table>`;
  v.innerHTML = `<div class="barra"><h2>💊 Quimioterapia e Imunoterapia</h2><input id="qmB" placeholder="🔎 Paciente, tutor ou medicamento" value="${esc(qmF.q)}"></div>
    <p class="muted small">Sessões programadas em Ambulatorial e Recepção → Programar atendimento → Quimio/imunoterapia. Para marcar novas sessões, use aquela tela.</p>
    <div class="tabs"><button class="${qmF.vis === "sessoes" ? "ativo" : ""}" data-vis="sessoes">📅 Próximas sessões</button><button class="${qmF.vis === "pacientes" ? "ativo" : ""}" data-vis="pacientes">🐾 Pacientes em tratamento (${cards.length})</button></div>${tab}`;
  $("#qmB").oninput = (e) => { qmF.q = e.target.value; const n = qmF.q.length; telaQuimio(v).then(() => { const i = $("#qmB"); i.focus(); i.setSelectionRange(n, n); }); };
  v.querySelectorAll("[data-vis]").forEach((b) => (b.onclick = () => { qmF.vis = b.dataset.vis; render(); }));
  v.querySelectorAll("[data-fx]").forEach((b) => (b.onclick = () => { qmF.faixa = b.dataset.fx; render(); }));
  v.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => modalConcluir(S.find((x) => x.id === b.dataset.ok))));
}
const agFaixaOk = (d, f) => { const h = hoje(); return !f || (f === "atrasados" ? d < h : f === "hoje" ? d === h : f === "prox3" ? d > h && d <= addDias(3) : f === "prox7" ? d > h && d <= addDias(7) : f === "prox30" ? d > h && d <= addDias(30) : true); };
async function telaAgenda(v) {
  const [pets, vacs, prog] = await Promise.all([carregarPets(), carregarVacinacoes(), getDocs(collection(db, "programados")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })))]);
  const pm = Object.fromEntries(pets.map((p) => [p.id, p]));
  const cat = (it) => it.categoria === "Lembrete" ? "Lembrete / retorno" : (["Quimioterapia", "Exame pré-quimio", "Pós-quimio"].includes(it.categoria) ? "Quimioterapia" : it.categoria === "Pós-operatório" ? "Pós-operatório" : it.categoria === "Ambulatório" || it.tipo === "Medicação" ? "Medicação" : it.categoria === "Exame seriado" || it.tipo === "Exame" ? "Exame" : (it.tipo || "Vacina") === "Vacina" ? "Vacina" : "Outros");
  const A = [
    ...vacs.filter((x) => x.status !== "Cancelada").map((x) => { const p = pm[x.petId] || {}; return { src: "vac", id: x.id, raw: x, data: x.data, hora: x.hora || "", pet: x.petNome || p.nome || "", tutor: p.tutorNome || "", cpf: p.tutorCpf || x.tutorCpf || "", tel: p.whatsapp || p.telefone || "", oque: x.vacina || "", tipo: cat(x), feito: ["Realizada", "Aplicada"].includes(x.status), obs: x.obs || "", prot: x.protocolo || "" }; }),
    ...prog.filter((x) => x.status !== "Cancelado").map((x) => ({ src: "prog", id: x.id, raw: x, data: x.data, hora: x.hora || "", pet: x.petNome || "", tutor: x.tutorNome || "", cpf: x.tutorCpf || "", tel: x.telefone || "", oque: x.descricao || "", tipo: x.tipo === "Medicação" ? "Medicação" : x.tipo === "Exame" ? "Exame" : "Ambulatório · " + (x.tipo || ""), feito: x.status === "Feito", obs: x.obs || "", prot: "" })),
  ];
  const TIPOS = [...new Set(A.map((a) => a.tipo))].sort();
  const lista = () => { const q = norm(agF.q), qd = soDig(agF.q);
    return A.filter((a) => (agF.vista === "todos" || (agF.vista === "feitos" ? a.feito : !a.feito)) && (!agF.proc || a.tipo === agF.proc) && (agF.vista === "feitos" || agFaixaOk(a.data, agF.faixa)) && (!agF.de || a.data >= agF.de) && (!agF.ate || a.data <= agF.ate)
      && (!q || norm(`${a.pet} ${a.tutor} ${a.oque} ${a.tipo} ${a.prot} ${a.obs}`).includes(q) || (qd.length >= 3 && soDig(`${a.cpf} ${a.tel}`).includes(qd))))
      .sort((x, y) => (agF.vista === "feitos" ? y.data.localeCompare(x.data) : x.data.localeCompare(y.data)) || (x.hora || "").localeCompare(y.hora || "")); };
  v.innerHTML = `<div class="barra"><h2>Análise da agenda</h2></div>
    <div id="agAnal"></div>
    <div class="card" style="padding:8px"><div class="duas"><label>🔎 Buscar por paciente, tutor, CPF, telefone ou procedimento<input id="agQ" value="${esc(agF.q)}" placeholder="ex.: Bob, Rita, 123.456…, quimio, vacina"></label>
    <label>Procedimento<select id="agP"><option value="">Todos</option>${opts(TIPOS, agF.proc)}</select></label></div>
    <div class="duas"><label>De<input type="date" id="agDe" value="${agF.de}"></label><label>Até<input type="date" id="agAte" value="${agF.ate}"></label></div></div>
    <div class="tabs" id="agFx">${[["", "Tudo a fazer"], ["atrasados", "🔴 Atrasados"], ["hoje", "🟡 Hoje"], ["prox3", "Próximos 3 dias"], ["prox7", "Próximos 7 dias"], ["prox30", "Próximos 30 dias"]].map(([k, n]) => `<button class="btn ${agF.vista !== "feitos" && agF.faixa === k ? "ativo" : ""}" data-fx="${k}">${n}${k ? ` <b>(${A.filter((a) => !a.feito && (agF.proc ? a.tipo === agF.proc : true) && agFaixaOk(a.data, k)).length})</b>` : ""}</button>`).join("")}</div>
    <div class="tabs">${[["abertos", "A fazer"], ["feitos", "Já feitos"], ["todos", "Todos"]].map(([k, n]) => `<button class="btn ${agF.vista === k ? "ativo" : ""}" data-vi="${k}">${n}</button>`).join("")}
      <button class="btn small" id="agLimpa">Limpar</button><button class="btn small danger" id="agApaga" title="Apaga só o que ainda não foi feito, de hoje em diante, dentro do filtro atual">🗑 Apagar pendentes de hoje em diante</button></div>
    <div class="tabela-wrap"><table><thead><tr><th>Data / hora</th><th>Procedimento</th><th>Paciente / tutor</th><th>O quê</th><th>Situação</th><th></th></tr></thead><tbody id="agTb"></tbody></table></div><p class="muted small" id="agN"></p>`;
  const des = () => { const L = lista().slice(0, 300), h = hoje();
    $("#agN").textContent = `${lista().length} item(ns)${lista().length > 300 ? " — mostrando os 300 primeiros; use a busca" : ""}.`;
    $("#agTb").innerHTML = L.map((a) => `<tr class="${!a.feito && a.data < h ? "linha-alerta" : ""}"><td><b>${fmtData(a.data)}</b><div class="small muted">${a.data ? ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(a.data + "T12:00:00").getDay()] : ""}</div></td><td>${esc(a.tipo)}</td>
      <td><b>${esc(a.pet)}</b><div class="muted small">${esc(a.tutor)} ${a.tel ? "· " + esc(a.tel) : ""}${a.cpf ? " · CPF " + esc(a.cpf) : ""}</div></td><td>${esc(a.oque)}${a.obs ? `<div class="muted small">${esc(a.obs)}</div>` : ""}</td>
      <td>${a.feito ? `<span class="tag ok">Feito</span>` : a.data < h ? `<span class="tag critico">Atrasado</span>` : a.data === h ? `<span class="tag alerta">Hoje</span>` : `<span class="tag neutro">Agendado</span>`}</td>
      <td class="acoes-linha">${!a.feito && a.src === "vac" ? `<button class="btn small primary" data-ok="${a.id}">✔ Feito</button>` : ""}<button class="btn small" data-ed="${a.id}">✏️ Editar</button>${!a.feito || isMaster() ? `<button class="btn small danger" data-ap="${a.id}">🗑</button>` : ""}${a.tel && !a.feito ? `<a class="btn small" target="_blank" href="${waLink(a.tel, `Olá, ${(a.tutor || "").split(" ")[0]}! Lembrete da ${CLINICA.nome} 🐾: ${a.oque} do(a) *${a.pet}* em ${fmtData(a.data)}${a.hora ? " às " + a.hora : ""}.`)}">WhatsApp</a>` : ""}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nada encontrado.</td></tr>`; };
  des();
  analiseAgenda($("#agAnal"), A, vacs, pets);
  $("#agQ").oninput = (e) => { agF.q = e.target.value; des(); };
  $("#agP").onchange = (e) => { agF.proc = e.target.value; des(); }; $("#agDe").onchange = (e) => { agF.de = e.target.value; des(); }; $("#agAte").onchange = (e) => { agF.ate = e.target.value; des(); };
  v.querySelectorAll("[data-vi]").forEach((b) => (b.onclick = () => { agF.vista = b.dataset.vi; render(); }));
  v.querySelectorAll("[data-fx]").forEach((b) => (b.onclick = () => { agF.faixa = b.dataset.fx; agF.vista = "abertos"; agF.de = agF.ate = ""; render(); }));
  $("#agApaga").onclick = async () => { const h = hoje(), L = lista().filter((a) => !a.feito && a.data >= h);
    if (!L.length) return toast("Não há nada pendente de hoje em diante neste filtro.");
    const pets2 = [...new Set(L.map((a) => a.pet))]; if (!agF.q && !agF.proc) { if (!confirm(`Você NÃO escolheu paciente nem procedimento: isso apaga ${L.length} item(ns) de ${pets2.length} paciente(s). Continuar?`)) return; }
    if (!confirm(`Apagar ${L.length} item(ns) que ainda não foram feitos, de hoje em diante?\n\nPaciente(s): ${pets2.slice(0, 8).join(", ")}${pets2.length > 8 ? "…" : ""}\n\nO que já foi feito (histórico) NÃO é apagado.`)) return;
    for (const a of L) await deleteDoc(doc(db, a.src === "vac" ? "vacinacoes" : "programados", a.id)); toast(`${L.length} item(ns) apagado(s).`); render(); };
  $("#agLimpa").onclick = () => { agF = { q: "", proc: "", vista: "abertos", de: "", ate: "", faixa: "" }; render(); };
  $("#agTb").onclick = async (e) => { const b = e.target.closest("[data-ok],[data-ed],[data-ap]"); if (!b) return; const a = A.find((x) => x.id === (b.dataset.ok || b.dataset.ed || b.dataset.ap)); if (!a) return;
    const col = a.src === "vac" ? "vacinacoes" : "programados";
    if (b.dataset.ok) { if ((a.raw.tipo || "Vacina") === "Vacina") { const pet = pets.find((x) => x.id === a.raw.petId); return pet ? modalVacina(pet, { vacina: a.raw.vacina, agendamento: a.raw, hist: vacs.filter((x) => x.petId === pet.id) }) : toast("Paciente não encontrado."); } return modalConcluir(a.raw); }
    if (b.dataset.ap) { if (!confirm(`Apagar “${a.oque}” de ${a.pet} (${fmtData(a.data)})?`)) return; await deleteDoc(doc(db, col, a.id)); toast("Apagado."); return render(); }
    abrirModal(`Editar — ${a.pet}`, `<label>O quê<input name="oque" required value="${esc(a.oque)}"></label><label>Data<input type="date" name="data" required value="${esc(a.data)}"></label><label>Observação<input name="obs" value="${esc(a.obs || "")}"></label>
      ${a.src === "vac" ? `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="avisar" ${a.raw.semLembrete ? "" : "checked"}> Avisar o tutor por WhatsApp (desmarque para NÃO mandar mensagem desta ação)</label>` : ""}`,
      async (f) => { await updateDoc(doc(db, col, a.id), a.src === "vac" ? { vacina: f.oque.trim(), data: f.data, obs: f.obs.trim(), semLembrete: !f.avisar, atualizadoPor: usuario.nome } : { descricao: f.oque.trim(), data: f.data, obs: f.obs.trim() }); toast("Salvo."); render(); }, "Salvar"); };
}

/* ---------- Mensagens do dia (lembretes para os tutores) ---------- */
// Não envia sozinho (o site não tem servidor): lista quem deve receber hoje; um clique abre o WhatsApp com o texto pronto e marca como enviado.
let msgF = "todos", msgDias = 1, msgModo = "tudo", msgFaixa = "padrao";
async function telaMensagens(v) {
  const [pets, vacs, av] = await Promise.all([carregarPets(), carregarVacinacoes(), getDocs(query(collection(db, "avisosVacina"), where("em", ">=", addDias(-200))))]);
  const enviados = new Set(av.docs.map((d) => d.data().chave));
  const tipoDe = (it) => (["Quimioterapia", "Exame pré-quimio", "Pós-quimio"].includes(it.categoria) ? "quimio" : it.categoria === "Pós-operatório" ? "cirurgia" : it.categoria === "Lembrete" ? "procedimento" : (it.tipo || "Vacina") === "Vacina" ? "vacina" : it.tipo === "Medicação" ? "medicacao" : it.tipo === "Exame" ? "exame" : "outros");
  const ref = addDias(msgDias - 1); // 1 = só o que vence hoje; 3 = tudo que cai nos próximos 3 dias
  // Modo "tudo": puxa TUDO que está agendado (vacina, medicação, exame, quimio…), por faixa de data: atrasados, hoje, próximos 3 dias e demais.
  const ultimo = {}; av.docs.forEach((d) => { const x = d.data(), id = String(x.chave || "").split("|")[0]; if (x.em && (!ultimo[id] || x.em > ultimo[id])) ultimo[id] = x.em; });
  const faixaOk = (r) => msgFaixa === "atrasados" ? r > 0 : msgFaixa === "hoje" ? r === 0 : msgFaixa === "prox3" ? r < 0 && r >= -3 : msgFaixa === "demais" ? r < -3 && r >= -30 : msgFaixa === "tudo30" ? r >= -30 : r >= -3;
  const todos = msgModo === "tudo"
    ? vacs.filter((it) => it.status === "Agendada" && it.data).map((it) => { const pet = pets.find((p) => p.id === it.petId); if (!pet) return null; const real = difDias(it.data, hoje()); if (it.categoria === "Lembrete") { const o = lembreteDevido(it, hoje(), enviados); return o === null ? null : { it, pet, off: o, real }; } if (!it.umaVez && !faixaOk(real)) return null;
        if (it.umaVez) { if (real < 0 || real > 3 || ultimo[it.id]) return null; return { it, pet, off: real, real }; } // contatos pós-quimio/cirurgia e aviso de exame: só no dia (até 3 dias depois) e uma vez
        const u = ultimo[it.id]; if (u && (u === hoje() || (real > 0 && difDias(u, hoje()) < 3))) return null; // já avisado hoje (atrasados: não repete por 3 dias)
        return { it, pet, off: real, real }; }).filter(Boolean)
    : vacs.map((it) => { const pet = pets.find((p) => p.id === it.petId); if (!pet || it.semLembrete) return null; const off = lembreteDevido(it, ref, enviados); return off === null ? null : { it, pet, off, real: difDias(it.data, hoje()) }; }).filter(Boolean);
  const cont = {}; av.docs.forEach((d) => { const x = d.data(); if (x.pulou) return; const id = String(x.chave || "").split("|")[0]; cont[id] = (cont[id] || 0) + 1; }); todos.forEach((x) => (x.n = cont[x.it.id] || 0)); // quantas vezes já avisamos: muda o tom da mensagem
  const bloqueado = (x) => x.pet.semAviso || x.pet.obito;
  const domingo = new Date(hoje() + "T12:00:00").getDay() === 0; // domingo não enviamos mensagens
  const bloq = todos.filter(bloqueado), itens = domingo ? [] : todos.filter((x) => !bloqueado(x));
  // uma mensagem por tutor (mesmo WhatsApp / CPF), com todos os pets e itens juntos
  const grupos = {}; itens.filter((x) => msgF === "todos" || tipoDe(x.it) === msgF).forEach((x) => (grupos[soDig(zapDe(x.pet)) || x.pet.tutorCpf || x.pet.id] ??= []).push(x));
  const lista = Object.values(grupos).map((g) => { g.sort((a, b) => a.it.data.localeCompare(b.it.data)); return { g, pet: g[0].pet, zap: zapDe(g[0].pet), texto: textoGrupo(g, CLINICA.nome) }; }).sort((a, b) => (a.pet.tutorNome || "").localeCompare(b.pet.tutorNome || ""));
  const lbl = (o) => (o < 0 ? `em ${-o} dia(s)` : o === 0 ? "hoje" : `${o}d de atraso`);
  const comNum = lista.filter((l) => l.zap);
  v.innerHTML = `<div class="barra"><h2>Mensagens do dia <span class="muted small">(${lista.length} tutor(es) · ${itens.length} lembrete(s))</span></h2>
    <select id="msM"><option value="tudo">Tudo que está agendado</option><option value="regua">Só pela régua automática</option></select>
    ${msgModo === "tudo" ? `<select id="msFx"><option value="padrao">Atrasados + hoje + próximos 3 dias</option><option value="atrasados">Só atrasados</option><option value="hoje">Só hoje</option><option value="prox3">Só os próximos 3 dias</option><option value="demais">Demais (4 a 30 dias à frente)</option><option value="tudo30">Tudo (atrasados até 30 dias à frente)</option></select>` : `<select id="msD"><option value="1">Só hoje</option><option value="3">Hoje + próximos 3 dias</option><option value="7">Hoje + próximos 7 dias</option></select>`}<select id="msF"><option value="todos">Todos</option><option value="vacina">Vacinas</option><option value="medicacao">Medicações</option><option value="exame">Exames</option><option value="quimio">Quimioterapia</option><option value="cirurgia">Pós-operatório</option><option value="procedimento">Procedimentos e retornos</option><option value="outros">Outros</option></select><button class="btn" id="msCsv">⬇ Relatório (planilha)</button>
    <button class="btn primary" id="msModo" ${comNum.length ? "" : "disabled"}>▶ Enviar um por um</button><button class="btn" id="msCopia">📋 Copiar lista</button><button class="btn" id="msImp">🖨 Imprimir</button></div>
  ${domingo ? `<p class="tag alerta" style="padding:8px">☀️ Hoje é domingo: não enviamos mensagens aos tutores. Os avisos voltam na segunda-feira.</p>` : ""}
  <p class="muted small">Todo dia, abra esta tela: ${msgModo === "tudo" ? "ela puxa <b>tudo que está registrado e agendado</b> (vacinas, medicações, exames, quimioterapia, exames seriados) — <b>atrasados</b>, <b>hoje</b>, <b>próximos 3 dias</b> e <b>demais</b> (escolha a faixa). Quem já foi avisado hoje sai da lista; os atrasados só voltam depois de 3 dias." : "aqui estão só os tutores que precisam receber lembrete <b>hoje</b> pela régua automática."} Uma mensagem por tutor (os pets dele juntos). Use <b>▶ Enviar um por um</b>: abre o WhatsApp com o texto pronto, marca como enviado e já passa para o próximo.</p>
  <div id="msCards">${lista.map((l, i) => { const pior = Math.max(...l.g.map((x) => x.real)), st = pior > 0 ? ["Atrasado", "msb-atr"] : pior === 0 ? ["Hoje", "msb-hoje"] : ["Próximos dias", "msb-prox"], pets = [...new Set(l.g.map((x) => x.pet.nome))].join(", ");
    return `<details class="ms-card" ${i < 3 ? "open" : ""}><summary><span class="ms-badge ${st[1]}">${st[0]}</span> <span class="ms-tit">${esc(l.pet.tutorNome || "")} — <b>${esc(pets)}</b></span> <span class="muted small">${l.g.length} lembrete(s)</span></summary>
      <div class="ms-corpo"><div class="ms-col"><p><b>Tutor:</b> ${esc(l.pet.tutorNome || "")}</p><p><b>WhatsApp:</b> ${esc(l.zap || "sem número")}</p><p><b>Paciente(s):</b> ${esc(pets)}</p>
        <div class="acoes-linha">${l.zap ? `<a class="btn small primary" target="_blank" data-wa="${i}" href="${waLink(l.zap, l.texto)}">WhatsApp</a>` : `<span class="tag critico">sem número</span>`}<button class="btn small" data-ok="${i}">Já avisei</button><button class="btn small" data-pula="${i}">Pular</button></div></div>
        <div class="ms-col"><h4>Lembretes</h4><ul>${l.g.map((x) => `<li>${ICONE_TIPO[x.it.tipo || "Vacina"] || ""} <b>${esc(x.pet.nome)}</b> — ${esc(x.it.vacina)} <span class="muted small">(${fmtData(x.it.data)} · ${lbl(x.real)})</span></li>`).join("")}</ul>
        <h4>Mensagem</h4><div class="small" style="white-space:pre-line">${esc(l.texto)}</div></div></div></details>`; }).join("") || `<p class="muted">Nenhuma mensagem pendente. 👍</p>`}</div>
  ${bloq.length ? `<h3>🚫 Bloqueados (não enviar)</h3><div class="tabela-wrap"><table><tbody>${bloq.map((x) => `<tr style="opacity:.7"><td><b>${esc(x.pet.nome)}</b> <span class="muted small">${esc(x.pet.tutorNome || "")}</span></td><td>${esc(x.it.vacina)} · ${fmtData(x.it.data)}</td><td><span class="tag critico">${esc(x.pet.motivoSemAviso || "Sem avisos")}</span></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  $("#msM").value = msgModo; $("#msM").onchange = (e) => { msgModo = e.target.value; render(); };
  if ($("#msFx")) { $("#msFx").value = msgFaixa; $("#msFx").onchange = (e) => { msgFaixa = e.target.value; render(); }; }
  if ($("#msD")) { $("#msD").value = String(msgDias); $("#msD").onchange = (e) => { msgDias = Number(e.target.value); render(); }; } $("#msF").value = msgF; $("#msF").onchange = (e) => { msgF = e.target.value; render(); };
  const marcar = async (l, extra = {}) => { for (const x of l.g) { enviados.add(`${x.it.id}|${x.off}`); await addDoc(collection(db, "avisosVacina"), { chave: `${x.it.id}|${x.off}`, petId: x.pet.id, vacina: x.it.vacina, prox: x.it.data, offset: x.off, por: usuario.nome, em: hoje(), ...extra }); } };
  v.onclick = async (e) => { const b = e.target.closest("[data-wa],[data-ok],[data-pula]"); if (!b) return; const l = lista[b.dataset.wa ?? b.dataset.ok ?? b.dataset.pula];
    await marcar(l, b.dataset.pula !== undefined ? { pulou: true } : {}); if (b.dataset.wa === undefined) render(); else setTimeout(render, 600); };
  $("#msCsv").onclick = () => { const q = (s) => `"${String(s ?? "").replace(/"/g, '""').replace(/\n/g, " ")}"`, linhas = [["Tutor", "Telefone", "Paciente(s)", "Assunto", "Mensagem"].map(q).join(";")];
    lista.forEach((l) => linhas.push([l.pet.tutorNome, l.zap, [...new Set(l.g.map((x) => x.pet.nome))].join(", "), l.g.map((x) => x.it.vacina).join(" | "), l.texto].map(q).join(";")));
    const bl = new Blob(["\ufeff" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" }), u = URL.createObjectURL(bl), el = document.createElement("a"); el.href = u; el.download = `mensagens-${hoje()}.csv`; el.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  $("#msCopia").onclick = async () => { const txt = lista.map((l) => `${l.pet.tutorNome} — ${l.zap || "sem número"}\n${l.g.map((x) => `  • ${x.pet.nome}: ${x.it.vacina} (${fmtData(x.it.data)}, ${lbl(x.real)})`).join("\n")}`).join("\n\n"); try { await navigator.clipboard.writeText(txt); toast("Lista copiada."); } catch { prompt("Copie a lista:", txt); } };
  $("#msImp").onclick = () => docImpressao(`<h1>Mensagens do dia — ${fmtData(hoje())}</h1><table style="width:100%;border-collapse:collapse" border="1" cellpadding="5"><tr><th>✔</th><th>Tutor / WhatsApp</th><th>Lembretes</th></tr>${lista.map((l) => `<tr><td>☐</td><td><b>${esc(l.pet.tutorNome || "")}</b><br>${esc(l.zap || "sem número")}</td><td>${l.g.map((x) => `${esc(x.pet.nome)} — ${esc(x.it.vacina)} (${fmtData(x.it.data)}, ${lbl(x.real)})`).join("<br>")}</td></tr>`).join("")}</table>`, "a4", "Mensagens do dia");
  // modo um por um: cada clique abre o WhatsApp do tutor e passa para o próximo
  $("#msModo").onclick = () => { const fila = [...comNum]; if (!fila.length) return; let k = 0;
    const tela = () => { const l = fila[k]; $("#modalTitulo").textContent = `Enviar ${k + 1} de ${fila.length} — ${l.pet.tutorNome}`; $("#modalOk").textContent = k + 1 < fila.length ? "Abrir WhatsApp e ir para o próximo" : "Abrir WhatsApp (último)";
      $("#modalCorpo").innerHTML = `<p class="muted">${esc(l.zap)}</p><textarea rows="9" readonly>${esc(l.texto)}</textarea><p class="muted small">Ao clicar, o WhatsApp abre numa nova aba, o aviso fica marcado como enviado e aparece o próximo tutor.</p>`; };
    abrirModal("", "", async () => { const l = fila[k]; window.open(waLink(l.zap, l.texto), "_blank"); await marcar(l); k++; if (k < fila.length) { tela(); throw new Error(""); } toast("Fim da lista do dia. 🎉"); }, "");
    tela(); };
}


/* ================= RELATÓRIO DO DIA (lista de avisos para enviar no WhatsApp) ================= */
let relDia = "", relAte = "";
async function telaRelatorioDia(v) {
  if (!relDia) relDia = hoje();
  const [pets, vacs, av] = await Promise.all([carregarPets(), carregarVacinacoes(), getDocs(query(collection(db, "avisosVacina"), where("em", ">=", addDias(-200))))]);
  const pm = Object.fromEntries(pets.map((p) => [p.id, p])), enviados = new Set(av.docs.map((d) => d.data().chave)), ultimo = {};
  av.docs.forEach((d) => { const x = d.data(), id = String(x.chave || "").split("|")[0]; if (x.em && (!ultimo[id] || x.em > ultimo[id])) ultimo[id] = x.em; });
  const fim = relAte && relAte > relDia ? relAte : relDia, dias = [];
  for (let d = relDia, n = 0; d <= fim && n < 62; d = somaDias(d, 1), n++) { const w = new Date(d + "T12:00:00").getDay(); if (w === 0) continue; dias.push(d); if (w === 1) dias.push(somaDias(d, -1)); } // domingo não envia: o que cairia nele sai na segunda
  const domingo = !dias.length;
  const itens = [];
  vacs.filter((it) => it.status === "Agendada" && it.data && !it.semLembrete).forEach((it) => { const pet = pm[it.petId]; if (!pet || pet.semAviso || pet.obito) return;
    const regua = it.umaVez ? [0] : reguaDe(it); let off = regua.find((r) => dias.includes(somaDias(it.data, r)));
    const radar = off === undefined && !it.umaVez && it.categoria !== "Lembrete" && it.categoria !== "Exame pré-quimio" && it.data >= relDia && it.data <= somaDias(fim, 3); // "radar": o que vence nos próximos 3 dias já entra
    if (radar) off = difDias(it.data, relDia);
    if (off === undefined || enviados.has(`${it.id}|${off}`)) return;
    if (ultimo[it.id] && difDias(ultimo[it.id], relDia) >= 0 && difDias(ultimo[it.id], relDia) < 3) return; // já foi avisado há pouco
    itens.push({ it, pet, off, real: difDias(it.data, relDia) }); });
  const grupos = {}; itens.forEach((x) => (grupos[soDig(zapDe(x.pet)) || x.pet.tutorCpf || x.pet.id] ??= []).push(x));
  const lista = Object.values(grupos).map((g) => { g.sort((a, b) => a.it.data.localeCompare(b.it.data)); return { g, pet: g[0].pet, zap: zapDe(g[0].pet), texto: textoGrupo(g, CLINICA.nome) }; }).sort((a, b) => (a.pet.tutorNome || "").localeCompare(b.pet.tutorNome || ""));
  const assunto = (x) => `${x.it.vacina}${x.it.categoria === "Quimioterapia" ? "" : ""} (${fmtData(x.it.data)})`;
  v.innerHTML = `<div class="barra"><h2>Relatório do dia</h2><label style="flex-direction:row;gap:4px;align-items:center;margin:0">De <input type="date" id="rdD" value="${relDia}"></label><label style="flex-direction:row;gap:4px;align-items:center;margin:0">até (opcional) <input type="date" id="rdA" value="${relAte}"></label><button class="btn" id="rdHoje">Hoje</button><button class="btn" id="rdAmanha">Amanhã</button>
      <button class="btn" id="rdCopia">📋 Copiar tudo</button><button class="btn" id="rdCsv">⬇ Baixar planilha (CSV)</button><button class="btn" id="rdImp">🖨 Imprimir</button></div>
    <p class="muted small">Todos os avisos que devem sair em <b>${fmtData(relDia)}${relAte && relAte > relDia ? " até " + fmtData(relAte) : ""}</b>, <b>incluindo o que vence nos 3 dias seguintes</b> (já entra na lista para você avisar antes): vacinas, quimioterapia, medicações, exames, pós-operatório e lembretes de retorno, com a mensagem pronta de cada tutor. Não há envio aos domingos (o que cairia no domingo sai na segunda). A planilha tem tutor, telefone, paciente, assunto e a mensagem, para você usar depois em um disparo automático ou com uma IA.</p>
    ${domingo ? `<p class="tag alerta" style="padding:8px">☀️ Domingo: não enviamos mensagens aos tutores.</p>` : ""}
    <p><b>${lista.length}</b> tutor(es) · <b>${itens.length}</b> aviso(s)</p>
    <div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Tutor / WhatsApp</th><th>Avisos</th><th>Mensagem</th><th></th></tr></thead><tbody>${lista.map((l, i) => `<tr><td><b>${esc(l.pet.tutorNome || "")}</b><div class="muted small">${esc(l.zap || "sem WhatsApp")}</div></td>
      <td class="small">${l.g.map((x) => `<div><b>${esc(x.pet.nome)}</b> — ${esc(x.it.vacina)}<div class="muted">${fmtData(x.it.data)}</div></div>`).join("")}</td><td class="small" style="white-space:pre-line;max-width:420px">${esc(l.texto)}</td>
      <td class="acoes-linha">${l.zap ? `<a class="btn small primary" target="_blank" data-wa="${i}" href="${waLink(l.zap, l.texto)}">WhatsApp</a>` : `<span class="tag critico">sem número</span>`}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nenhum aviso para este dia.</td></tr>`}</tbody></table></div>`;
  $("#rdD").onchange = (e) => { relDia = e.target.value || hoje(); render(); }; $("#rdA").onchange = (e) => { relAte = e.target.value; render(); };
  $("#rdHoje").onclick = () => { relDia = hoje(); relAte = ""; render(); }; $("#rdAmanha").onclick = () => { relDia = addDias(1); relAte = ""; render(); };
  v.onclick = async (e) => { const b = e.target.closest("[data-wa]"); if (!b) return; const l = lista[b.dataset.wa];
    for (const x of l.g) await addDoc(collection(db, "avisosVacina"), { chave: `${x.it.id}|${x.off}`, petId: x.pet.id, vacina: x.it.vacina, prox: x.it.data, offset: x.off, por: usuario.nome, em: hoje() }); };
  $("#rdCopia").onclick = async () => { const t = lista.map((l) => `${l.pet.tutorNome} — ${l.zap || "sem número"}\n${l.texto}`).join("\n\n----------\n\n"); try { await navigator.clipboard.writeText(t || "Nenhum aviso."); toast("Copiado."); } catch { prompt("Copie:", t); } };
  $("#rdCsv").onclick = () => { const q = (t) => `"${String(t ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const linhas = [["data_envio", "tutor", "telefone", "paciente", "assunto", "mensagem_do_tutor"], ...lista.flatMap((l) => l.g.map((x, k) => [relDia, l.pet.tutorNome || "", l.zap || "", x.pet.nome, assunto(x), k === 0 ? l.texto : "(junto na mensagem acima)"]))];
    const blob = new Blob(["﻿" + linhas.map((r) => r.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `avisos_${relDia}.csv`; a.click(); };
  $("#rdImp").onclick = () => docImpressao(`<h1>Avisos do dia — ${fmtData(relDia)}</h1><table style="width:100%;border-collapse:collapse" border="1" cellpadding="5"><tr><th>✔</th><th>Tutor / WhatsApp</th><th>Avisos</th></tr>${lista.map((l) => `<tr><td>☐</td><td><b>${esc(l.pet.tutorNome || "")}</b><br>${esc(l.zap || "sem número")}</td><td>${l.g.map((x) => `${esc(x.pet.nome)}: ${esc(x.it.vacina)} (${fmtData(x.it.data)})`).join("<br>")}</td></tr>`).join("")}</table>`);
}


/* ================= COBRANÇA DE LAUDOS (lembretes para profissionais e laboratórios) ================= */
// Exame já coletado/realizado cujo laudo/resultado passou do prazo (PRAZOS_LAUDO). Uma mensagem por paciente para cada profissional/laboratório.
// O WhatsApp de quem recebe vem de Fornecedores → campo "Recebe cobrança de laudo de" (nome do laboratório ou do médico).
let cobMostra = "atrasados";
function prazoLaudo(e) {
  const n = " " + norm(e.nome) + " ";
  return PRAZOS_LAUDO.find((p) => p.termos.some((t) => { const T = norm(t); return T.length <= 3 ? n.includes(" " + T + " ") : n.includes(" " + T); })) || null;
}
async function telaCobrancaLaudos(v) {
  const [exs, forn, av] = await Promise.all([getDocs(query(collection(db, "exames"), orderBy("criadoEm", "desc"), limit(1500))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), getDocs(collection(db, "fornLista")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []), getDocs(query(collection(db, "avisosVacina"), where("em", ">=", hoje()))).then((s) => new Set(s.docs.map((d) => d.data().chave)))]);
  const limpa = (t) => norm(t).replace(/^(DRA?|DOUTORA?) /, "").trim();
  const contatos = forn.flatMap((f) => String(f.vinculo || "").split(/[,;\n]/).map((n) => limpa(n)).filter(Boolean).map((n) => ({ n, f })));
  const achaContato = (dest) => { const d = limpa(dest); return d ? contatos.find((c) => c.n === d || c.n.includes(d) || d.includes(c.n))?.f : null; };
  const h = hoje(), itens = [];
  exs.filter((x) => x.status !== "Cancelado").forEach((x) => (x.exames || []).map(normEx).forEach((e, k) => {
    if (!feitoEx(e) || e.recoleta) return;
    if (precisaLaudo(e) ? e.laudo === "SIM" : !!e.resultado) return;
    const base = String(e.coleta?.coletadoEm || e.realizado?.em || "").slice(0, 10), pz = prazoLaudo(e); if (!base || !pz) return;
    const vence = somaDias(base, pz.dias), atraso = difDias(vence, h); if (atraso < (cobMostra === "atrasados" ? 1 : -1)) return;
    const img = isPrest(e) || ehImagemEx(e), dest = img ? (e.realizadoPor || e.laboratorio || "") : (e.laboratorio || ""), interno = /vet ?plus/i.test(dest) || !dest, labExt = !interno && !img, f = interno || labExt ? null : achaContato(dest);
    const oQue = img || pz.nome === "Histopatológico" ? "laudo" : "resultado", exNome = e.nome + (e.regiao ? ` (${e.regiao})` : "");
    const situ = atraso > 0 ? `O prazo era ${fmtData(vence)} (${atraso} dia${atraso > 1 ? "s" : ""} de atraso).` : atraso === 0 ? `O prazo vence hoje (${fmtData(vence)}).` : `O prazo vence em ${fmtData(vence)}.`;
    const texto = `Olá, ${img && /^dra?\b/i.test(dest) ? dest : "equipe " + dest}! Lembrete da ${CLINICA.nome}: o ${oQue} do exame *${exNome}* do paciente *${x.paciente}* (tutor: ${x.tutor || "—"}), realizado em ${fmtData(base)}, ainda não chegou. ${situ} Pode nos enviar, por favor? Obrigado(a)!`;
    itens.push({ x, e, k, dest: dest || "(sem laboratório/profissional)", interno, labExt, f, zap: f?.telefone || "", base, vence, atraso, pz, texto, chave: `laudo|${x.id}|${k}|${h}`, exNome }); }));
  const grupos = {}; itens.forEach((i) => (grupos[i.dest] ??= []).push(i));
  const ordem = Object.entries(grupos).sort((a, b) => (a[1][0].interno - b[1][0].interno) || a[0].localeCompare(b[0], "pt"));
  ordem.forEach(([, l]) => l.sort((a, b) => b.atraso - a.atraso));
  const envia = itens.filter((i) => !i.interno && !i.labExt), semZap = new Set(envia.filter((i) => !i.zap).map((i) => i.dest));
  v.innerHTML = `<div class="barra"><h2>Lembretes para profissionais — laudos atrasados</h2><select id="cbM"><option value="atrasados" ${cobMostra === "atrasados" ? "selected" : ""}>Só atrasados</option><option value="venc" ${cobMostra !== "atrasados" ? "selected" : ""}>Atrasados + vencem hoje/amanhã</option></select>
      <button class="btn" id="cbCopia">📋 Copiar tudo</button><button class="btn" id="cbCsv">⬇ Baixar planilha (CSV)</button></div>
    <p class="muted small">Prazos usados (contados da coleta/realização): ${PRAZOS_LAUDO.map((p) => `<b>${esc(p.nome)}</b> ${p.dias} dias`).join(" · ")}. Exame que não se encaixa nesses tipos (ex.: ecocardiograma, citologia) não entra aqui. Para o WhatsApp de cada profissional ou laboratório aparecer, cadastre-o em <a href="#forn-cat">Fornecedores</a> e preencha <b>“Recebe cobrança de laudo de”</b>.</p>
    <p><b>${envia.length}</b> exame(s) em atraso para cobrar${itens.length > envia.length ? ` · ${itens.length - envia.length} da própria clínica (liberar em Laudos)` : ""}${semZap.size ? ` · <span class="erro">sem WhatsApp: ${[...semZap].map(esc).join(", ")}</span>` : ""}</p>
    ${ordem.map(([dest, l]) => `<div class="req-lab ${l[0].interno ? "vp" : ""}"><div class="req-labnome">${l[0].interno ? "🏥" : "📨"} ${esc(dest)} <span class="tag critico">${l.length}</span> <span class="small muted">${l[0].interno ? "feito na clínica — liberar o laudo em Laudos" : l[0].zap ? esc(l[0].zap) : "sem WhatsApp cadastrado"}</span></div>
      <table class="tab-linhas"><thead><tr><th>Paciente / tutor</th><th>Exame</th><th>Feito em</th><th>Prazo</th><th>Atraso</th><th></th></tr></thead><tbody>${l.map((i) => `<tr><td><b>${esc(i.x.paciente)}</b><div class="muted small">${esc(i.x.tutor || "")}</div></td><td>${esc(i.exNome)}<div class="muted small">${esc(i.pz.nome)}</div></td><td class="small">${fmtData(i.base)}</td><td class="small">${fmtData(i.vence)}</td>
        <td>${i.atraso > 0 ? `<span class="tag critico">${i.atraso} dia(s)</span>` : `<span class="tag alerta">${i.atraso === 0 ? "vence hoje" : "amanhã"}</span>`}</td>
        <td class="acoes-linha">${i.interno ? `<a class="btn small primary" href="#laudos-pendentes">Liberar laudo</a>` : i.labExt ? `<span class="tag critico">Laboratório: só acompanhar</span>` : i.zap ? `<a class="btn small ${av.has(i.chave) ? "" : "primary"}" target="_blank" data-wa="${esc(i.chave)}" href="${waLink(i.zap, i.texto)}">${av.has(i.chave) ? "✔ enviado hoje · reenviar" : "WhatsApp"}</a>` : `<span class="tag critico">sem número</span>`}</td></tr>`).join("")}</tbody></table></div>`).join("") || `<p class="muted">Nenhum laudo atrasado. 🎉</p>`}`;
  $("#cbM").onchange = (e) => { cobMostra = e.target.value; render(); };
  v.onclick = async (ev) => { const b = ev.target.closest("[data-wa]"); if (!b) return; const i = itens.find((z) => z.chave === b.dataset.wa); if (!i || av.has(i.chave)) return;
    await addDoc(collection(db, "avisosVacina"), { chave: i.chave, tipo: "laudo", destino: i.dest, paciente: i.x.paciente, exame: i.e.nome, por: usuario.nome, em: h }); av.add(i.chave); b.classList.remove("primary"); b.textContent = "✔ enviado hoje · reenviar"; };
  $("#cbCopia").onclick = async () => { const t = ordem.filter(([, l]) => !l[0].interno && !l[0].labExt).map(([d, l]) => `${d} — ${l[0].zap || "sem número"}\n` + l.map((i) => i.texto).join("\n\n")).join("\n\n----------\n\n"); try { await navigator.clipboard.writeText(t || "Nada atrasado."); toast("Copiado."); } catch { prompt("Copie:", t); } };
  $("#cbCsv").onclick = () => { const q = (t) => `"${String(t ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const linhas = [["data_envio", "destinatario", "telefone", "paciente", "tutor", "exame", "realizado_em", "prazo", "dias_atraso", "mensagem"], ...envia.map((i) => [h, i.dest, i.zap, i.x.paciente, i.x.tutor || "", i.exNome, i.base, i.vence, i.atraso, i.texto])];
    const blob = new Blob(["\ufeff" + linhas.map((r) => r.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `cobranca_laudos_${h}.csv`; a.click(); };
}


/* ================= ROTEIROS DE EXPLICAÇÃO E TCLE/CONTRATOS (Orçamentos) ================= */
const ESQ_ROTEIRO = "Olá, [nome do tutor]! Aqui é [seu nome], da VetPlus.\n\n1) O que é: [explique em 1–2 frases o procedimento]\n2) Por que é necessário: [motivo, o que ajuda a descobrir/tratar]\n3) O que está incluso: [anestesia, internação, exames…]\n4) Preparo: [jejum, medicações, exames antes]\n5) Como é o dia e a recuperação: [tempo, alta, cuidados]\n6) Resultado/prazo: [quando sai e como avisamos]\n7) Valores e pagamento: [explicar as formas de pagamento]\n\nFicou alguma dúvida? Estou à disposição!";
async function telaRoteiros(v) {
  const [pcs, pg] = await Promise.all([getDocs(query(collection(db, "pacotes"), orderBy("nome"))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), getDoc(doc(db, "taxasPagamento", "_roteiro")).then((s) => (s.exists() ? s.data().texto || "" : "")).catch(() => "")]), edit = podeGerente();
  const bloco = (id, titulo, texto, extra = "") => `<div class="card" style="margin-bottom:10px"><h3 style="margin:0 0 6px">${titulo}</h3>${extra}<textarea data-t="${id}" rows="7" style="width:100%" ${edit ? "" : "readonly"} placeholder="Escreva aqui como explicar ao tutor…">${esc(texto || "")}</textarea>
    <div class="barra" style="margin-top:6px"><button class="btn small" data-c="${id}">📋 Copiar</button>${edit ? `<button class="btn small" data-m="${id}">📝 Usar estrutura sugerida</button><button class="btn small primary" data-s="${id}">💾 Salvar</button>` : ""}</div></div>`;
  v.innerHTML = `<div class="barra"><h2>Roteiros de explicação (para áudio ou mensagem)</h2></div><p class="muted small">Texto para a equipe ler ao gravar um <b>áudio de WhatsApp</b> (ou colar como mensagem) explicando cada procedimento e as formas de pagamento. No <b>Novo orçamento</b>, ao escolher o pacote, os botões “🗣 Roteiro” e “💳 Formas de pagamento” copiam estes textos.</p>
    ${bloco("_pg", "💳 Como explicar as formas de pagamento", pg)}${pcs.map((p) => bloco(p.id, "📦 " + esc(p.nome), p.roteiro)).join("") || `<p class="muted">Crie pacotes em “Pacotes” para escrever um roteiro por procedimento.</p>`}`;
  const area = (id) => v.querySelector(`[data-t="${id}"]`);
  v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.c) { const t = area(b.dataset.c).value; try { await navigator.clipboard.writeText(t); toast("Copiado."); } catch { prompt("Copie:", t); } }
    if (b.dataset.m) { const t = area(b.dataset.m); if (!t.value.trim() || confirm("Trocar o texto pela estrutura sugerida?")) t.value = ESQ_ROTEIRO; }
    if (b.dataset.s) { const id = b.dataset.s, t = area(id).value; id === "_pg" ? await setDoc(doc(db, "taxasPagamento", "_roteiro"), { texto: t }) : await updateDoc(doc(db, "pacotes", id), { roteiro: t }); toast("Roteiro salvo."); } };
}
function imprimirDocModelo(m, ctx) {
  const t = String(m.texto || "").replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (ctx[k] ?? CLINICA[k] ?? `[${k}]`));
  docImpressao(`<div class="cab"><b>${esc(CLINICA.nome)}</b><br><span style="font-size:11px">CNPJ ${esc(CLINICA.cnpj || "")} · ${esc(CLINICA.endereco || "")}</span></div><h2 style="text-align:center">${esc(m.titulo)}</h2><div style="white-space:pre-wrap;line-height:1.5;text-align:justify">${esc(t)}</div>
    <p style="margin-top:40px">${esc(CLINICA.cidade || "")} ${fmtData(hoje())}</p><div style="display:flex;gap:40px;margin-top:50px"><div style="flex:1;border-top:1px solid #000;text-align:center;padding-top:4px">Tutor(a): ${esc(ctx.tutor || "")}</div><div style="flex:1;border-top:1px solid #000;text-align:center;padding-top:4px">Médico(a) veterinário(a) responsável</div></div>`, "a4", m.titulo);
}
async function telaDocsModelos(v) {
  const docs = (await getDocs(collection(db, "modelosDoc"))).docs.map((d) => ({ id: d.id, ...d.data() })).sort((p, q) => (p.titulo || "").localeCompare(q.titulo || "", "pt")), edit = podeGerente();
  v.innerHTML = `<div class="barra"><h2>TCLE e contratos</h2>${edit ? `<button class="btn primary" id="mdNovo">+ Novo modelo</button>` : ""}</div>
    <p class="muted small">Modelos de <b>TCLE</b> (termo de consentimento) e <b>contratos</b>. Escreva ou cole o texto da clínica e use os campos automáticos: <code>{{pet}}</code> <code>{{tutor}}</code> <code>{{peso}}</code> <code>{{procedimento}}</code> <code>{{valor}}</code> <code>{{data}}</code>. Para cada procedimento, marque quais modelos valem em <b>Pacotes</b>; no Novo orçamento aparece o botão de imprimir já preenchido.</p>
    <div class="tabela-wrap"><table><thead><tr><th>Modelo</th><th>Tipo</th><th></th></tr></thead><tbody>${docs.map((d) => `<tr><td><b>${esc(d.titulo)}</b><div class="small muted">${esc(String(d.texto || "").slice(0, 120))}…</div></td><td>${esc(d.tipo || "")}</td><td><button class="btn small" data-p="${d.id}">🖨 Ver</button>${edit ? `<button class="btn small" data-e="${d.id}">Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Nenhum modelo ainda.</td></tr>`}</tbody></table></div>`;
  const modal = (d = {}) => abrirModal(d.id ? "Editar modelo" : "Novo modelo", `<div class="duas"><label>Título<input name="titulo" required value="${esc(d.titulo || "")}" placeholder="Ex.: TCLE — Biópsia de fígado"></label><label>Tipo<select name="tipo">${opts(["TCLE", "Contrato", "Outro"], d.tipo)}</select></label></div>
      <label>Observação curta (opcional). O texto do TCLE/contrato fica fora do sistema; aqui só entra o aviso<textarea name="texto" rows="3">${esc(d.texto || "")}</textarea></label>${d.id ? `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="apagar"> Apagar este modelo</label>` : ""}`,
    async (f) => { if (d.id && f.apagar) { if (!confirm("Apagar este modelo?")) throw new Error("Cancelado."); await deleteDoc(doc(db, "modelosDoc", d.id)); toast("Apagado."); return render(); }
      const x = { titulo: f.titulo.trim(), tipo: f.tipo, texto: f.texto }; d.id ? await updateDoc(doc(db, "modelosDoc", d.id), x) : await addDoc(collection(db, "modelosDoc"), x); toast("Modelo salvo."); render(); });
  $("#mdNovo") && ($("#mdNovo").onclick = () => modal());
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modal(docs.find((d) => d.id === b.dataset.e))));
  v.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => imprimirDocModelo(docs.find((d) => d.id === b.dataset.p), { pet: "[nome do pet]", tutor: "[nome do tutor]", peso: "[peso]", procedimento: "[procedimento]", valor: "[valor]", data: fmtData(hoje()) })));
}


/* ================= TAXAS DE MAQUININHA (taxas, quem assume e desconto máximo) ================= */
// Coleção `taxasPagamento`: um doc por maquininha {nome, ativa, taxas{pix,debito,c1..c12 em %}, obs} + doc "_regras" {mod{<chave>:{quem:"Clínica"|"Cliente", descMax:%}}}.
const MOD_PAG = [["pix", "Pix"], ["debito", "Débito"], ...Array.from({ length: 12 }, (_, i) => ["c" + (i + 1), i ? `Crédito ${i + 1}x` : "Crédito à vista"])];
async function telaTaxas(v) {
  const docs = (await getDocs(collection(db, "taxasPagamento"))).docs.map((d) => ({ id: d.id, ...d.data() })), maqs = docs.filter((d) => !d.id.startsWith("_")).sort((p, q) => (p.nome || "").localeCompare(q.nome || "", "pt")), regras = docs.find((d) => d.id === "_regras")?.mod || {}, edit = podeGerente();
  const pct = (n) => (n == null || n === "" ? "—" : String(n).replace(".", ",") + "%");
  v.innerHTML = `<div class="barra"><h2>Taxas de maquininha e regras</h2>${edit ? `<button class="btn primary" id="txNova">+ Nova maquininha</button><button class="btn" id="txReg">⚙️ Regras (quem assume e desconto máximo)</button>` : ""}</div>
    <p class="muted small">Cadastre cada maquininha com a taxa de cada forma de pagamento. Nas <b>regras</b> você diz, para cada forma, se a <b>clínica assume</b> a taxa ou se ela é <b>repassada ao cliente</b>, e quanto de <b>desconto</b> pode dar. A calculadora abaixo usa tudo isso.${edit ? "" : " Só Master e Gerente editam."}</p>
    <div class="card"><h3 style="margin-top:0">🧮 Calculadora</h3><div class="duas"><label>Valor do serviço (R$)<input id="txV" placeholder="Ex.: 450,00" style="font-size:1.1rem;font-weight:700"></label><label>Maquininha<select id="txM">${maqs.filter((m) => m.ativa !== false).map((m) => `<option value="${m.id}">${esc(m.nome)}</option>`).join("") || "<option value=''>— cadastre uma maquininha —</option>"}</select></label></div>
      <label>Forma de pagamento<select id="txF">${MOD_PAG.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label><div id="txR" class="small" style="margin-top:8px"></div></div>
    <h3>Maquininhas cadastradas</h3><div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Maquininha</th>${MOD_PAG.map(([, n]) => `<th class="small">${n.replace("Crédito ", "C ").replace("à vista", "1x")}</th>`).join("")}<th></th></tr></thead><tbody>
      ${maqs.map((m) => `<tr class="${m.ativa === false ? "muted" : ""}"><td><b>${esc(m.nome)}</b>${m.ativa === false ? ` <span class="tag neutro">inativa</span>` : ""}${m.obs ? `<div class="small muted">${esc(m.obs)}</div>` : ""}</td>${MOD_PAG.map(([k]) => `<td class="small">${pct(m.taxas?.[k])}</td>`).join("")}<td>${edit ? `<button class="btn small" data-e="${m.id}">Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="${MOD_PAG.length + 2}" class="muted">Nenhuma maquininha ainda.</td></tr>`}</tbody></table></div>
    <h3>Regras por forma de pagamento</h3><div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Forma</th><th>Quem assume a taxa</th><th>Desconto máximo</th></tr></thead><tbody>${MOD_PAG.map(([k, n]) => `<tr><td>${n}</td><td>${esc(regras[k]?.quem || "— (não definido)")}</td><td>${regras[k]?.descMax != null && regras[k]?.descMax !== "" ? pct(regras[k].descMax) : "—"}</td></tr>`).join("")}</tbody></table></div>`;
  const calc = () => { const val = numBR($("#txV").value), m = maqs.find((x) => x.id === $("#txM").value), k = $("#txF").value, t = m?.taxas?.[k], rg = regras[k] || {};
    if (!val || !m) return ($("#txR").innerHTML = `<span class="muted">Digite o valor e escolha a maquininha.</span>`);
    if (t == null || t === "") return ($("#txR").innerHTML = `<span class="erro">Esta maquininha não tem taxa cadastrada para essa forma de pagamento.</span>`);
    const taxa = Number(t) / 100, repassa = rg.quem === "Cliente", cobrar = repassa ? val / (1 - taxa) : val, taxaRs = cobrar * taxa, liquido = cobrar - taxaRs, parc = Number(k.replace(/^c/, "")) || 1, minimo = rg.descMax != null && rg.descMax !== "" ? val * (1 - Number(rg.descMax) / 100) : null;
    $("#txR").innerHTML = `<table class="tab-linhas"><tbody><tr><td>Taxa (${pct(t)})</td><td><b>${brl(taxaRs)}</b></td></tr><tr><td>Quem assume</td><td>${rg.quem ? `<span class="tag ${repassa ? "alerta" : "ok"}">${repassa ? "Cliente (repassa)" : "Clínica (assume)"}</span>` : `<span class="muted">regra não definida — tratado como a clínica assume</span>`}</td></tr>
      <tr><td>Cobrar do cliente</td><td><b style="font-size:1.15rem">${brl(cobrar)}</b>${k.startsWith("c") && parc > 1 ? ` <span class="muted">(${parc}× de ${brl(cobrar / parc)})</span>` : ""}</td></tr><tr><td>A clínica recebe (líquido)</td><td><b>${brl(liquido)}</b></td></tr>
      ${minimo != null ? `<tr><td>Desconto máximo (${pct(rg.descMax)})</td><td>não vender abaixo de <b>${brl(minimo)}</b></td></tr>` : ""}</tbody></table>`; };
  ["txV", "txM", "txF"].forEach((id) => ($("#" + id).oninput = $("#" + id).onchange = calc)); calc();
  $("#txNova") && ($("#txNova").onclick = () => modalMaq({}));
  v.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => modalMaq(maqs.find((m) => m.id === b.dataset.e))));
  $("#txReg") && ($("#txReg").onclick = () => abrirModal("Regras por forma de pagamento", `<p class="small">Para cada forma: quem paga a taxa da maquininha e quanto de desconto pode ser dado.</p>
    <table class="tab-linhas"><thead><tr><th>Forma</th><th>Quem assume</th><th>Desconto máx. (%)</th></tr></thead><tbody>${MOD_PAG.map(([k, n]) => `<tr><td>${n}</td><td><select data-q="${k}"><option value="">— não definido —</option><option ${regras[k]?.quem === "Clínica" ? "selected" : ""}>Clínica</option><option ${regras[k]?.quem === "Cliente" ? "selected" : ""}>Cliente</option></select></td><td><input data-d="${k}" style="width:70px" value="${regras[k]?.descMax ?? ""}"></td></tr>`).join("")}</tbody></table>`,
    async () => { const mod = {}; MOD_PAG.forEach(([k]) => { const q = $(`[data-q="${k}"]`).value, d = numBR($(`[data-d="${k}"]`).value); if (q || d != null) mod[k] = { quem: q, descMax: d }; }); await setDoc(doc(db, "taxasPagamento", "_regras"), { mod }); toast("Regras salvas."); render(); }));
}
function modalMaq(m) {
  abrirModal(m.id ? "Editar maquininha" : "Nova maquininha", `<label>Nome (ex.: Stone, Rede, Cielo)<input name="nome" required value="${esc(m.nome || "")}"></label>
    <p class="small">Taxa de cada forma, em % (deixe em branco se não existe):</p><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:6px">${MOD_PAG.map(([k, n]) => `<label class="small">${n}<input data-t="${k}" value="${m.taxas?.[k] ?? ""}"></label>`).join("")}</div>
    <label>Observações<input name="obs" value="${esc(m.obs || "")}" placeholder="ex.: recebe em 1 dia útil"></label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="ativa" ${m.ativa === false ? "" : "checked"}> Maquininha em uso</label>${m.id ? `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="apagar"> Apagar esta maquininha</label>` : ""}`,
  async (f) => { if (m.id && f.apagar) { if (!confirm("Apagar esta maquininha?")) throw new Error("Cancelado."); await deleteDoc(doc(db, "taxasPagamento", m.id)); toast("Apagada."); return render(); }
    const taxas = {}; MOD_PAG.forEach(([k]) => { const x = numBR($(`[data-t="${k}"]`).value); if (x != null) taxas[k] = x; });
    const dados = { nome: f.nome.trim(), taxas, obs: f.obs || "", ativa: !!f.ativa }; m.id ? await updateDoc(doc(db, "taxasPagamento", m.id), dados) : await addDoc(collection(db, "taxasPagamento"), dados); toast("Maquininha salva."); render(); });
}


/* ================= TUTORES E PACIENTES (perfil, falecimento, inativar) ================= */
let tutBusca = "", tutSel = "", tutTipo = "completos", tutPet = "";
async function telaTutores(v, modo = "completos") {
  if (modo !== tutTipo) { tutTipo = modo; tutSel = ""; tutPet = ""; }
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  const TD = Object.fromEntries((await getDocs(collection(db, "tutores")).catch(() => ({ docs: [] }))).docs.map((d) => [d.id, d.data()]));
  const chaveT = (p) => soDig(p.tutorCpf) || "n:" + norm(p.tutorNome || p.nome);
  const T = {}; pets.forEach((p) => (T[chaveT(p)] ??= { k: chaveT(p), nome: p.tutorNome || "(sem nome)", cpf: p.tutorCpf, tel: p.whatsapp || p.telefone || "", pets: [] }).pets.push(p));
  const pend = (p) => vacs.filter((x) => x.petId === p.id && x.status === "Agendada").length;
  const inativoT = (t) => t.pets.length && t.pets.every((p) => p.tutorInativo);
  const lista = Object.values(T).sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
  const ehPre = (t) => t.pets.length > 0 && t.pets.every((p) => p.precadastro);
  v.innerHTML = `<div class="barra"><h2>${modo === "pre" ? "Tutores e animais — Pré-cadastrados" : "Tutores e animais — Cadastrados"}</h2><input id="tuB" placeholder="🔎 Buscar tutor, CPF, telefone ou nome do pet…" value="${esc(tutBusca)}" style="min-width:280px"><button class="btn primary" id="tuNovo">+ Novo paciente / tutor</button></div>
    <p class="muted small">Entre no tutor para ver os pacientes dele. Em cada paciente você pode marcar <b>animal faleceu</b>; no tutor, <b>inativar</b>. Em ambos os casos os próximos compromissos (vacina, quimio, medicação, lembretes) saem da agenda e param as mensagens. O histórico fica guardado.</p>
    <p class="small"><b>${modo === "pre" ? "📝 Pré-cadastrados" : "✅ Cadastrados"}:</b> ${lista.filter((t) => ehPre(t) === (modo === "pre")).length} tutor(es)${modo === "pre" ? ` · <a href="#tutores">ver cadastrados (${lista.filter((t) => !ehPre(t)).length})</a>` : ` · <a href="#tutores-pre">ver pré-cadastrados (${lista.filter(ehPre).length})</a>`}</p>
    <div class="duas" style="align-items:start"><div id="tuLista"></div><div id="tuPerfil"></div></div><div id="tuHist"></div>`;
    const des = () => { const b = norm(tutBusca), bd = soDig(tutBusca);
    const L = lista.filter((t) => (tutTipo === "todos" || (tutTipo === "pre") === ehPre(t)) && (!b || norm(t.nome).includes(b) || (bd.length >= 3 && soDig([t.cpf, t.tel, ...t.pets.flatMap((p) => [p.telefone, p.whatsapp, p.microchip])].join(" ")).includes(bd)) || t.pets.some((p) => norm(p.nome).includes(b) || norm(p.nome + " " + (p.tutorNome || "")).includes(b)))).slice(0, 80);
    $("#tuLista").innerHTML = `<div class="tabela-wrap"><table class="tab-linhas"><tbody>${L.map((t) => `<tr data-t="${esc(t.k)}" style="cursor:pointer;${tutSel === t.k ? "background:#dcebff" : ""}${inativoT(t) ? ";opacity:.6" : ""}"><td><b>${esc(t.nome)}</b> ${inativoT(t) ? `<span class="tag critico">inativo</span>` : ""}<div class="small muted">${esc(t.tel)} ${t.cpf ? "· CPF " + fmtCpf(t.cpf) : ""}</div></td><td class="small">${t.pets.map((p) => `${p.obito ? "🕊 " : ""}${esc(p.nome)}`).join(", ")}</td></tr>`).join("") || `<tr><td class="muted">Ninguém encontrado.</td></tr>`}</tbody></table></div>`; };
  const perfil = () => { const t = T[tutSel]; if (!t) { $("#tuPerfil").innerHTML = `<p class="muted">Escolha um tutor na lista.</p>`; return; }
    $("#tuPerfil").innerHTML = `<div class="card" style="padding:12px"><h3 style="margin:0">${esc(t.nome)} ${inativoT(t) ? `<span class="tag critico">tutor inativo</span>` : ""}</h3><div class="muted">CPF ${fmtCpf(t.cpf) || "—"} · ${esc(t.tel || "sem telefone")}</div>
      ${(() => { const d = TD[soDig(t.cpf)] || {}; return [d.email && "✉️ " + esc(d.email), d.endereco && "📍 " + esc(d.endereco), d.obs && "📝 " + esc(d.obs)].filter(Boolean).map((x) => `<div class="small">${x}</div>`).join(""); })()}${ehPre(t) ? `<div><span class="tag alerta">Pré-cadastro — ainda não validado</span></div>` : ""}<div class="acoes-linha" style="margin:8px 0"><button class="btn primary" id="tuAddPet">➕ Adicionar outro pet a este tutor</button><button class="btn" id="tuEdTut">✏️ Editar tutor / complementar</button>${inativoT(t) ? `<button class="btn" id="tuReat">✅ Reativar tutor</button>` : `<button class="btn danger" id="tuInat">🚫 Inativar tutor</button>`}</div>
      <h4>Pacientes</h4>${t.pets.map((p) => `<div class="card" style="padding:8px;margin:6px 0;border-left:5px solid ${p.obito ? "#777" : p.tutorInativo ? "#c0392b" : "#1f9d55"}"><b>${esc(p.nome)}</b> <span class="muted small">${esc([p.especie, p.raca, p.sexo, idadeDe(p.nascimento)].filter(Boolean).join(" · "))}</span>
        <div>${p.obito ? `<span class="tag neutro">🕊 Faleceu${p.faleceuEm ? " em " + fmtData(p.faleceuEm) : ""}</span>` : p.tutorInativo ? `<span class="tag critico">Inativo (tutor)</span>` : `<span class="tag ok">Vivo / ativo</span>`} <span class="small muted">${pend(p)} compromisso(s) pendente(s)</span></div>
        <div class="acoes-linha" style="margin-top:6px"><button class="btn small primary" data-hi="${p.id}">📚 Histórico</button>${p.precadastro ? `<button class="btn small" data-val="${p.id}">✅ Validar cadastro</button>` : ""}<button class="btn small" data-ed="${p.id}">✏️ Editar</button><button class="btn small" data-ct="${p.id}">💉 Cartão de vacina</button><a class="btn small" href="#amb-paciente" data-ag="${p.id}">📅 Agendar</a>
          ${p.obito ? `<button class="btn small" data-vivo="${p.id}">Desfazer falecimento</button>` : `<button class="btn small danger" data-fal="${p.id}">🕊 Animal faleceu</button>`}</div></div>`).join("")}</div>`;
    $("#tuInat") && ($("#tuInat").onclick = () => abrirModal(`Inativar tutor — ${t.nome}`, `<label>Motivo<select name="motivo">${opts(["Não é mais cliente", "Mudou de cidade", "Pediu para não receber mensagens", "Outro"])}</select></label><label>Observação<input name="obs"></label>
      <p class="muted small">Todos os compromissos pendentes de <b>${t.pets.length} paciente(s)</b> (${t.pets.reduce((n, p) => n + pend(p), 0)} item(ns)) serão <b>removidos da agenda</b> e as mensagens param. O histórico continua guardado.</p>`,
      async (f) => { for (const p of t.pets) { await updateDoc(doc(db, "pets", p.id), { tutorInativo: true, semAviso: true, motivoSemAviso: "Tutor inativo — " + f.motivo + (f.obs ? ": " + f.obs : ""), semAvisoEm: hoje() });
        for (const x of vacs.filter((y) => y.petId === p.id && y.status === "Agendada")) await updateDoc(doc(db, "vacinacoes", x.id), { status: "Cancelada", motivoCancelamento: "Tutor inativo", atualizadoPor: usuario.nome }); } toast("Tutor inativado."); render(); }, "Inativar"));
    $("#tuReat") && ($("#tuReat").onclick = async () => { for (const p of t.pets) await updateDoc(doc(db, "pets", p.id), { tutorInativo: false, ...(p.obito ? {} : { semAviso: false, motivoSemAviso: "" }) }); toast("Tutor reativado."); render(); }); };
  des(); perfil();
  $("#tuB").oninput = (e) => { tutBusca = e.target.value; des(); };
  $("#tuNovo").onclick = () => modalPet();
  $("#tuPerfil").addEventListener("click", async (e) => { const b = e.target.closest("[data-hi],[data-val],#tuEdTut"); if (!b) return; const t = T[tutSel]; if (!t) return;
    if (b.id === "tuEdTut") { const d = TD[soDig(t.cpf)] || {}, p0 = t.pets[0] || {};
      return abrirModal(`Editar tutor — ${t.nome}`, `<label>Nome completo<input name="nome" required value="${esc(t.nome)}"></label><div class="duas"><label>Telefone<input name="telefone" value="${esc(p0.telefone || "")}"></label><label>WhatsApp<input name="whatsapp" value="${esc(p0.whatsapp || "")}"></label></div>
        <label>E-mail<input name="email" value="${esc(d.email || "")}"></label><label>Endereço<input name="endereco" value="${esc(d.endereco || "")}"></label><label>Observações (como prefere ser atendido, indicação, etc.)<textarea name="obs" rows="3">${esc(d.obs || "")}</textarea></label>`,
        async (f) => { const cpf = soDig(t.cpf); if (cpf) await setDoc(doc(db, "tutores", cpf), { cpf, nome: f.nome.trim(), telefone: f.telefone, whatsapp: f.whatsapp, email: f.email.trim(), endereco: f.endereco.trim(), obs: f.obs.trim() }, { merge: true });
          for (const p of t.pets) await updateDoc(doc(db, "pets", p.id), { tutorNome: f.nome.trim(), telefone: f.telefone, whatsapp: f.whatsapp }); toast("Tutor atualizado."); }); }
    const p = t.pets.find((x) => x.id === (b.dataset.hi || b.dataset.val)); if (!p) return;
    if (b.dataset.val) { if (!confirm(`Validar o cadastro de ${p.nome}? Ele passa para os cadastros completos.`)) return; await updateDoc(doc(db, "pets", p.id), { precadastro: false, validadoPor: usuario.nome, validadoEm: hoje() }); toast("Cadastro validado."); return render(); }
    tutPet = p.id; historicoPet(p, vacs); });
  if (tutPet) { const pp = pets.find((x) => x.id === tutPet); if (pp && T[tutSel]?.pets.includes(pp)) historicoPet(pp, vacs); }
  $("#tuPerfil").addEventListener("click", (e) => { if (!e.target.closest("#tuAddPet")) return; const t = lista.find((x) => x.k === tutSel), b = t && t.pets[0]; if (!b) return; modalPet({ tutorNome: b.tutorNome, tutorCpf: b.tutorCpf, telefone: b.telefone, whatsapp: b.whatsapp }); });
  $("#tuLista").onclick = (e) => { const r = e.target.closest("[data-t]"); if (!r) return; tutSel = r.dataset.t; des(); perfil(); };
  $("#tuPerfil").onclick = (e) => { const b = e.target.closest("[data-ed],[data-ct],[data-fal],[data-vivo],[data-ag]"); if (!b) return; const id = b.dataset.ed || b.dataset.ct || b.dataset.fal || b.dataset.vivo || b.dataset.ag, p = pets.find((x) => x.id === id);
    if (b.dataset.ag) { ambPet = id; ambBusca = ""; return; }
    if (b.dataset.ed) return modalPet(p);
    if (b.dataset.ct) return cartaoVacina(p, vacs.filter((x) => x.petId === p.id));
    if (b.dataset.vivo) return abrirModal(`Desfazer — ${p.nome}`, `<p>Marcar <b>${esc(p.nome)}</b> como vivo(a) e voltar a incluir nas mensagens? Os compromissos cancelados não voltam sozinhos.</p>`, async () => { await updateDoc(doc(db, "pets", p.id), { obito: false, faleceuEm: "", semAviso: !!p.tutorInativo, motivoSemAviso: p.tutorInativo ? p.motivoSemAviso : "" }); toast("Pronto."); render(); }, "Confirmar");
    abrirModal(`Animal faleceu — ${p.nome}`, `<label>Data do falecimento<input type="date" name="data" value="${hoje()}"></label><p class="muted small">${pend(p)} compromisso(s) pendente(s) serão removidos da agenda e nenhuma mensagem será enviada. O histórico e o cartão continuam guardados.</p>`,
      async (f) => { await updateDoc(doc(db, "pets", p.id), { obito: true, faleceuEm: f.data, semAviso: true, motivoSemAviso: "Óbito", semAvisoEm: f.data });
        for (const x of vacs.filter((y) => y.petId === p.id && y.status === "Agendada")) await updateDoc(doc(db, "vacinacoes", x.id), { status: "Cancelada", motivoCancelamento: "Óbito", atualizadoPor: usuario.nome }); toast("Registrado. Nenhuma mensagem será enviada."); render(); }, "Confirmar"); };
}

// Histórico completo do paciente: vacinas, medicações, quimio, exames (com laudo), atendimentos e agendados
async function historicoPet(p, vacs) {
  const box = $("#tuHist"); box.innerHTML = `<p class="muted">Carregando histórico de ${esc(p.nome)}…</p>`;
  const np = norm(p.nome), nt = norm(p.tutorNome || ""), mesmoTut = (x) => !nt || !x || norm(x).includes(nt) || nt.includes(norm(x));
  const [pg, ex, ld, ag] = await Promise.all([getDocs(query(collection(db, "programados"), where("petId", "==", p.id))).catch(() => ({ docs: [] })), getDocs(collection(db, "exames")).catch(() => ({ docs: [] })), getDocs(collection(db, "laudos")).catch(() => ({ docs: [] })), getDocs(collection(db, "agendaAtend")).catch(() => ({ docs: [] }))]);
  const lista = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() })), h = hoje();
  const exs = lista(ex).filter((x) => norm(x.paciente || "") === np && mesmoTut(x.tutor)), laudos = lista(ld).filter((x) => norm(x.paciente || "") === np && mesmoTut(x.tutor));
  const ags = lista(ag).filter((x) => norm(x.pet || "") === np && mesmoTut(x.tutor));
  const L = [
    ...vacs.filter((x) => x.petId === p.id && x.status !== "Cancelada").map((x) => ({ d: x.data, ic: ICONE_TIPO[x.tipo || "Vacina"] || "💉", t: x.vacina, s: [x.categoria, x.protocolo, x.obs].filter(Boolean).join(" · "), futuro: x.status === "Agendada" })),
    ...lista(pg).filter((x) => x.status !== "Cancelado").map((x) => ({ d: x.data, ic: "🩺", t: `${x.tipo || "Atendimento"}: ${x.descricao || ""}`, s: x.obsFeito || x.obs || "", futuro: x.status === "Pendente" })),
    ...ags.filter((x) => x.status !== "Cancelado").map((x) => ({ d: x.data, ic: "🗓️", t: `Consulta: ${x.procedimento || "—"}`, s: `${x.profissional || ""} · ${x.status || ""}`, futuro: x.status === "Agendado" || x.status === "Confirmado" })),
    ...exs.flatMap((x) => (x.exames || []).map((e) => { const l = laudos.find((y) => y.exameId === x.id && norm(y.exame || "") === norm(e.nome || "")) || laudos.find((y) => norm(y.exame || "") === norm(e.nome || "") && (y.dataLaudo || "") >= (x.data || "")); const dd = (x.dataColeta || x.data || (x.criadoEm?.toDate ? x.criadoEm.toDate().toISOString() : "")).slice(0, 10);
      return { d: dd, ic: "🧪", t: `Exame: ${e.nome}`, s: `${e.laboratorio || e.profissional || ""} · ${x.status || ""}${e.resultado ? " · resultado recebido" : ""}`, laudo: l?.id, futuro: dd > h && !l }; }))
  ].filter((x) => x.d).sort((a, b) => b.d.localeCompare(a.d));
  const linha = (x) => `<tr><td>${fmtData(x.d)}</td><td>${x.ic} ${esc(x.t)}</td><td class="small muted">${esc(x.s)}</td><td>${x.laudo ? `<button class="btn small primary" data-lau="${x.laudo}">📝 Ver laudo</button>` : ""}</td></tr>`;
  const prox = L.filter((x) => x.futuro).reverse(), feito = L.filter((x) => !x.futuro);
  box.innerHTML = `<div class="card" style="padding:12px;margin-top:10px"><h3 style="margin:0">📚 Histórico de ${esc(p.nome)} <span class="muted small">${esc([p.especie, p.raca, p.sexo, idadeDe(p.nascimento)].filter(Boolean).join(" · "))}</span></h3>
    <p class="small muted">Tutor: ${esc(p.tutorNome || "")}${p.precadastro ? ' · <span class="tag alerta">pré-cadastro</span>' : ""}. Mostra tudo que foi agendado e realizado na clínica; os exames com laudo liberado abrem pelo botão “Ver laudo”.</p>
    <h4>📅 Agendado / a fazer (${prox.length})</h4><div class="tabela-wrap"><table><tbody>${prox.map(linha).join("") || `<tr><td class="muted">Nada agendado.</td></tr>`}</tbody></table></div>
    <h4>✅ Já realizado (${feito.length})</h4><div class="tabela-wrap"><table><thead><tr><th>Data</th><th>O quê</th><th>Detalhes</th><th></th></tr></thead><tbody>${feito.map(linha).join("") || `<tr><td colspan="4" class="muted">Sem histórico ainda.</td></tr>`}</tbody></table></div></div>`;
  box.onclick = (e) => { const b = e.target.closest("[data-lau]"); if (b) verLaudo(b.dataset.lau); };
  box.scrollIntoView({ behavior: "smooth" });
}

/* ================= PROTOCOLOS DE VACINA (criar e editar) ================= */
let PROTOS_CUSTOM = [];
async function carregarProtoCustom() { try { PROTOS_CUSTOM = (await getDocs(collection(db, "protocolosVacina"))).docs.map((d) => ({ ...d.data(), id: "c-" + d.id, docId: d.id, custom: true })); } catch { PROTOS_CUSTOM = []; } }
const protosDoPet = (esp) => [...protocolosDaEspecie(esp), ...PROTOS_CUSTOM.filter((x) => x.especie === "Ambas" || !esp || x.especie === esp)];
const resumoProto = (pr) => pr.partes.map((pt) => pt.tipo === "Notificação" ? `🔔 ${pt.nome}` : `${pt.vacina}: ${pt.doses?.pad || 1} dose(s)${pt.intervalo?.pad ? ` a cada ${pt.intervalo.pad} ${pt.intervalo.un || "dias"}` : ""}${pt.anual ? " + reforço anual" : ""}`).join(" · ");
async function telaProtoCad(v) {
  await carregarProtoCustom();
  v.innerHTML = `<div class="barra"><h2>Protocolos de vacina</h2><button class="btn primary" id="pcNovoP">+ Novo protocolo</button></div>
    <p class="muted small">Aqui você cria e edita protocolos. Para usar: em <a href="#protocolos">Pacientes e protocolos</a>, escolha o paciente e clique em <b>Aplicar protocolo</b>. As doses entram na agenda; ao aplicar cada vacina ela vira “feita” na agenda e aparece no cartão de vacina.</p>
    <h3>Meus protocolos</h3><div class="tabela-wrap"><table class="tab-linhas"><thead><tr><th>Protocolo</th><th>Espécie</th><th>O que tem</th><th></th></tr></thead><tbody>${PROTOS_CUSTOM.map((pr) => `<tr><td><b>${esc(pr.nome)}</b></td><td>${esc(pr.especie)}</td><td class="small">${esc(resumoProto(pr))}</td><td class="acoes-linha"><button class="btn small" data-e="${pr.docId}">✏️ Editar</button><button class="btn small danger" data-d="${pr.docId}">🗑</button></td></tr>`).join("") || `<tr><td colspan="4" class="muted">Nenhum protocolo próprio ainda. Crie um novo ou duplique um da lista abaixo.</td></tr>`}</tbody></table></div>
    <h3>Protocolos prontos do sistema</h3><div class="tabela-wrap"><table class="tab-linhas"><tbody>${PROTOCOLOS_BASE().map((pr) => `<tr><td><b>${esc(pr.nome)}</b></td><td>${esc(pr.especie)}</td><td class="small">${esc(resumoProto(pr))}</td><td><button class="btn small" data-dup="${pr.id}">Duplicar e editar</button></td></tr>`).join("")}</tbody></table></div>`;
  $("#pcNovoP").onclick = () => modalProtoCad();
  v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.e) return modalProtoCad(PROTOS_CUSTOM.find((x) => x.docId === b.dataset.e));
    if (b.dataset.dup) { const o = PROTOCOLOS_BASE().find((x) => x.id === b.dataset.dup); return modalProtoCad({ ...JSON.parse(JSON.stringify(o)), nome: o.nome + " (meu)", docId: "" }); }
    if (b.dataset.d && confirm("Apagar este protocolo? (O que já foi aplicado em pacientes continua na agenda.)")) { await deleteDoc(doc(db, "protocolosVacina", b.dataset.d)); render(); } };
}
const PROTOCOLOS_BASE = () => protocolosDaEspecie("");
function modalProtoCad(pr = {}) {
  const P = (pr.partes || [{ vacina: "", doses: { pad: 3 }, intervalo: { pad: 21 }, anual: true }]).map((pt) => pt.tipo === "Notificação" ? { aviso: true, nome: pt.nome || (pt.variantes || [])[0] || "" } : { aviso: false, nome: pt.vacina || "", doses: pt.doses?.pad || 1, iv: pt.intervalo?.pad || 0, un: pt.intervalo?.un || "dias", anual: !!pt.anual });
  abrirModal(pr.docId ? "Editar protocolo" : "Novo protocolo", `<div class="duas"><label>Nome do protocolo<input name="nome" required value="${esc(pr.nome || "")}" placeholder="ex.: Filhote de cão — meu protocolo"></label><label>Espécie<select name="especie">${opts(["Canina", "Felina", "Ambas"], pr.especie || "Canina")}</select></label></div>
    <datalist id="dlPv">${VACINAS.map((x) => `<option value="${esc(x.nome)}">`).join("")}</datalist><h4 style="margin:8px 0 4px">Etapas</h4><div id="pvL"></div><div class="acoes-linha"><button type="button" class="btn small" id="pvAddV">+ Vacina</button><button type="button" class="btn small" id="pvAddA">+ Aviso (ex.: fazer teste antes)</button></div>
    <p class="muted small">Cada vacina: quantas doses e de quantos em quantos dias (ou meses). “Repetir todo ano” cria o reforço anual. As datas são calculadas quando você aplicar o protocolo a um paciente.</p>`,
  async (f) => { if (!P.length || P.some((x) => !x.nome.trim())) throw new Error("Preencha o nome de todas as etapas.");
    const partes = P.map((x) => x.aviso ? { nome: x.nome.trim(), tipo: "Notificação", antes: true } : { vacina: x.nome.trim(), doses: { pad: Math.max(1, Number(x.doses) || 1), ops: [1, 2, 3, 4, 5, 6] }, ...(Number(x.iv) > 0 ? { intervalo: { pad: Number(x.iv), ops: [Number(x.iv)], un: x.un } } : {}), anual: !!x.anual });
    const d = { nome: f.nome.trim(), especie: f.especie, partes, atualizadoPor: usuario.nome };
    pr.docId ? await updateDoc(doc(db, "protocolosVacina", pr.docId), d) : await addDoc(collection(db, "protocolosVacina"), { ...d, criadoPor: usuario.nome });
    toast("Protocolo salvo."); render(); }, "Salvar protocolo");
  $("#modal .modal-card").style.width = "min(820px,100%)";
  const des = () => { $("#pvL").innerHTML = P.map((x, i) => x.aviso ? `<div class="card" data-i="${i}" style="padding:6px;margin:4px 0;display:grid;grid-template-columns:30px 1fr auto;gap:6px;align-items:center"><span>🔔</span><input data-k="nome" value="${esc(x.nome)}" placeholder="texto do aviso"><button type="button" class="btn small danger" data-del="${i}">✕</button></div>`
      : `<div class="card" data-i="${i}" style="padding:6px;margin:4px 0;display:grid;grid-template-columns:30px 2fr .7fr .7fr .8fr auto auto;gap:6px;align-items:center"><span>💉</span><input data-k="nome" list="dlPv" value="${esc(x.nome)}" placeholder="vacina"><input type="number" min="1" data-k="doses" value="${x.doses}" title="doses"><input type="number" min="0" data-k="iv" value="${x.iv}" title="intervalo"><select data-k="un"><option value="dias" ${x.un === "dias" ? "selected" : ""}>dias</option><option value="meses" ${x.un === "meses" ? "selected" : ""}>meses</option></select><label style="flex-direction:row;gap:4px;align-items:center;margin:0"><input type="checkbox" data-k="anual" ${x.anual ? "checked" : ""}> anual</label><button type="button" class="btn small danger" data-del="${i}">✕</button></div>`).join("") + `<div class="small muted">Colunas da vacina: nome · nº de doses · intervalo · dias/meses · repetir todo ano</div>`; };
  des(); const c = $("#modalCorpo");
  c.onkeydown = (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); };
  c.oninput = c.onchange = (e) => { const k = e.target.dataset?.k; if (k) P[Number(e.target.closest("[data-i]").dataset.i)][k] = e.target.type === "checkbox" ? e.target.checked : e.target.value; };
  c.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.del !== undefined) { P.splice(Number(b.dataset.del), 1); des(); } if (b.id === "pvAddV") { P.push({ aviso: false, nome: "", doses: 1, iv: 21, un: "dias", anual: true }); des(); } if (b.id === "pvAddA") { P.push({ aviso: true, nome: "" }); des(); } };
}

/* ---------- Pets, tutores e cartão ---------- */
async function telaPets(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  let busca = "";
  v.innerHTML = `<div class="barra"><h2>Pets e cartões de vacina</h2><input id="ptB" placeholder="Buscar pet, tutor ou CPF…"><button class="btn primary" id="ptNovo">+ Novo pet</button></div>
  <p class="muted small">O tutor acessa o cartão online em <b>${esc(location.origin + location.pathname.replace(/[^/]*$/, ""))}tutor.html</b> com o CPF e a senha que você cria aqui (botão "Acesso do tutor").</p>
  <div class="tabela-wrap"><table><thead><tr><th>Pet</th><th>Tutor</th><th>CPF</th><th>Telefone</th><th>Vacinas</th><th>Portal</th><th></th></tr></thead><tbody id="ptTb"></tbody></table></div>`;
  const des = () => { const b = busca.toLowerCase(), bd = soDig(busca);
    $("#ptTb").innerHTML = pets.filter((p) => !b || `${p.nome} ${p.tutorNome}`.toLowerCase().includes(b) || (bd && p.tutorCpf?.includes(bd))).map((p) => { const n = vacs.filter((x) => x.petId === p.id && x.status === "Aplicada").length;
      return `<tr><td><b>${esc(p.nome)}</b><div class="muted small">${esc([p.especie, p.raca, p.sexo, idadeDe(p.nascimento)].filter(Boolean).join(" · "))}</div></td><td>${esc(p.tutorNome || "")}</td><td class="small">${fmtCpf(p.tutorCpf)}</td><td class="small">${esc(p.telefone || "")}</td>
      <td>${n} dose(s)</td><td>${p.tutorUid ? `<span class="tag ok">Ativo</span>` : `<span class="tag neutro">Sem acesso</span>`}</td>
      <td class="acoes-linha"><button class="btn small primary" data-c="${p.id}">Cartão</button><button class="btn small" data-v="${p.id}">+ Vacina</button><button class="btn small" data-pt="${p.id}">Protocolos</button><button class="btn small" data-a="${p.id}">Acesso do tutor</button><button class="btn small" data-e="${p.id}">Editar</button></td></tr>`; }).join("") || `<tr><td colspan="7" class="muted">Nenhum pet.</td></tr>`; };
  des(); $("#ptB").oninput = (e) => { busca = e.target.value; des(); };
  $("#ptNovo").onclick = () => modalPet();
  $("#ptTb").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const p = pets.find((x) => x.id === Object.values(b.dataset)[0]);
    if (b.dataset.c) cartaoVacina(p, vacs.filter((x) => x.petId === p.id)); if (b.dataset.v) modalVacina(p, { hist: vacs.filter((x) => x.petId === p.id) }); if (b.dataset.pt) { protoPet = p.id; location.hash = "#protocolos"; } if (b.dataset.a) modalAcessoTutor(p); if (b.dataset.e) modalPet(p); };
}

function modalPet(p = {}) {
  abrirModal(p.id ? "Editar pet" : "Novo pet", `
    <div class="duas"><label>Nome do pet<input name="nome" required value="${esc(p.nome)}"></label><label>Espécie<select name="especie">${opts(["Canina", "Felina", "Outra"], p.especie)}</select></label></div>
    <div class="duas"><label>Raça<input name="raca" value="${esc(p.raca)}"></label><label>Sexo<select name="sexo">${opts(["Macho", "Fêmea", "Macho castrado", "Fêmea castrada"], p.sexo)}</select></label></div>
    <div class="duas"><label>Nascimento<input type="date" name="nascimento" value="${esc(p.nascimento)}"></label><label>Pelagem / sinais<input name="pelagem" value="${esc(p.pelagem)}"></label></div>
    <hr><div class="duas"><label>Nome do tutor<input name="tutorNome" required value="${esc(p.tutorNome)}"></label><label>CPF do tutor<input name="tutorCpf" required value="${fmtCpf(p.tutorCpf)}"></label></div>
    <div class="duas"><label>Telefone do tutor<input name="telefone" value="${esc(p.telefone)}" placeholder="(11) 3333-0000"></label><label>WhatsApp do tutor<input name="whatsapp" value="${esc(p.whatsapp)}" placeholder="(11) 99999-0000"></label></div>
    <label>Microchip do pet<input name="microchip" inputmode="numeric" value="${esc(p.microchip)}" placeholder="15 números (opcional)"></label>
    <div class="duas"><label>Peso (kg)<input name="peso" value="${esc(p.peso)}" placeholder="ex.: 12,5"></label><label>Temperamento<select name="temperamento">${opts(["", "Tranquilo", "Muito medroso", "Arisco / reativo", "Não gosta de outros animais"], p.temperamento)}</select></label></div>`,
  async (f) => {
    if (!cpfValido(f.tutorCpf)) throw new Error("CPF inválido.");
    const cpf = soDig(f.tutorCpf);
    const tut = await getDoc(doc(db, "tutores", cpf));
    const tutorUid = tut.exists() ? tut.data().uid || "" : "";
    await setDoc(doc(db, "tutores", cpf), { cpf, nome: f.tutorNome.trim(), telefone: f.telefone, whatsapp: f.whatsapp || "", ...(tut.exists() ? {} : { uid: "", criadoEm: serverTimestamp() }) }, { merge: true });
    const d = { nome: f.nome.trim(), especie: f.especie, raca: f.raca, sexo: f.sexo, nascimento: f.nascimento, pelagem: f.pelagem, tutorNome: f.tutorNome.trim(), tutorCpf: cpf, telefone: f.telefone, whatsapp: f.whatsapp || "", microchip: soDig(f.microchip), tutorUid, ativo: true };
    d.peso = f.peso || ""; d.temperamento = f.temperamento || "";
    p.id ? await updateDoc(doc(db, "pets", p.id), d) : await addDoc(collection(db, "pets"), { ...d, criadoEm: serverTimestamp() });
    toast("Pet salvo.");
  });
}

// Cria (ou recria) o login do tutor: e-mail interno <cpf>.<versão>@DOMINIO_TUTOR. Nenhum e-mail é enviado.
function modalAcessoTutor(p) {
  const senhaSug = Math.random().toString(36).slice(2, 8);
  abrirModal(`Acesso do tutor — ${p.tutorNome}`, `
    <p class="small">O tutor entra no <b>portal do cartão de vacina</b> com o <b>CPF ${fmtCpf(p.tutorCpf)}</b> e a senha abaixo. Ele vê todos os pets ligados a esse CPF.
    ${p.tutorUid ? "<br><b>Já existe um acesso.</b> Salvar cria uma <b>nova senha</b> (a anterior deixa de funcionar)." : ""}</p>
    <label>Senha (mín. 6 caracteres)<input name="senha" required minlength="6" value="${senhaSug}"></label>`,
  async (f) => {
    const cpf = p.tutorCpf; const h = await sha256(cpf);
    const ac = await getDoc(doc(db, "acessos", h)); const versao = (ac.exists() ? ac.data().v : 0) + 1;
    const sec = initializeApp(firebaseConfig, "tut" + Date.now());
    let uid;
    try { uid = (await createUserWithEmailAndPassword(getAuth(sec), `${cpf}.${versao}@${DOMINIO_TUTOR}`, f.senha)).user.uid; await signOut(getAuth(sec)); }
    finally { await deleteApp(sec); }
    await setDoc(doc(db, "acessos", h), { v: versao });
    await updateDoc(doc(db, "tutores", cpf), { uid });
    for (const pd of (await getDocs(query(collection(db, "pets"), where("tutorCpf", "==", cpf)))).docs) await updateDoc(pd.ref, { tutorUid: uid });
    for (const vd of (await getDocs(query(collection(db, "vacinacoes"), where("tutorCpf", "==", cpf)))).docs) await updateDoc(vd.ref, { tutorUid: uid });
    const portal = location.origin + location.pathname.replace(/[^/]*$/, "") + "tutor.html";
    const msg = `Olá, ${p.tutorNome.split(" ")[0]}! 🐾 O cartão de vacina online do(a) ${p.nome} já está disponível.\nAcesse: ${portal}\nCPF: ${fmtCpf(cpf)}\nSenha: ${f.senha}\n(Você pode trocar a senha dentro do portal.)`;
    abrirModal("Acesso criado ✅", `<textarea rows="7" readonly>${esc(msg)}</textarea>${zapDe(p) ? `<p><a class="btn primary" target="_blank" href="${waLink(zapDe(p), msg)}">Enviar pelo WhatsApp</a></p>` : ""}`, async () => {}, "Fechar");
    throw new Error(""); // mantém o modal de resultado aberto
  }, "Criar acesso");
}

function cartaoVacina(p, vacs) {
  if (!document.getElementById("cvCss")) { const st = document.createElement("style"); st.id = "cvCss"; st.textContent = CARTAO_CSS; document.head.appendChild(st); }
  abrirModal(`Cartão de vacina — ${p.nome}`, cartaoHtml(p, vacs, CLINICA), async () => imprimirCartao(p, vacs), "⬇ Baixar PDF / imprimir");
  $("#modal .modal-card").style.width = "min(900px,100%)";
}
function imprimirCartao(p, vacs) {
  const arq = `Cartao de vacina - ${p.nome}`.replace(/[\\/:*?"<>|]/g, "");
  const barra = `<div class="barra-pdf"><span>Cartão pronto. Baixe o PDF ou imprima.</span><button onclick="baixar()">⬇ Baixar PDF</button><button onclick="window.print()">🖨 Imprimir</button></div>`;
  const w = window.open("", "_blank");
  w.document.write(`<html><head><meta charset="utf-8"><title>${esc(arq)}</title><style>${CARTAO_CSS} body{margin:0} @page{size:A4 landscape;margin:8mm}
    .barra-pdf{position:sticky;top:0;background:#1d4f9f;color:#fff;padding:8px 12px;display:flex;gap:10px;align-items:center;z-index:9}.barra-pdf button{padding:6px 12px;border:0;border-radius:6px;cursor:pointer;font-weight:600}@media print{.barra-pdf{display:none}}
    #folha{padding:10mm} *{animation:none!important;transition:none!important} .cv-livro{opacity:1!important;transform:none!important} .cv-fechar{display:none!important} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style><script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"><\/script></head><body>${barra}<div id="folha">${cartaoHtml(p, vacs, CLINICA, { aberto: true })}</div>
    <script>function baixar(){ if(!window.html2pdf){ alert('Na janela de impressão escolha "Salvar como PDF".'); return window.print(); }
      html2pdf().set({margin:[6,6,6,6],filename:${JSON.stringify(arq + ".pdf")},image:{type:"jpeg",quality:.96},html2canvas:{scale:2,useCORS:true},jsPDF:{unit:"mm",format:"a4",orientation:"landscape"}}).from(document.getElementById("folha")).save(); }<\/script></body></html>`);
  w.document.close();
}

/* ---------- Vencimentos por faixa ---------- */
const FAIXAS_VENC = [[3, "Até 3 dias"], [7, "Até 1 semana"], [15, "Até 15 dias"], [30, "Até 30 dias"], [90, "Até 3 meses"]];
let vencF = { faixa: 7, vacina: "", soSemAviso: false };
async function telaVencimentos(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  const base = situacaoVacinas(pets, vacs).filter((l) => l.prox && l.prox >= hoje() && !l.ag && l.st !== "Não veio")
    .map((l) => ({ ...l, dias: Math.round((new Date(l.prox + "T12:00") - new Date(hoje() + "T12:00")) / 864e5) }));
  const deFaixa = (l, lim) => { const i = FAIXAS_VENC.findIndex(([d]) => d === lim); const ant = i > 0 ? FAIXAS_VENC[i - 1][0] : -1; return l.dias > ant && l.dias <= lim; };
  const nomes = [...new Set(base.map((l) => l.vacina))].sort();
  const avisados = new Set((await getDocs(query(collection(db, "avisosVacina"), where("em", ">=", addDias(-30))))).docs.map((d) => d.data().chave));
  const chave = (l) => `${l.p.id}|${l.vacina}|${l.prox}`;
  v.innerHTML = `<div class="barra"><h2>Vacinas a vencer</h2><select id="vnVac"><option value="">Todas as vacinas</option>${opts(nomes, vencF.vacina)}</select>
    <label style="flex-direction:row;gap:6px;align-items:center;margin:0"><input type="checkbox" id="vnSem" ${vencF.soSemAviso ? "checked" : ""}> Só quem ainda não foi avisado</label>
    <button class="btn" id="vnGrupo">📋 Texto para o grupo</button><button class="btn" id="vnCsv">Exportar contatos</button></div>
  <div class="grid">${FAIXAS_VENC.map(([d, n]) => { const q = base.filter((l) => deFaixa(l, d) && (!vencF.vacina || l.vacina === vencF.vacina)).length;
    return `<div class="card kpi" data-fx="${d}" style="cursor:pointer;${vencF.faixa === d ? "outline:3px solid var(--azul)" : ""}"><span class="muted">${n}</span><b style="color:var(--${d <= 7 ? "vermelho" : d <= 30 ? "amarelo" : "azul"})">${q}</b></div>`; }).join("")}</div>
  <p class="muted small">Cada faixa mostra só quem vence dentro dela (ex.: "Até 1 semana" = de 4 a 7 dias). Ao clicar em WhatsApp, o aviso fica marcado para não mandar duas vezes.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Vence em</th><th>Pet</th><th>Tutor / telefone</th><th>Vacina</th><th>Última dose</th><th>Aviso</th><th></th></tr></thead><tbody id="vnTb"></tbody></table></div>`;
  const msg = (l) => `Olá, ${l.p.tutorNome?.split(" ")[0] || ""}! Aqui é da ${CLINICA.nome} 🐾\nA vacina *${l.vacina}* do(a) *${l.p.nome}* vence ${l.dias === 0 ? "*hoje*" : l.dias === 1 ? "*amanhã*" : `em *${l.dias} dias* (${fmtData(l.prox)})`}.\nQuer agendar? É só responder esta mensagem. 💉`;
  let vis = [];
  const des = () => {
    vis = base.filter((l) => deFaixa(l, vencF.faixa) && (!vencF.vacina || l.vacina === vencF.vacina) && (!vencF.soSemAviso || !avisados.has(chave(l)))).sort((a, b) => a.dias - b.dias);
    $("#vnTb").innerHTML = vis.map((l, i) => `<tr><td><b>${l.dias === 0 ? "Hoje" : l.dias === 1 ? "Amanhã" : l.dias + " dias"}</b><div class="muted small">${fmtData(l.prox)}</div></td>
      <td><b>${esc(l.p.nome)}</b><div class="muted small">${esc(l.p.especie || "")}</div></td><td>${esc(l.p.tutorNome || "")}<div class="muted small">${esc(l.p.telefone || "")}</div></td>
      <td>${esc(l.vacina)}</td><td>${fmtData(l.ult?.data)}</td><td>${avisados.has(chave(l)) ? `<span class="tag ok">avisado</span>` : `<span class="tag neutro">não</span>`}</td>
      <td class="acoes-linha">${(l.p.whatsapp || l.p.telefone) ? `<a class="btn small primary" target="_blank" data-wa="${i}" href="${waLink(l.p.whatsapp || l.p.telefone, msg(l))}">WhatsApp</a>` : ""}<button class="btn small" data-ag="${i}">Agendar</button></td></tr>`).join("")
      || `<tr><td colspan="7" class="muted">Ninguém vence nesta faixa.</td></tr>`;
  };
  des();
  v.querySelectorAll("[data-fx]").forEach((c) => (c.onclick = () => { vencF.faixa = Number(c.dataset.fx); render(); }));
  $("#vnVac").onchange = (e) => { vencF.vacina = e.target.value; render(); };
  $("#vnSem").onchange = (e) => { vencF.soSemAviso = e.target.checked; des(); };
  $("#vnTb").onclick = async (e) => {
    const a = e.target.closest("[data-wa]"); if (a) { const l = vis[a.dataset.wa]; avisados.add(chave(l));
      await addDoc(collection(db, "avisosVacina"), { chave: chave(l), petId: l.p.id, vacina: l.vacina, prox: l.prox, por: usuario.nome, em: hoje() }); setTimeout(des, 300); }
    const b = e.target.closest("[data-ag]"); if (b) { const l = vis[b.dataset.ag]; modalAgendarVacina(l.p, l.vacina, l.prox); }
  };
  $("#vnGrupo").onclick = () => { const fx = FAIXAS_VENC.find(([d]) => d === vencF.faixa)[1].toLowerCase(); const por = {}; vis.forEach((l) => (por[l.vacina] ??= []).push(l));
    const txt = `Olá, pessoal! 🐾 Vacinas que vencem ${fx} na ${CLINICA.nome}:\n\n` + Object.entries(por).map(([vac, ls]) => `💉 *${vac}*\n${ls.map((l) => `• ${l.p.nome} (${l.p.tutorNome?.split(" ")[0] || ""}) – ${fmtData(l.prox)}`).join("\n")}`).join("\n\n") + "\n\nResponda para agendar!";
    abrirModal("Texto para o grupo", `<textarea rows="14" id="gTxt2">${esc(txt)}</textarea>`, async () => { await navigator.clipboard.writeText($("#gTxt2").value); toast("Copiado."); }, "Copiar texto"); };
  $("#vnCsv").onclick = () => { const csv = [["vence_em_dias", "data", "pet", "tutor", "telefone", "vacina", "link_whatsapp"].join(";"), ...vis.map((l) => [l.dias, fmtData(l.prox), l.p.nome, l.p.tutorNome, l.p.telefone, l.vacina, (l.p.whatsapp || l.p.telefone) ? waLink(l.p.whatsapp || l.p.telefone, msg(l)) : ""].map((c) => String(c ?? "").replace(/;/g, ",").replace(/\n/g, " ")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" })); a.download = `vacinas_vencendo_${vencF.faixa}d_${hoje()}.csv`; a.click(); };
}

/* ================= 8 · AMBULATÓRIO (roteiro programado) ================= */
let ambF = { vista: "hoje", tipo: "" };
const RECORR = { "": "Não repete", "1": "Todo dia", "2": "A cada 2 dias", "7": "Toda semana", "15": "A cada 15 dias", "21": "A cada 21 dias", "30": "Todo mês", "90": "A cada 3 meses", "180": "A cada 6 meses", "365": "Todo ano" };
async function telaAmbulatorio(v) {
  const [itens, pets] = await Promise.all([getDocs(query(collection(db, "programados"), orderBy("data"))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), carregarPets()]);
  const abertos = itens.filter((x) => x.status === "Pendente");
  const filtro = { hoje: (x) => x.data === hoje(), semana: (x) => x.data >= hoje() && x.data <= addDias(7), atrasados: (x) => x.data < hoje(), todos: () => true };
  const lista = (ambF.vista === "historico" ? itens.filter((x) => x.status !== "Pendente").reverse().slice(0, 100) : abertos.filter(filtro[ambF.vista])).filter((x) => !ambF.tipo || x.tipo === ambF.tipo);
  const icon = { "Check-up": "🩺", Exame: "🧪", Consulta: "👩‍⚕️", Medicação: "💊", Curativo: "🩹", Retorno: "🔁" };
  v.innerHTML = `<div class="barra"><h2>Ambulatório — roteiro programado</h2><select id="amT"><option value="">Todos os tipos</option>${opts(TIPOS_AMBULATORIO, ambF.tipo)}</select><button class="btn primary" id="amNovo">+ Programar</button></div>
  <div class="tabs">${[["hoje", `Hoje (${abertos.filter(filtro.hoje).length})`], ["semana", `Próximos 7 dias (${abertos.filter(filtro.semana).length})`], ["atrasados", `Atrasados (${abertos.filter(filtro.atrasados).length})`], ["todos", "Todos pendentes"], ["historico", "Histórico"]]
    .map(([k, n]) => `<button class="btn ${ambF.vista === k ? "ativo" : ""}" data-vi="${k}">${n}</button>`).join("")}</div>
  <div class="tabela-wrap"><table><thead><tr><th>Data / hora</th><th>Tipo</th><th>Pet / tutor</th><th>O quê</th><th>Repete</th><th>Responsável</th><th>Situação</th><th></th></tr></thead><tbody>
  ${lista.map((x) => `<tr class="${x.status === "Pendente" && x.data < hoje() ? "linha-alerta" : ""}"><td><b>${fmtData(x.data)}</b> ${esc(x.hora || "")}</td><td>${icon[x.tipo] || ""} ${esc(x.tipo)}</td>
    <td><b>${esc(x.petNome)}</b><div class="muted small">${esc(x.tutorNome || "")} ${esc(x.telefone || "")}</div></td><td>${esc(x.descricao)}${x.obs ? `<div class="muted small">${esc(x.obs)}</div>` : ""}</td>
    <td class="small">${RECORR[x.recorrencia || ""]}</td><td class="small">${esc(x.responsavel || "")}</td>
    <td>${x.status === "Pendente" ? (x.data < hoje() ? `<span class="tag critico">Atrasado</span>` : `<span class="tag alerta">Pendente</span>`) : `<span class="tag ${x.status === "Feito" ? "ok" : "neutro"}">${x.status}</span><div class="small muted">${esc(x.feitoPor || "")}</div>`}</td>
    <td class="acoes-linha">${x.status === "Pendente" ? `<button class="btn small primary" data-ok="${x.id}">✔ Feito</button><button class="btn small" data-rm="${x.id}">Remarcar</button><button class="btn small" data-fa="${x.id}">Faltou</button>
      ${x.telefone ? `<a class="btn small" target="_blank" href="${waLink(x.telefone, `Olá, ${(x.tutorNome || "").split(" ")[0]}! Lembrete da ${CLINICA.nome} 🐾: ${x.tipo.toLowerCase()} do(a) *${x.petNome}* — ${x.descricao} — em ${fmtData(x.data)}${x.hora ? " às " + x.hora : ""}. Podemos confirmar?`)}">Lembrete</a>` : ""}` : ""}</td></tr>`).join("")
    || `<tr><td colspan="8" class="muted">Nada aqui. 👍</td></tr>`}</tbody></table></div>`;
  v.querySelectorAll("[data-vi]").forEach((b) => (b.onclick = () => { ambF.vista = b.dataset.vi; render(); }));
  $("#amT").onchange = (e) => { ambF.tipo = e.target.value; render(); };
  $("#amNovo").onclick = () => modalProgramar(pets);
  const achar = (id) => itens.find((x) => x.id === id);
  v.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => { const x = achar(b.dataset.ok);
    abrirModal(`Concluir — ${x.petNome}`, `<p>${esc(x.tipo)}: ${esc(x.descricao)}</p><label>Observação do que foi feito<input name="obs"></label>
      ${x.recorrencia ? `<p class="small">Repete: <b>${RECORR[x.recorrencia]}</b>. A próxima será criada para <b>${fmtData(addDiasA(hoje(), Number(x.recorrencia)))}</b>.</p>` : ""}`,
    async (f) => { await updateDoc(doc(db, "programados", x.id), { status: "Feito", feitoPor: usuario.nome, feitoEm: hoje(), obsFeito: f.obs });
      if (x.recorrencia && (!x.ate || addDiasA(hoje(), Number(x.recorrencia)) <= x.ate)) { const { id, ...resto } = x;
        await addDoc(collection(db, "programados"), { ...resto, data: addDiasA(hoje(), Number(x.recorrencia)), status: "Pendente", feitoPor: "", obsFeito: "", criadoEm: serverTimestamp() }); }
      toast("Concluído."); }, "Concluir"); }));
  v.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { const x = achar(b.dataset.rm);
    abrirModal("Remarcar", `<label>Nova data<input type="date" name="data" required value="${x.data}"></label>`,
      async (f) => { await updateDoc(doc(db, "programados", x.id), { data: f.data }); toast("Remarcado."); }, "Salvar"); }));
  v.querySelectorAll("[data-fa]").forEach((b) => (b.onclick = async () => { await updateDoc(doc(db, "programados", b.dataset.fa), { status: "Faltou", feitoPor: usuario.nome, feitoEm: hoje() }); toast("Marcado como falta."); render(); }));
}
function modalProgramar(pets) {
  abrirModal("Programar atendimento", `
    <label>Pet (digite o nome)<input list="dlPets" id="prPet" required placeholder="Pet — tutor"></label><datalist id="dlPets">${pets.map((p) => `<option value="${esc(p.nome)} — ${esc(p.tutorNome)}">`).join("")}</datalist>
    <p class="muted small">Pet ainda não cadastrado? Cadastre em 7 · Vacinas → Pets.</p>
    <div class="duas"><label>Tipo<select name="tipo">${opts(TIPOS_AMBULATORIO)}</select></label><label>Responsável<input name="responsavel" value="${esc(usuario.nome)}"></label></div>
    <label>O quê<input name="descricao" required placeholder="Ex.: Cytopoint 20 mg SC / Hemograma de controle / Check-up geriátrico"></label>
    <div class="duas"><label>Data<input type="date" name="data" required value="${hoje()}"></label><label>Hora<input type="time" name="hora"></label></div>
    <div class="duas"><label>Repetir<select name="recorrencia">${Object.entries(RECORR).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label><label>Repetir até (opcional)<input type="date" name="ate"></label></div>
    <label>Observação<input name="obs"></label>`,
  async (f) => {
    const p = pets.find((p) => `${p.nome} — ${p.tutorNome}` === $("#prPet").value); if (!p) throw new Error("Escolha um pet da lista.");
    await addDoc(collection(db, "programados"), { petId: p.id, petNome: p.nome, tutorNome: p.tutorNome, telefone: p.telefone || "", tipo: f.tipo, descricao: f.descricao.trim(), data: f.data, hora: f.hora,
      recorrencia: f.recorrencia, ate: f.ate, responsavel: f.responsavel, obs: f.obs, status: "Pendente", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    toast("Programado.");
  }, "Programar");
}


/* ================= AMBULATÓRIO · PACIENTE E PRESCRIÇÃO ================= */
// Busca o paciente (já com todo o histórico) e monta a prescrição de medicações: nome, concentração, dose, via e os dias (gerados ou escolhidos um a um).
// Cada dia vira um registro em `vacinacoes` (tipo Medicação), então aparece na agenda do paciente, em "Medicações de hoje" e em Mensagens do dia. Sem regra nova.
const VIAS_MED = ["Oral (VO)", "Subcutânea (SC)", "Intramuscular (IM)", "Intravenosa (IV)", "Tópica", "Oftálmica", "Otológica", "Retal", "Nebulização / inalatória", "Intradérmica", "Outra"];
let ambPet = "", ambBusca = "", progAba = "prog", ambSub = "", ambFaixa = "hoje";
async function telaProgramar(v) {
  v.innerHTML = `<div class="tabs"><button class="btn ${progAba === "prog" ? "ativo" : ""}" data-pa="prog">📅 Programar atendimento</button><button class="btn ${progAba === "msg" ? "ativo" : ""}" data-pa="msg">💬 Mensagens do dia</button></div><div id="progCorpo"></div>`;
  v.querySelectorAll("[data-pa]").forEach((b) => (b.onclick = () => { progAba = b.dataset.pa; render(); }));
  const c = $("#progCorpo"); return progAba === "msg" ? telaMensagens(c) : telaAmbPaciente(c);
}
async function telaAmbPaciente(v) {
  const [pets, vacs] = await Promise.all([carregarPets(), carregarVacinacoes()]);
  const p = pets.find((x) => x.id === ambPet);
  v.innerHTML = `<div class="barra"><h2>Programar atendimento</h2><input id="apB" placeholder="Buscar pet, tutor, CPF ou telefone…" value="${esc(ambBusca)}" style="min-width:260px"><button class="btn" id="apNovo">+ Novo paciente</button></div>
  <p class="muted small">Sem paciente escolhido, aparecem os <b>agendamentos de hoje, da semana e os atrasados</b> (com ✔ Feito). Para programar, procure o pet ou o tutor e escolha o tipo de atendimento. Tudo fica na <a href="#agenda">Análise da agenda</a>.</p><div id="apLista"></div><div id="apPainel"></div>`;
  const lista = () => { const b = ambBusca.toLowerCase().trim(), bd = soDig(ambBusca);
    const ach = b ? pets.filter((x) => `${x.nome} ${x.tutorNome}`.toLowerCase().includes(b) || (bd && (x.tutorCpf?.includes(bd) || soDig(x.telefone || "").includes(bd) || soDig(x.whatsapp || "").includes(bd)))).slice(0, 15) : [];
    $("#apLista").innerHTML = ach.length ? `<div class="card" style="padding:8px;display:flex;flex-wrap:wrap;gap:6px">${ach.map((x) => `<button class="btn small ${x.id === ambPet ? "primary" : ""}" data-pet="${x.id}">${esc(x.nome)} <span class="muted">· ${esc(x.tutorNome || "")}</span></button>`).join("")}</div>` : b ? `<p class="muted">Ninguém encontrado. Use “+ Novo paciente”.</p>` : ""; };
  const meds = (arr, col = "O quê") => `<div class="tabela-wrap"><table><thead><tr><th>Data</th><th>${col}</th><th>Observação</th><th>Situação</th><th></th></tr></thead><tbody>${arr.map((x) => `<tr class="${x.status === "Agendada" && x.data < hoje() ? "linha-alerta" : ""}"><td><b>${fmtData(x.data)}</b></td><td>${ICONE_TIPO[x.tipo || "Vacina"] || "💊"} <b>${esc(x.vacina)}</b>${x.frequencia ? ` <span class="muted small">· ${esc(x.frequencia)}</span>` : ""}</td><td class="small">${x.obs ? "" : "—"}${x.obs ? `<div class="muted">${esc(x.obs)}</div>` : ""}</td>
    <td>${x.status === "Agendada" ? (x.data < hoje() ? `<span class="tag critico">Atrasada</span>` : x.data === hoje() ? `<span class="tag alerta">Hoje</span>` : `<span class="tag neutro">Agendada</span>`) : `<span class="tag ${x.status === "Realizada" ? "ok" : "neutro"}">${esc(x.status)}</span>${x.feitoPor ? `<div class="small muted">${esc(x.feitoPor)}</div>` : ""}`}</td>
    <td class="acoes-linha">${x.status === "Agendada" ? `<button class="btn small primary" data-feito="${x.id}">✔ Feito</button><button class="btn small" data-data="${x.id}">Mudar data</button><button class="btn small" data-canc="${x.id}">Cancelar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nada aqui.</td></tr>`}</tbody></table></div>`;
  const painel = async () => {
    const h = hoje();
    if (!p) {
      const abertos = vacs.filter((x) => x.status === "Agendada" && x.data), F = { hoje: (x) => x.data === h, semana: (x) => x.data >= h && x.data <= addDias(6), atrasados: (x) => x.data < h };
      const L = abertos.filter(F[ambFaixa]).sort((x, y) => x.data.localeCompare(y.data)).slice(0, 200), pm = Object.fromEntries(pets.map((x) => [x.id, x]));
      $("#apPainel").innerHTML = `<div class="tabs">${[["hoje", "📅 Hoje"], ["semana", "🗓 Esta semana (7 dias)"], ["atrasados", "🔴 Atrasados / não realizados"]].map(([k, n]) => `<button class="btn ${ambFaixa === k ? "ativo" : ""}" data-fx="${k}">${n} <b>(${abertos.filter(F[k]).length})</b></button>`).join("")}</div>
        <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Paciente</th><th>O quê</th><th>Situação</th><th></th></tr></thead><tbody>${L.map((x) => `<tr class="${x.data < h ? "linha-alerta" : ""}"><td><b>${fmtData(x.data)}</b></td><td><b>${esc(x.petNome || "")}</b><div class="muted small">${esc(pm[x.petId]?.tutorNome || "")}</div></td>
          <td>${ICONE_TIPO[x.tipo || "Vacina"] || ""} ${esc(x.vacina)}${x.categoria ? ` <span class="tag neutro">${esc(x.categoria)}</span>` : ""}</td><td>${x.data < h ? `<span class="tag critico">Atrasado</span>` : x.data === h ? `<span class="tag alerta">Hoje</span>` : `<span class="tag neutro">Agendado</span>`}</td>
          <td class="acoes-linha"><button class="btn small primary" data-feito="${x.id}">✔ Foi executado</button><button class="btn small" data-data="${x.id}">Mudar data</button><button class="btn small" data-canc="${x.id}">Cancelar</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nada nesta lista. 👍</td></tr>`}</tbody></table></div>`;
      return;
    }
    const hist = vacs.filter((x) => x.petId === p.id);
    const subDe = (x) => ["Quimioterapia", "Exame pré-quimio", "Pós-quimio", "Exame de acompanhamento"].includes(x.categoria) ? "qt" : x.categoria === "Pós-operatório" ? "pos" : x.categoria === "Lembrete" ? "ret" : x.categoria === "Teste pré-vacina" || (x.tipo || "Vacina") === "Vacina" ? "vac" : x.tipo === "Medicação" ? "med" : x.tipo === "Exame" ? "ser" : "";
    const itens = (s) => hist.filter((x) => subDe(x) === s && x.status !== "Cancelada").sort((x, y) => x.data.localeCompare(y.data));
    const SUBS = [["med", "💊", "Medicações"], ["qt", "🧬", "Quimio / imunoterapia"], ["ser", "🧪", "Exames seriados"], ["pos", "✂️", "Pós-operatório / alta"], ["ret", "🔔", "Retorno / procedimento"], ["vac", "💉", "Vacinação e cartão"]];
    const bt = (act, txt, cls = "") => `<button class="btn ${cls}" data-act="${act}">${txt}</button>`;
    const CORPO = {
      med: [`Prescrição de medicações: nome, concentração, via, dose e de quanto em quanto tempo. Aparece na agenda e (se marcar) avisa o tutor.`, bt("rx", "➕ Nova prescrição de medicações", "primary") + (hist.some((x) => x.prescricaoId) ? bt("print", "🖨 Ficha de medicações") : "")],
      qt: [`Programe sessões de quimioterapia ou imunoterapia (a cada 3, 7, 14, 21, 28 dias, dias seguidos ou datas variadas). A mensagem de exame de sangue sai 72 h e 48 h antes (só na 1ª sessão de dias seguidos), depois “como está” em 24 h e 4 dias.`, bt("qt", "➕ Programar quimioterapia / imunoterapia", "primary")],
      ser: [`Exames em série (ex.: um hemograma por semana, 4 vezes).`, bt("ser", "➕ Programar exames seriados", "primary")],
      pos: [`Depois da alta: perguntamos como está e avisamos a hora de retirar os pontos.`, bt("pos", "➕ Pós-operatório (alta)", "primary")],
      ret: [`Lembrete de retorno ou de um procedimento futuro, com uma ou mais datas.`, bt("ret", "➕ Lembrete de retorno / procedimento", "primary")],
      vac: [`Cartão de vacinação do paciente. Programe protocolos e doses; se precisar de teste antes (FIV/FeLV, dirofilariose), deixe agendado também.`, bt("prot", "💉 Aplicar protocolo", "primary") + bt("vac", "💉 Vacina avulsa") + bt("teste", "🧪 Teste antes da vacina") + bt("cartao", "🪪 Ver / imprimir cartão")]
    };
    const sel = ambSub && CORPO[ambSub] ? ambSub : "";
    const [ajuda, botoes] = sel ? CORPO[sel] : ["", ""];
    const [pg, ex] = await Promise.all([getDocs(query(collection(db, "programados"), where("petId", "==", p.id))), getDocs(collection(db, "exames"))]);
    const prog = pg.docs.map((d) => ({ id: d.id, ...d.data() })), np = norm(p.nome), nt = norm(p.tutorNome || "");
    const exs = ex.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => norm(x.paciente || "") === np && (!nt || !x.tutor || norm(x.tutor) === nt || norm(x.tutor).includes(nt) || nt.includes(norm(x.tutor))));
    const linhas = [
      ...hist.filter((x) => x.status !== "Agendada" && x.status !== "Cancelada").map((x) => ({ d: x.data, ic: ICONE_TIPO[x.tipo || "Vacina"] || "", t: x.vacina, s: [x.concentracao, x.dose, x.via, x.protocolo, x.obs].filter(Boolean).join(" · "), q: x.feitoPor || x.veterinario || x.criadoPor || "" })),
      ...prog.filter((x) => x.status !== "Pendente").map((x) => ({ d: x.data, ic: "🩺", t: `${x.tipo}: ${x.descricao}`, s: x.obsFeito || x.obs || "", q: x.feitoPor || "" })),
      ...exs.flatMap((x) => (x.exames || []).map((e) => ({ d: (x.dataColeta || x.data || (x.criadoEm?.toDate ? x.criadoEm.toDate().toISOString() : "")).slice(0, 10), ic: "🧪", t: `Exame: ${e.nome}`, s: `${e.laboratorio || ""} · ${x.status || ""}`, q: x.criadoPor || x.veterinario || "" })))
    ].filter((x) => x.d).sort((x, y) => y.d.localeCompare(x.d));
    $("#apPainel").innerHTML = `<div class="card" style="padding:12px;margin-top:8px"><div class="barra" style="margin:0"><h3 style="margin:0">${esc(p.nome)} <span class="muted small">${esc([p.especie, p.raca, p.sexo, idadeDe(p.nascimento)].filter(Boolean).join(" · "))}</span></h3><span><button class="btn small" data-act="ed">✏ Editar cadastro</button> <button class="btn small" data-act="prog">🩺 Programar atendimento</button></span></div>
      <div class="muted">Tutor: <b>${esc(p.tutorNome || "")}</b> · CPF ${fmtCpf(p.tutorCpf)} · Tel. ${esc(p.telefone || "—")}</div>
      <h4 style="margin:10px 0 4px">O que você quer programar?</h4>
      <div class="ms-tiles">${SUBS.map(([k, ic, n]) => `<button class="ms-tile ${sel === k ? "ativo" : ""}" data-sub="${k}"><span>${ic}</span>${n}<small>${itens(k).filter((x) => x.status === "Agendada").length} agendado(s)</small></button>`).join("")}</div>
      ${sel ? `<div class="card" style="padding:10px;margin-top:8px;background:#f5f8fd"><p class="small muted" style="margin:0 0 8px">${ajuda}</p><div class="acoes-linha">${botoes}</div></div>
        <h4>${SUBS.find((s) => s[0] === sel)[1]} ${SUBS.find((s) => s[0] === sel)[2]} deste paciente <span class="muted small">(${itens(sel).length})</span></h4>${meds(itens(sel))}` : `<p class="muted small">Escolha acima o tipo de atendimento. Só aparece o que for daquele tipo.</p>`}
      <details style="margin-top:10px"><summary><b>📚 Histórico do paciente</b> <span class="muted small">(vacinas, medicações feitas, atendimentos e exames)</span></summary>
      <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>O que</th><th>Detalhes</th><th>Quem</th></tr></thead><tbody>${linhas.map((x) => `<tr><td>${fmtData(x.d)}</td><td>${x.ic} ${esc(x.t)}</td><td class="small muted">${esc(x.s)}</td><td class="small">${esc(x.q)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Sem histórico ainda.</td></tr>`}</tbody></table></div></details></div>`;
    window.__amb = { p, hist, vacs };
  };
  lista(); painel();
  $("#apB").oninput = (e) => { ambBusca = e.target.value; lista(); };
  $("#apNovo").onclick = () => modalPet();
  v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.pet) { ambPet = d.pet; ambBusca = ""; ambSub = ""; return render(); }
    if (d.sub !== undefined) { ambSub = ambSub === d.sub ? "" : d.sub; return render(); }
    if (d.fx) { ambFaixa = d.fx; return render(); }
    if (d.act && p) { const hist = vacs.filter((x) => x.petId === p.id); const AC = { rx: () => modalPrescricao(p), qt: () => modalQuimio(p), ser: () => modalSeriados(p), pos: () => modalPosOp(p), ret: () => modalLembrete(p), prot: () => modalProtocolo(p, hist), vac: () => modalVacina(p, { hist }), teste: () => modalTeste(p), cartao: () => cartaoVacina(p, hist), ed: () => modalPet(p), prog: () => modalProgramar([p]), print: () => fichaMedicacoes(p, hist.filter((x) => x.prescricaoId)) }; return AC[d.act]?.(); }
    const it = vacs.find((x) => x.id === (d.feito || d.data || d.canc)); if (!it) return;
    if (d.feito && (it.tipo || "Vacina") === "Vacina") { const pt = pets.find((x) => x.id === it.petId); return pt ? modalVacina(pt, { vacina: it.vacina, agendamento: it, hist: vacs.filter((x) => x.petId === pt.id) }) : toast("Paciente não encontrado."); }
    if (d.feito) { await updateDoc(doc(db, "vacinacoes", it.id), { status: "Realizada", realizadoEm: hoje(), feitoPor: usuario.nome, atualizadoPor: usuario.nome }); toast("Registrado como executado."); return render(); }
    if (d.canc && confirm(`Cancelar ${it.vacina} de ${fmtData(it.data)}?`)) { await updateDoc(doc(db, "vacinacoes", it.id), { status: "Cancelada", atualizadoPor: usuario.nome }); return render(); }
    if (d.data) abrirModal("Mudar data", `<p><b>${esc(it.vacina)}</b></p><label>Nova data<input type="date" name="data" required value="${esc(it.data)}"></label>`, async (f) => { await updateDoc(doc(db, "vacinacoes", it.id), { data: f.data, atualizadoPor: usuario.nome }); toast("Data alterada."); }, "Salvar"); };
}

function fichaMedicacoes(p, itens) {
  const gr = {}; itens.filter((x) => x.status !== "Cancelada").forEach((x) => (gr[x.prescricaoId + "|" + x.vacina] ??= []).push(x));
  docImpressao(`<div class="cab"><b>${esc(CLINICA.nome)}</b></div><h1>Ficha de medicações — ${esc(p.nome)}</h1><p>Tutor: ${esc(p.tutorNome || "")} · ${esc([p.especie, p.raca].filter(Boolean).join(" · "))}</p>
    ${Object.values(gr).map((l) => { l.sort((a, b) => a.data.localeCompare(b.data)); const x = l[0]; return `<h3>💊 ${esc(x.vacina)} </h3>
      <table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><thead><tr><th>#</th><th>Data</th><th>Hora</th><th>Feito (✔)</th><th>Por</th></tr></thead><tbody>${l.map((y, i) => `<tr><td>${i + 1}</td><td>${fmtData(y.data)}</td><td>${esc(y.hora || "")}</td><td style="text-align:center">${y.status === "Realizada" ? "✔" : "☐"}</td><td>${esc(y.feitoPor || "")}</td></tr>`).join("")}</tbody></table>`; }).join("")}`, "a4", `Ficha de medicações — ${p.nome}`);
}

// Prescrição: UMA linha escrita à mão por medicação (nome, concentração, via, volume) + quantas vezes ao dia + por quantos dias
async function modalPrescricao(p) {
  const novaM = () => ({ linha: "", vezes: "1", horas: "", cada: 1, ini: hoje(), modo: "n", qtd: 5, ate: "" });
  const M = [novaM()];
  const VZ = [["1", "1 vez ao dia (a cada 24 h)"], ["2", "2 vezes ao dia (a cada 12 h)"], ["3", "3 vezes ao dia (a cada 8 h)"], ["4", "4 vezes ao dia (a cada 6 h)"], ["0", "Outro (digitar a cada quantas horas)"]];
  const DI = [[1, "Todos os dias"], [2, "Dia sim, dia não (48 h)"], [3, "A cada 3 dias"], [4, "A cada 4 dias"], [5, "A cada 5 dias"], [7, "A cada 7 dias (semanal)"], [15, "A cada 15 dias"], [21, "A cada 21 dias"]];
  const diasDe = (m) => { if (!m.ini) return []; const passo = Math.max(1, Number(m.cada) || 1), out = [];
    if (m.modo === "ate") { if (!m.ate || m.ate < m.ini) return []; for (let d = m.ini, k = 0; d <= m.ate && k < 200; d = somaDias(d, passo), k++) out.push(d); }
    else if (m.modo === "cont") { const lim = somaDias(m.ini, 90); for (let d = m.ini, k = 0; d <= lim && k < 100; d = somaDias(d, passo), k++) out.push(d); }
    else for (let k = 0; k < Math.min(200, Math.max(1, Number(m.qtd) || 1)); k++) out.push(somaDias(m.ini, k * passo));
    return out; };
  const freq = (m) => m.vezes === "0" ? (m.horas ? `a cada ${m.horas} h` : "") : `${m.vezes}x ao dia (a cada ${24 / Number(m.vezes)} h)`;
  const resumo = (m) => { const d = diasDe(m); return d.length ? `= <b>${d.length} dia(s)</b> de aplicação, de ${fmtData(d[0])} a ${fmtData(d[d.length - 1])}${m.vezes !== "1" && freq(m) ? ` — ${freq(m)}` : ""}${m.modo === "cont" ? " (contínuo: programa 90 dias; renove depois)" : ""}` : `<span style="color:#c0392b">Confira o início e a duração.</span>`; };
  abrirModal(`Prescrição de medicações — ${p.nome}`, `<p class="small muted">Paciente: <b>${esc(p.nome)}</b> · Tutor: <b>${esc(p.tutorNome || "")}</b>.</p>
    <div id="rxMeds"></div><button type="button" class="btn" id="rxAdd">➕ Incluir outra medicação</button>
    <div class="card" style="margin-top:10px;padding:8px"><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="feitoHoje"> A aplicação de <b>hoje</b> já foi feita (marcar como concluída)</label>
    <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="avisar"> Avisar o tutor por WhatsApp (48 h antes; se atrasar, 24 h e 48 h depois) — indicado para aplicações a cada 7 dias ou mais</label></div>`,
  async (f) => {
    const id = "rx-" + Date.now(); let n = 0;
    for (const [i, m] of M.entries()) { if (!m.linha.trim()) throw new Error(`Medicação ${i + 1}: escreva a linha da medicação.`); if (!diasDe(m).length) throw new Error(`Medicação ${i + 1}: confira o início e a duração.`); }
    for (const m of M) for (const data of diasDe(m)) { const feito = f.feitoHoje && data === hoje();
      await addDoc(collection(db, "vacinacoes"), { ...baseDoc(p), vacina: m.linha.trim(), tipo: "Medicação", categoria: "Ambulatório", frequencia: freq(m), vezesDia: m.vezes === "0" ? 0 : Number(m.vezes), intervaloDias: Number(m.cada), data, prescricaoId: id, prescritoPor: usuario.nome, ...(f.avisar ? {} : { semLembrete: true }),
        status: feito ? "Realizada" : "Agendada", ...(feito ? { realizadoEm: hoje(), feitoPor: usuario.nome, veterinario: usuario.nome } : {}) }); n++; }
    toast(`${n} dia(s) de aplicação programados.`);
  }, "Salvar prescrição");
  $("#modal .modal-card").style.width = "min(760px,100%)";
  const desenha = () => { $("#rxMeds").innerHTML = M.map((m, i) => `<div class="card" data-i="${i}" style="margin:8px 0;padding:10px;border-left:5px solid #2f6fd0">
      <div class="barra" style="margin:0 0 4px"><b>💊 Medicação ${i + 1}</b>${M.length > 1 ? `<button type="button" class="btn small danger" data-del="${i}">Remover</button>` : ""}</div>
      <label>Escreva a medicação (nome, concentração, via e volume)<input data-k="linha" value="${esc(m.linha)}" placeholder="ex.: Dexametasona 2%, aplicar via subcutânea, 0,5 ml" autocomplete="off"></label>
      <div class="duas"><label>Quantas vezes ao dia<select data-k="vezes">${VZ.map(([k, t]) => `<option value="${k}" ${m.vezes === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        ${m.vezes === "0" ? `<label>A cada quantas horas<input type="number" min="1" data-k="horas" value="${esc(m.horas)}" placeholder="ex.: 5"></label>` : `<div></div>`}</div>
      <div class="duas"><label>Iniciar em<input type="date" data-k="ini" value="${esc(m.ini)}"></label><label>Nos dias<select data-k="cada">${DI.map(([n, t]) => `<option value="${n}" ${Number(m.cada) === n ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
      <div class="duas"><label>Durante<select data-k="modo"><option value="n" ${m.modo === "n" ? "selected" : ""}>Um número de dias</option><option value="cont" ${m.modo === "cont" ? "selected" : ""}>Contínuo (uso contínuo)</option><option value="ate" ${m.modo === "ate" ? "selected" : ""}>Terminar em uma data</option></select></label>
        ${m.modo === "n" ? `<label>Quantos dias de aplicação<input type="number" min="1" data-k="qtd" value="${m.qtd}"></label>` : m.modo === "ate" ? `<label>Terminar em<input type="date" data-k="ate" value="${esc(m.ate)}"></label>` : `<div></div>`}</div>
      <p class="small" id="rxR${i}" style="margin:4px 0">${resumo(m)}</p></div>`).join(""); };
  desenha();
  const corpo = $("#modalCorpo"), med = (el) => M[Number(el.closest("[data-i]").dataset.i)];
  corpo.onkeydown = (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); };
  corpo.oninput = (e) => { const k = e.target.dataset?.k; if (!k) return; const m = med(e.target); m[k] = ["cada", "qtd"].includes(k) ? Number(e.target.value || 1) : e.target.value;
    if (k === "modo" || k === "vezes") return desenha(); const r2 = $(`#rxR${M.indexOf(m)}`); if (r2) r2.innerHTML = resumo(m); };
  corpo.onclick = (e) => { if (e.target.id === "rxAdd") { M.push(novaM()); return desenha(); } const b = e.target.closest("[data-del]"); if (b) { M.splice(Number(b.dataset.del), 1); desenha(); } };
}


/* ================= IMPORTAR A PLANILHA DA CLÍNICA (xlsx com uma aba por categoria) ================= */
function modalImportarPlanilhaClinica() {
  abrirModal("📥 Importar planilha", `<p class="small">Envie a planilha no <b>modelo do VetControl</b> (ou o <b>Controle_Estoque_e_Patrimonio.xlsx</b>): uma aba por categoria${DISTRIBUIDORAS.length ? ` (${DISTRIBUIDORAS.map(esc).join(", ")})` : ""} e, se quiser, uma aba <b>Salas</b> com o que cada setor deve ter. Produtos que já existem (mesmo código ou mesmo nome) são <b>ignorados</b>, então dá para importar de novo quando a planilha crescer.</p>
    <p><button type="button" class="btn" id="plModelo">⬇ Baixar modelo em branco (.xlsx)</button></p>
    <input type="file" id="plArq" accept=".xlsx,.xls"><div id="plPrev" style="margin-top:10px"></div>`, async () => { if (!window.__plan) throw new Error("Escolha a planilha primeiro."); await gravarPlanilha(window.__plan); }, "Importar");
  $("#modalOk").disabled = true;
  $("#plModelo").onclick = baixarModeloPlanilha;
  $("#plArq").onchange = async (e) => {
    const arq = e.target.files[0]; if (!arq) return; $("#plPrev").innerHTML = "Lendo…";
    await carregarXLSX(); const wb = XLSX.read(await arq.arrayBuffer(), { type: "array", cellDates: true });
    const abas = Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" })]));
    const r = lerPlanilhaClinica(abas); await carregarProdutos();
    const existe = (p) => produtos.some((x) => (p.codigo && x.codigo === p.codigo) || norm(x.nome) === norm(p.nome));
    r.novos = r.produtos.filter((p) => !existe(p)); window.__plan = r;
    const porCat = {}; r.novos.forEach((p) => (porCat[p.categoria] = (porCat[p.categoria] || 0) + 1));
    $("#plPrev").innerHTML = `<div class="grid"><div class="card kpi"><span class="muted">Produtos novos</span><b>${r.novos.length}</b><span class="small">${r.produtos.length - r.novos.length} já existiam</span></div>
      <div class="card kpi"><span class="muted">Com saldo inicial</span><b>${r.novos.filter((p) => p.qtdInicial > 0).length}</b></div><div class="card kpi"><span class="muted">🔒 Controlados</span><b>${r.novos.filter((p) => p.controlado).length}</b></div>
      <div class="card kpi"><span class="muted">Grupos de equivalentes</span><b>${r.grupos.length}</b></div>${r.salas.length ? `<div class="card kpi"><span class="muted">Itens de sala</span><b>${r.salas.length}</b></div>` : ""}</div>
      <p class="small">${Object.entries(porCat).map(([c, n]) => `${esc(c)}: <b>${n}</b>`).join(" · ")}${r.inventario.length ? ` · Inventário: <b>${r.inventario.length}</b>` : ""}${r.compras.length ? ` · Compras marketplace: <b>${r.compras.length}</b>` : ""}</p>
      ${r.avisos.length ? `<details class="regras" open><summary>Avisos (${r.avisos.length})</summary><ul>${r.avisos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>` : ""}
      <p class="small muted">${r.novos.some((p) => p.validadeInicial) ? "Produtos sem validade na planilha entram como \"sem validade informada\": lance a validade na primeira conferência." : "A planilha não tem validades: o saldo entra como \"sem validade informada\". Lance a validade na primeira conferência."} Os controlados foram marcados pelo princípio ativo: confira. Depois da importação, use <b>🖼 Buscar fotos</b>.</p>`;
    $("#modalOk").disabled = false;
  };
}
async function gravarPlanilha(r) {
  const idPorCodigo = {}, idPorNome = {}, dadosPorId = {}; let n = 0;
  produtos.forEach((p) => { p.codigo && (idPorCodigo[p.codigo] = p.id); idPorNome[norm(p.nome)] = p.id; dadosPorId[p.id] = p; });
  for (const p of r.novos) {
    const { qtdInicial, validadeInicial, loteInicial, ...dados } = p;
    const ref = await addDoc(collection(db, "produtos"), { ...dados, fotoUrl: dados.fotoUrl || "", lotesEstoque: qtdInicial > 0 ? [{ qtd: qtdInicial, validade: validadeInicial || "" }] : [], lotesLimbo: [], criadoEm: serverTimestamp() });
    idPorCodigo[p.codigo] = ref.id; idPorNome[norm(p.nome)] = ref.id; dadosPorId[ref.id] = p; (p.codigosExtras || []).forEach((c) => (idPorCodigo[c] = ref.id));
    if (qtdInicial > 0) await log({ tipo: "entrada", produtoId: ref.id, produtoNome: p.nome, qtd: qtdInicial, validade: validadeInicial || "", local: "estoque", obs: "Saldo inicial (planilha)" });
    if (++n % 20 === 0) $("#plPrev").insertAdjacentHTML("afterbegin", `<p class="small">${n} de ${r.novos.length} produtos…</p>`);
  }
  const eqs = await carregarEquivalencias();
  for (const g of r.grupos) { if (eqs.some((e) => norm(e.principio) === norm(g.principio))) continue;
    await addDoc(collection(db, "equivalencias"), { ...g, itens: g.itens.map(({ codigo, ...i }) => ({ ...i, produtoId: idPorCodigo[codigo] || "" })), criadoPor: usuario.nome, criadoEm: serverTimestamp() }); }
  for (const x of r.inventario) await addDoc(collection(db, "inventario"), { ...x, status: "Ativo", criadoPor: usuario.nome, criadoEm: serverTimestamp() });
  for (const c of r.compras) await addDoc(collection(db, "listaCompras"), { ...c, criadoEm: serverTimestamp() });
  // Aba "Salas": cria/atualiza o ideal e o crítico de cada item em cada sala (nunca mexe nas quantidades já contadas)
  let nSalas = 0, criados = 0; const semSala = [];
  for (const x of r.salas) {
    const sala = SALAS.find((z) => z.id === x.sala || norm(z.nome) === norm(x.sala) || (norm(x.sala) && norm(z.nome).includes(norm(x.sala))));
    let pid = (x.codigo && idPorCodigo[x.codigo]) || idPorNome[norm(x.produto)], pd = dadosPorId[pid];
    if (!pd && sala && x.produto) { // item do setor que ainda não está no cadastro: cria o produto (saldo zero) para já entrar na ficha
      pd = { codigo: x.codigo, nome: x.produto, categoria: x.categoria, subcategoria: "", tipoItem: "", principio: "", especie: "", marca: "", medida: x.medida, concentracao: "", conteudo: "", localizacao: "", obs: x.obs,
        controlado: x.controlado, controladoAuto: x.controlado, minimo: 0, ideal: 0, tipo: "estoque", valorUnit: 0, naoComprar: x.naoComprar };
      pid = (await addDoc(collection(db, "produtos"), { ...pd, fotoUrl: "", lotesEstoque: [], lotesLimbo: [], criadoEm: serverTimestamp() })).id;
      idPorNome[norm(pd.nome)] = pid; if (pd.codigo) idPorCodigo[pd.codigo] = pid; dadosPorId[pid] = pd; criados++;
    }
    if (!sala || !pd) { semSala.push(`${x.sala || "?"} / ${x.codigo || x.produto}`); continue; }
    const ref = doc(db, "salas", sala.id, "itens", pid);
    if ((await getDoc(ref)).exists()) await updateDoc(ref, { ideal: x.ideal, critico: x.critico });
    else await setDoc(ref, { nome: pd.nome, medida: pd.medida, controlado: !!pd.controlado, lotes: x.atual > 0 ? [{ qtd: x.atual, validade: "" }] : [], ideal: x.ideal, critico: x.critico });
    nSalas++;
  }
  window.__plan = null;
  toast(`Importado: ${r.novos.length} produtos, ${r.grupos.length} grupos de equivalentes${r.salas.length ? `, ${nSalas} itens de sala${criados ? ` (${criados} produtos novos criados com saldo zero)` : ""}${semSala.length ? ` (${semSala.length} não encontrados: ${semSala.slice(0, 3).join("; ")}…)` : ""}` : ""}.`);
}

/* ================= MEDICAMENTOS EQUIVALENTES ================= */
// grupo: { principio, forma, concentracao, semEquivalente, obs, itens: [{ nome, fabricante, concentracao, relacao: "identico"|"ressalva", ressalva, produtoId, fotoUrl, preferencial }] }
let equivalencias = [];
async function carregarEquivalencias() { equivalencias = (await getDocs(query(collection(db, "equivalencias"), orderBy("principio")))).docs.map((d) => ({ id: d.id, ...d.data() })); return equivalencias; }
const casaTermo = (g, texto) => (g.termos || []).some((t) => (" " + norm(texto) + " ").includes(" " + norm(t) + " ") || norm(texto).startsWith(norm(t)));
const grupoDoProduto = (p) => equivalencias.find((g) => g.itens.some((i) => i.produtoId === p.id || norm(i.nome) === norm(p.nome))) || equivalencias.find((g) => casaTermo(g, p.nome));
const textoEquiv = (p) => { const g = grupoDoProduto(p); return g ? g.itens.map((i) => i.nome).join(" ") + " " + (g.termos || []).join(" ") : ""; }; // busca por nome comercial equivalente
async function semearEquivalenciasMercado() { // cria os grupos de mercado que ainda não existem (não duplica)
  await carregarEquivalencias(); let n = 0;
  for (const g of GRUPOS_MERCADO) { if (equivalencias.some((e) => norm(e.principio) === norm(g.principio))) continue;
    await addDoc(collection(db, "equivalencias"), { ...g, itens: g.itens.map((i) => ({ ...i, produtoId: produtos.find((p) => parecido(p.nome, i.nome))?.id || "" })), semEquivalente: false, criadoPor: usuario.nome, criadoEm: serverTimestamp() }); n++; }
  await carregarEquivalencias(); return n;
}
const estoqueDe = (i) => { const p = produtos.find((x) => x.id === i.produtoId); return p ? total(p.lotesEstoque) : null; };
const fotoItem = (i) => { const p = produtos.find((x) => x.id === i.produtoId); return p && fotoSrc(p) ? fotoTag(p) : i.fotoUrl ? `<img class="foto" src="${esc(i.fotoUrl)}">` : `<div class="foto foto-letra">${esc((i.nome || "?")[0])}</div>`; };
function equivResumo(p) {
  const g = grupoDoProduto(p); if (!g) return "";
  if (g.semEquivalente) return `<div class="small equiv" data-eq="${g.id}">🚫 Sem equivalente — ${esc(g.obs || "o veterinário define outra opção")}</div>`;
  const outros = g.itens.filter((i) => i.produtoId !== p.id && norm(i.nome) !== norm(p.nome) && !casaTermo({ termos: [i.nome] }, p.nome));
  const zerado = total(p.lotesEstoque) <= 0;
  return `<div class="small equiv ${zerado ? "falta" : ""}" data-eq="${g.id}">${zerado ? "⚠️ Sem estoque → usar: " : "🔁 Igual a: "}${outros.map((i) => `${i.relacao === "ressalva" ? "⚠" : "="} ${esc(i.nome)}${estoqueDe(i) != null ? ` (${estoqueDe(i)})` : ""}`).join(" · ")}</div>`;
}
function verGrupoEquiv(id) {
  const g = equivalencias.find((x) => x.id === id);
  abrirModal(`${g.principio}${g.concentracao ? " " + g.concentracao : ""}`, grupoHtml(g), async () => {}, "Fechar");
  $("#modal .modal-card").style.width = "min(760px,100%)";
}
function grupoHtml(g) {
  return `<div class="muted small">${esc(g.forma || "")}${g.obs ? " · " + esc(g.obs) : ""}</div>
  ${g.semEquivalente ? `<div class="aviso-ctrl" style="margin-top:8px">🚫 <b>Não tem equivalente.</b> ${esc(g.obs || "")}</div>` : ""}
  <div class="equiv-grid">${g.itens.map((i) => { const q = estoqueDe(i); return `<div class="equiv-card ${i.preferencial ? "pref" : ""}">
    ${fotoItem(i).replace('class="foto"', 'class="foto foto-g"').replace('class="foto foto-letra"', 'class="foto foto-g foto-letra"')}
    <div><b>${esc(i.nome)}</b>${i.preferencial ? ` <span class="tag ok">⭐ principal</span>` : ""}<div class="muted small">${esc(i.fabricante || "")}${i.concentracao ? " · " + esc(i.concentracao) : ""}</div>
    ${g.semEquivalente ? "" : i.relacao === "ressalva" ? `<div class="tag alerta">⚠ substituto com ressalva</div><div class="small" style="color:#8a5a00">${esc(i.ressalva || "")}</div>` : `<div class="tag ok">= mesmo princípio e concentração</div>`}
    <div class="small">${q == null ? `<span class="muted">não ligado ao estoque</span>` : q > 0 ? `<b style="color:var(--verde)">${q} em estoque</b>` : `<b style="color:var(--vermelho)">em falta</b>`}</div></div></div>`; }).join("")}</div>`;
}

async function telaEquivalentes(v) {
  await Promise.all([carregarProdutos(), carregarEquivalencias()]);
  let busca = "";
  v.innerHTML = `<div class="barra"><h2>Medicamentos equivalentes</h2><input id="eqB" placeholder="Buscar princípio ativo ou nome comercial…">
    ${podeConfirmar() && !equivalencias.length ? `<button class="btn" id="eqSeed">Carregar exemplos da clínica</button>` : ""}${podeConfirmar() ? `<button class="btn" id="eqMercado">Carregar equivalentes de mercado (fios e dexametasona)</button>` : ""}${podeConfirmar() ? `<button class="btn primary" id="eqNovo">+ Novo grupo</button>` : ""}</div>
  <p class="muted small"><b>=</b> idêntico (mesmo princípio ativo e mesma concentração: pode trocar direto) · <b>⚠</b> substituto com ressalva (outra concentração ou formulação: confirmar com o veterinário e recalcular a dose) · <b>⭐</b> o que a clínica usa como principal.</p>
  <div id="eqLista"></div>`;
  const des = () => { const b = norm(busca);
    $("#eqLista").innerHTML = equivalencias.filter((g) => !b || norm(g.principio + " " + g.itens.map((i) => i.nome).join(" ") + " " + (g.termos || []).join(" ")).includes(b)).map((g) => `<div class="card" style="margin-bottom:12px">
      <div class="barra" style="margin:0"><h3 style="margin:0;flex:1">${esc(g.principio)} <span class="muted small">${esc(g.concentracao || "")} · ${esc(g.forma || "")}</span></h3>${podeConfirmar() ? `<button class="btn small" data-e="${g.id}">Editar</button>` : ""}</div>${grupoHtml(g)}</div>`).join("")
      || `<p class="muted">Nenhum grupo cadastrado.</p>`; };
  des(); $("#eqB").oninput = (e) => { busca = e.target.value; des(); };
  $("#eqNovo") && ($("#eqNovo").onclick = () => modalGrupoEquiv());
  $("#eqLista").onclick = (e) => { const b = e.target.closest("[data-e]"); if (b) modalGrupoEquiv(equivalencias.find((g) => g.id === b.dataset.e)); };
  $("#eqMercado") && ($("#eqMercado").onclick = async () => { const n = await semearEquivalenciasMercado(); toast(n ? `${n} grupos de mercado carregados. Confira e ligue ao estoque.` : "Os grupos de mercado já estavam carregados."); render(); });
  $("#eqSeed") && ($("#eqSeed").onclick = async () => {
    const I = (nome, fabricante, concentracao, relacao, extra = {}) => ({ nome, fabricante, concentracao, relacao, ressalva: "", produtoId: produtos.find((p) => parecido(p.nome, nome))?.id || "", fotoUrl: "", preferencial: false, ...extra });
    const grupos = [
      { principio: "Maropitant (antiemético)", forma: "Injetável", concentracao: "10 mg/ml", obs: "", itens: [I("Cerenia injetável", "Zoetis", "10 mg/ml", "identico", { preferencial: true }), I("Marovet injetável", "", "10 mg/ml", "identico")] },
      { principio: "Amoxicilina + clavulanato", forma: "Injetável", concentracao: "", obs: "", itens: [I("Agemoxi CL injetável", "Agener União", "", "identico", { preferencial: true }),
        I("Amoxicilina injetável (sem clavulanato)", "", "", "ressalva", { ressalva: "Não tem clavulanato: espectro menor contra bactérias produtoras de betalactamase. Usar só com aval do veterinário." })] },
      { principio: "Oxitetraciclina", forma: "Injetável", concentracao: "200 mg/ml (LA)", obs: "", itens: [I("Terramicina LA", "Zoetis", "200 mg/ml", "identico", { preferencial: true }),
        I("Outra oxitetraciclina injetável", "", "", "ressalva", { ressalva: "Conferir a concentração no rótulo (existem apresentações diferentes) e recalcular a dose." })] },
      { principio: "Meloxicam (anti-inflamatório)", forma: "Injetável", concentracao: "0,2% (2 mg/ml)", obs: "", itens: [I("Elo-xicam injetável 0,2%", "Chemitec", "0,2%", "identico", { preferencial: true }), I("Maxicam 0,2% injetável", "Ourofino", "0,2%", "identico")] },
      { principio: "Cefovecina (antibiótico de longa ação)", forma: "Injetável", concentracao: "", semEquivalente: true, obs: "Não há outro com a mesma ação prolongada; o veterinário escolhe outro antibiótico.", itens: [I("Convenia", "Zoetis", "", "identico", { preferencial: true })] }];
    for (const g of grupos) await addDoc(collection(db, "equivalencias"), { ...g, semEquivalente: !!g.semEquivalente, criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    toast("Exemplos carregados. Confira e ligue cada nome ao produto do estoque."); render();
  });
}

function modalGrupoEquiv(g = { itens: [] }) {
  let itens = g.itens.map((i) => ({ ...i }));
  abrirModal(g.id ? "Editar grupo de equivalentes" : "Novo grupo de equivalentes", `
    <div class="duas"><label>Princípio ativo<input name="principio" required value="${esc(g.principio)}" placeholder="Ex.: Maropitant"></label><label>Forma<input name="forma" value="${esc(g.forma)}" placeholder="Injetável / comprimido…"></label></div>
    <div class="duas"><label>Concentração<input name="concentracao" value="${esc(g.concentracao)}" placeholder="Ex.: 10 mg/ml"></label>
    <label style="flex-direction:row;gap:8px;align-items:center;margin-top:18px"><input type="checkbox" name="semEquivalente" ${g.semEquivalente ? "checked" : ""}> 🚫 Não tem equivalente</label></div>
    <label>Observação<input name="obs" value="${esc(g.obs)}"></label>
    <h4 style="margin:6px 0">Nomes comerciais</h4><div id="eqIt"></div><button type="button" class="btn small" id="eqAdd">+ Nome comercial</button>
    <datalist id="dlProdEq">${produtos.map((p) => `<option value="${esc(p.nome)}">`).join("")}</datalist>`,
  async (f) => {
    ler(); if (!itens.length) throw new Error("Inclua pelo menos um nome comercial.");
    const d = { principio: f.principio.trim(), forma: f.forma, concentracao: f.concentracao, semEquivalente: !!f.semEquivalente, obs: f.obs, itens };
    g.id ? await updateDoc(doc(db, "equivalencias", g.id), d) : await addDoc(collection(db, "equivalencias"), { ...d, criadoPor: usuario.nome, criadoEm: serverTimestamp() });
    toast("Grupo salvo.");
  });
  function ler() { $("#eqIt").querySelectorAll("[data-k]").forEach((r) => { const i = itens[r.dataset.k];
    ["nome", "fabricante", "concentracao", "ressalva", "fotoUrl"].forEach((c) => (i[c] = r.querySelector(`[data-c="${c}"]`).value.trim()));
    i.relacao = r.querySelector('[data-c="relacao"]').value; i.preferencial = r.querySelector('[data-c="preferencial"]').checked;
    i.produtoId = produtos.find((p) => p.nome === r.querySelector('[data-c="estoque"]').value)?.id || ""; }); }
  function des() {
    $("#eqIt").innerHTML = itens.map((i, k) => `<div class="card" data-k="${k}" style="padding:10px;margin-bottom:8px">
      <div class="duas"><label>Nome comercial<input data-c="nome" value="${esc(i.nome)}"></label><label>Fabricante<input data-c="fabricante" value="${esc(i.fabricante)}"></label></div>
      <div class="duas"><label>Concentração<input data-c="concentracao" value="${esc(i.concentracao)}"></label><label>Relação<select data-c="relacao"><option value="identico" ${i.relacao !== "ressalva" ? "selected" : ""}>= Idêntico (troca direta)</option><option value="ressalva" ${i.relacao === "ressalva" ? "selected" : ""}>⚠ Substituto com ressalva</option></select></label></div>
      <label>Ressalva (quando houver)<input data-c="ressalva" value="${esc(i.ressalva)}" placeholder="Ex.: concentração diferente, recalcular dose"></label>
      <div class="duas"><label>Ligar ao produto do estoque (mostra quantidade e foto)<input data-c="estoque" list="dlProdEq" value="${esc(produtos.find((p) => p.id === i.produtoId)?.nome || "")}"></label>
      <label>Link da foto (se não estiver no estoque) <a href="${googleImg(i.nome + " " + (i.fabricante || ""))}" target="_blank" class="small">🔎 Google</a><input data-c="fotoUrl" value="${esc(i.fotoUrl)}"></label></div>
      <div class="barra" style="margin:0"><label style="flex-direction:row;gap:6px;align-items:center;margin:0"><input type="checkbox" data-c="preferencial" ${i.preferencial ? "checked" : ""}> ⭐ Principal da clínica</label><span style="flex:1"></span><button type="button" class="btn small danger" data-rm="${k}">Remover</button></div></div>`).join("");
    $("#eqIt").querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { ler(); itens.splice(b.dataset.rm, 1); des(); }));
  }
  $("#eqAdd").onclick = () => { ler(); itens.push({ nome: "", fabricante: "", concentracao: "", relacao: "identico", ressalva: "", produtoId: "", fotoUrl: "", preferencial: false }); des(); };
  des(); $("#modal .modal-card").style.width = "min(760px,100%)";
}


/* ================= 1.3 BUSCA INTELIGENTE DE EXAMES (menor preço entre laboratórios) ================= */
// Dados em dados-exames.js, cálculo em busca-exames.js. "Usar na solicitação" leva a combinação para a Nova solicitação.
let buscaSel = [], buscaOff = new Set(), preSolicitacao = null;
const BUSCA_ATALHOS = ["HEMOGRAMA", "UREIA", "CREATININA", "ALT", "AST", "FA", "ALBUMINA", "GLICOSE", "POTASSIO", "SODIO", "LACTATO", "GGT"];
const rs = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
async function telaBuscaExames(v) {
  const cat0 = (await carregarCatalogo()).filter((c) => c.laboratorio && !isPrest(c) && c.valor > 0);
  if (!cat0.length) { v.innerHTML = `<div class="card"><p class="erro">Importe o catálogo de exames primeiro (Catálogo de exames → Importar catálogo completo).</p></div>`; return; }
  const { IT, LB } = montarBusca(cat0), LABS = [...new Set(IT.map((i) => i[1]))].sort();
  const cobre = {}; IT.forEach((i) => i[5].forEach((c) => (cobre[c] = 1)));
  const IDS = Object.keys(cobre).filter((c) => LB[c]).sort((a, b) => LB[a].localeCompare(LB[b], "pt"));
  v.innerHTML = `<div id="beRaiz"><div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">Quais exames o paciente precisa?</h2>
    <input id="beQ" type="search" placeholder="Digite um exame: hemograma, ureia, lactato…" autocomplete="off" style="width:100%"><div id="beSug"></div>
    <div class="barra" id="beChips" style="margin:10px 0 0"></div><div class="barra" id="beQuick" style="margin:10px 0 0"></div>
    <p class="muted small" style="margin:12px 0 6px">Laboratórios considerados (toque para ligar ou desligar):</p><div class="barra" id="beLabs" style="margin:0"></div></div><div id="beOut"></div></div>`;
  const desenharTopo = () => {
    $("#beChips").innerHTML = buscaSel.length ? buscaSel.map((c) => `<button class="be-chip on" data-rm="${esc(c)}">${esc(LB[c])} ×</button>`).join("") : `<span class="muted small">Nenhum exame escolhido ainda.</span>`;
    $("#beQuick").innerHTML = `<span class="muted small">Atalhos:</span>` + BUSCA_ATALHOS.filter((c) => LB[c] && !buscaSel.includes(c)).map((c) => `<button class="be-chip" data-add="${esc(c)}">+ ${esc(LB[c])}</button>`).join("");
    $("#beLabs").innerHTML = LABS.map((l) => `<button class="be-chip ${buscaOff.has(l) ? "off" : "on"}" data-lab="${esc(l)}">${esc(l)}</button>`).join("");
  };
  const notasDe = (textos) => NOTAS_EXAMES.filter((n) => textos.some((t) => t && n.termos.some((k) => norm(t).includes(k) || (norm(t).length >= 3 && k.includes(norm(t)) && k.length - norm(t).length < 8))));
  const htmlNotas = (l) => l.map((n) => `<div class="aviso-info"><b>ℹ ${esc(n.titulo)}</b><br>${esc(n.texto)}</div>`).join("");
  const desenharSug = () => {
    const q = norm($("#beQ").value.trim()), box = $("#beSug");
    const ws = q.split(/\s+/).filter(Boolean), r = IDS.filter((c) => !buscaSel.includes(c) && ws.every((w) => norm(LB[c]).includes(w)));
    box.innerHTML = htmlNotas(q.length >= 3 ? notasDe([q]) : []) + (r.length ? `<div class="be-sug" style="max-height:260px">${r.map((c) => `<button data-add="${esc(c)}">${esc(LB[c])}</button>`).join("")}</div>` : `<p class="muted small">Nenhum exame com esse nome.</p>`);
  };
  let resultado = [];
  const desenharResultado = () => {
    const o = $("#beOut");
    if (!buscaSel.length) { o.innerHTML = `<div class="card"><p class="muted small" style="margin:0">Escolha os exames acima. A busca testa perfis, painéis e exames avulsos de todos os laboratórios e mostra as 6 combinações mais baratas pelo valor Vet Plus.</p></div>`; return; }
    if (buscaSel.length > 16) { o.innerHTML = `<div class="card"><p class="erro">Escolha no máximo 16 exames por vez.</p></div>`; return; }
    const pool = IT.filter((i) => !buscaOff.has(i[1])), r = resolverCombinacoes(pool, buscaSel, 6), notas = htmlNotas(notasDe(buscaSel.map((c) => LB[c])));
    if (r.missing) { o.innerHTML = `<div class="card"><p class="erro">Nenhum laboratório ligado faz “${esc(LB[r.missing])}”. Ligue outro laboratório ou retire o exame.</p></div>`; return; }
    const base = r.res[0].cost; resultado = r.res.map((x) => x.ch.map((i) => pool[i]));
    const tipo = (its) => { const p = its.filter((i) => i[3] === "Perfis/Painéis").length; return p === 0 ? "Somente exames avulsos" : p === its.length ? (p === 1 ? "Perfil / painel único" : "Perfis combinados") : "Perfil + avulsos"; };
    o.innerHTML = notas + `<h2>${r.res.length} combinações mais baratas</h2>` + r.res.map((x, k) => {
      const its = resultado[k], extra = [...new Set(its.flatMap((i) => i[4]))].filter((c) => !buscaSel.includes(c) && LB[c]), tb = tubosPorLab(its.map((i) => i[6])), nl = tb.labs.length;
      return `<div class="card be-rank"><div class="be-pos">${k + 1}º</div><div style="min-width:0">
        <div class="barra" style="justify-content:space-between;margin-bottom:6px"><div class="be-tot">${rs(x.cost)}</div><div class="barra" style="margin:0"><span class="tag neutro">${tipo(its)}</span><span class="tag neutro">${nl} ${nl === 1 ? "laboratório" : "laboratórios"}</span>${k ? `<span class="tag neutro">+${rs(x.cost - base)} que o 1º</span>` : `<span class="tag ok">Mais barato</span>`}</div></div>
        ${its.map((i) => `<div class="be-it"><span>${i[3] === "Perfis/Painéis" ? "<b>Perfil/painel</b> " : ""}${esc(i[0])} <span class="tag neutro">${esc(i[1])}</span> <span class="muted small">${esc(prazoDe(i[6]))}</span>${i[3] === "Perfis/Painéis" ? `<div class="muted small">${i[4].map((c) => esc(LB[c] || c)).join(", ")}</div>` : ""}</span><b>${rs(i[2])}</b></div>`).join("")}
        ${extra.length ? `<p class="muted small" style="margin:8px 0 0">Exames extras incluídos sem pedir: ${extra.map((c) => esc(LB[c])).join(", ")}.</p>` : ""}
        <div class="be-tubes">${tb.labs.map((l) => `<div class="be-labbox"><b>${esc(l.lab)}</b>${["roxo", "vermelho", "cinza", "azul", "lamina", "urina", "fezes", "histo", "outro"].filter((t) => l[t]).map((t) => `<div class="be-tl"><span class="be-dot" style="background:${COR_TUBO[t][1]}"></span>${COR_TUBO[t][0]}<b>${l[t]}</b></div>`).join("")}<p class="muted small" style="margin:4px 0 0">${esc(l.comentario)}</p></div>`).join("")}</div>
        <div class="barra" style="margin:10px 0 0"><button class="btn primary" data-usar="${k}">➡ Usar na requisição</button><button class="btn" data-copy="${k}">Copiar lista</button></div></div></div>`;
    }).join("") + `<p class="muted small">Valores = valor cobrado pela Vet Plus. Perfis são comparados pelos exames que os compõem, mesmo com nomes diferentes entre laboratórios.</p>`;
  };
  const atualizar = () => { desenharTopo(); desenharSug(); desenharResultado(); };
  $("#beRaiz").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.add) { if (!buscaSel.includes(b.dataset.add)) buscaSel.push(b.dataset.add); $("#beQ").value = ""; atualizar(); }
    else if (b.dataset.rm) { buscaSel = buscaSel.filter((c) => c !== b.dataset.rm); atualizar(); }
    else if (b.dataset.lab) { buscaOff.has(b.dataset.lab) ? buscaOff.delete(b.dataset.lab) : buscaOff.add(b.dataset.lab); atualizar(); }
    else if (b.dataset.copy !== undefined) {
      const its = resultado[+b.dataset.copy], tx = its.map((i) => `${i[0]} - ${i[1]} - ${rs(i[2])}`).join("\n") + "\nTotal: " + rs(its.reduce((s, i) => s + i[2], 0));
      (navigator.clipboard?.writeText(tx) || Promise.reject()).then(() => (b.textContent = "Copiado"), () => (b.textContent = "Copie manualmente"));
    } else if (b.dataset.usar !== undefined) {
      const its = resultado[+b.dataset.usar], tb = tubosPorLab(its.map((i) => i[6])), agora = agoraLocal();
      preSolicitacao = { exames: its.map((i) => ({ realizadoEm: agora, catId: i[6].id, nome: i[6].nome, grupo: "Laboratorial", laboratorio: i[6].laboratorio, pontos: Number(i[6].pontos || 1), valor: i[6].valor || 0, tubos: i[6].tubos || null, analitos: i[6].analitos || 0, prazo: i[6].prazo || "", composicao: i[6].composicao || [], pagamento: "Particular", convenio: "", coleta: { status: "Aguardando" } })),
        obs: "Coleta sugerida — " + tb.labs.map((l) => `${l.lab}: ${l.comentario}`).join(" | ") };
      location.hash = "#nova-solicitacao";
    }
  };
  $("#beQ").oninput = desenharSug;
  atualizar();
}

/* ================= REPASSE OU VENDA (empréstimo/venda de produto do estoque) ================= */
let filtroRp = { status: "aberto", busca: "" };
async function telaRepasses(v) {
  await carregarProdutos();
  const todos = (await getDocs(query(collection(db, "repasses"), orderBy("criadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  v.innerHTML = `<div class="barra"><h2>Repasse ou venda</h2><button class="btn primary" id="rpNovo">+ Novo repasse / venda</button>
    <input id="rpB" placeholder="Buscar pessoa, empresa ou produto…" value="${esc(filtroRp.busca)}"><select id="rpS"><option value="aberto">Em aberto (com a pessoa/empresa)</option><option value="todos">Todos</option><option>Devolvido</option><option>Vendido</option></select></div>
  <p class="muted small">Use quando um produto do estoque sai emprestado ou vendido. Ele é retirado do estoque na hora e fica anotado aqui até a devolução ou a venda ser confirmada.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Retirado em</th><th>Produto</th><th>Tipo</th><th>Pessoa / empresa</th><th>Quem buscou</th><th>Prazo</th><th>Situação</th><th></th></tr></thead><tbody id="rpTb"></tbody></table></div>`;
  $("#rpS").value = filtroRp.status;
  const des = () => { const b = norm(filtroRp.busca), st = filtroRp.status;
    $("#rpTb").innerHTML = todos.filter((r) => (!b || norm(`${r.destinatario} ${r.produtoNome} ${r.quemBuscou}`).includes(b)) && (st === "todos" || (st === "aberto" ? r.status === "Em aberto" : r.status === st)))
      .map((r) => `<tr><td class="small">${esc(String(r.retiradoEm || "").replace("T", " ").slice(0, 16))}</td><td><b>${esc(r.produtoNome)}</b>${r.externo ? ` <span class="tag neutro">externo</span>` : ""}<div class="muted small">${esc(r.qtd)} ${esc(r.medida || "")}${r.valor ? " · " + brl(r.valor) : ""}</div></td>
      <td><span class="tag ${r.tipo === "Venda" ? "ok" : "alerta"}">${esc(r.tipo)}</span></td><td>${esc(r.destinatario)}<div class="muted small">${esc(r.tipoDest || "")}${r.contato ? " · " + esc(r.contato) : ""}</div></td>
      <td class="small">${esc(r.quemBuscou)}${r.obs ? `<div class="muted">${esc(r.obs)}</div>` : ""}</td><td class="small">${r.prazo && r.status === "Em aberto" ? `${esc(r.prazoTipo || "")} até ${esc(r.prazo.split("-").reverse().join("/"))}${r.prazo < agoraLocal().slice(0, 10) ? ` <span class="tag alerta" style="background:#fde0e0;color:#a11">ATRASADO</span>` : ""}` : "—"}</td><td><span class="tag ${r.status === "Em aberto" ? "alerta" : "ok"}">${esc(r.status)}</span>${r.fechadoEm ? `<div class="muted small">${esc(String(r.fechadoEm).replace("T", " ").slice(0, 16))}</div>` : ""}</td>
      <td class="acoes-linha">${r.status === "Em aberto" ? `${r.tipo === "Empréstimo" ? `<button class="btn small primary" data-dev="${r.id}">Voltou ao estoque</button>` : ""}<button class="btn small" data-ven="${r.id}">${r.tipo === "Venda" ? "Venda concluída" : "Virou venda"}</button>` : ""}${isMaster() ? `<button class="btn small danger" data-del="${r.id}">Excluir</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Nada por aqui.</td></tr>`; };
  des(); $("#rpB").oninput = (e) => { filtroRp.busca = e.target.value; des(); }; $("#rpS").onchange = (e) => { filtroRp.status = e.target.value; des(); };
  $("#rpNovo").onclick = () => abrirModal("Novo repasse ou venda", `
    <label>Produto do estoque<select name="produto" required><option value="">— escolha —</option><option value="__ext__">➕ Item EXTERNO (não está no estoque)</option>${produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}</select></label>
    <label id="rpExtBox" class="hidden">Nome do item externo<input name="itemExterno" placeholder="ex.: autoclave emprestada, caixa de luvas da clínica X…"></label>
    <div class="duas"><label>Quantidade<input name="qtd" type="number" min="0.01" step="any" required></label><label>Tipo<select name="tipo"><option>Empréstimo</option><option>Venda</option></select></label></div>
    <div class="duas"><label>Para<select name="tipoDest"><option>Pessoa</option><option>Empresa</option></select></label><label>Nome da pessoa ou empresa<input name="destinatario" required></label></div>
    <div class="duas"><label>Contato (telefone)<input name="contato"></label><label>Valor da venda (opcional)<input name="valor" type="number" step="0.01" min="0"></label></div>
    <label>Quem veio buscar (ex.: motoboy João, Uber, a própria pessoa…)<input name="quemBuscou" required></label>
    <label>📅 Data e hora da retirada<input type="datetime-local" name="retiradoEm" required value="${agoraLocal()}"></label>
    <div class="duas"><label>📅 Prazo (devolver ou pagar até)<input type="date" name="prazo"></label><label>O prazo é para…<select name="prazoTipo"><option>Devolver</option><option>Pagar</option></select></label></div>
    <label>Observações<textarea name="obs" rows="2"></textarea></label>`,
  async (f) => { const ext = f.produto === "__ext__", p = ext ? { id: "", nome: (f.itemExterno || "").trim(), medida: "" } : produtos.find((x) => x.id === f.produto), qtd = Number(f.qtd); let retirados = [];
    if (!p.nome) throw new Error("Escolha o produto ou digite o nome do item externo.");
    if (!ext) await runTransaction(db, async (t) => { const ref = doc(db, "produtos", p.id), pd = (await t.get(ref)).data(), r = retirarFEFO(pd.lotesEstoque, qtd); retirados = r.retirados; t.update(ref, { lotesEstoque: r.lotes }); });
    await addDoc(collection(db, "repasses"), JSON.parse(JSON.stringify({ produtoId: p.id, produtoNome: p.nome, medida: p.medida || "", qtd, tipo: f.tipo, tipoDest: f.tipoDest, destinatario: f.destinatario.trim(), contato: f.contato, valor: Number(f.valor) || 0,
      quemBuscou: f.quemBuscou.trim(), retiradoEm: f.retiradoEm, obs: f.obs, lotes: retirados, externo: ext, prazo: f.prazo || "", prazoTipo: f.prazoTipo, status: "Em aberto", criadoPor: usuario.nome, criadoUid: usuario.uid, criadoEm: serverTimestamp() })));
    if (!ext) await log({ tipo: "repasse", produtoId: p.id, produtoNome: p.nome, qtd, obs: `${f.tipo} para ${f.destinatario}` }); toast(ext ? "Item externo anotado." : "Retirado do estoque e anotado."); render(); }, "Retirar do estoque / anotar");
  $("#rpNovo").addEventListener("click", () => setTimeout(() => { const sel = document.querySelector("#modalCorpo [name=produto]"); if (sel) sel.onchange = () => $("#rpExtBox").classList.toggle("hidden", sel.value !== "__ext__"); }, 0));
  $("#rpTb").onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; const r = todos.find((x) => x.id === (b.dataset.dev || b.dataset.ven || b.dataset.del)); if (!r) return;
    if (b.dataset.del) { if (confirm("Excluir este registro? O estoque NÃO volta sozinho.")) { await deleteDoc(doc(db, "repasses", r.id)); render(); } return; }
    if (b.dataset.dev) { if (!confirm(`Confirmar que ${r.qtd} ${r.produtoNome} voltou ao estoque?`)) return;
      if (!r.externo) await runTransaction(db, async (t) => { const ref = doc(db, "produtos", r.produtoId), pd = (await t.get(ref)).data(); let lotes = pd.lotesEstoque || []; (r.lotes || []).forEach((x) => (lotes = addLote(lotes, x.qtd, x.validade))); t.update(ref, { lotesEstoque: lotes }); });
      await updateDoc(doc(db, "repasses", r.id), { status: "Devolvido", fechadoEm: agoraLocal(), fechadoPor: usuario.nome }); if (!r.externo) await log({ tipo: "repasse", produtoId: r.produtoId, produtoNome: r.produtoNome, qtd: r.qtd, obs: "Devolução de " + r.destinatario }); toast(r.externo ? "Devolução anotada." : "Voltou ao estoque."); return render(); }
    if (b.dataset.ven) { if (!confirm("Marcar como vendido (o produto não volta ao estoque)?")) return; await updateDoc(doc(db, "repasses", r.id), { status: "Vendido", tipo: "Venda", fechadoEm: agoraLocal(), fechadoPor: usuario.nome }); toast("Venda registrada."); render(); } };
}

/* ================= 1.1 NOVA SOLICITAÇÃO (tela própria) ================= */
async function telaNovaSolicitacao(v) {
  const profs = await carregarProfissionais();
  v.innerHTML = `<div class="card grande-acao"><span style="font-size:3rem">🧪</span><h2>Nova requisição de exames</h2>
    <p class="muted">Dados do pet e do tutor, quem está solicitando, data da coleta e, em cada exame, se é particular ou qual plano.<br>Exames para o <b>LAB VETPLUS</b> e de imagem vão automaticamente para <b>Laudos → Liberar laudos</b>.</p>
    <div class="barra" style="justify-content:center"><button class="btn primary grande" id="abrirForm">+ Abrir nova requisição</button></div></div>
    <h3>Ou vá para…</h3><div class="barra"><a class="btn grande" href="#exames-executar">📋 Esteira de requisição de exames</a><a class="btn grande" href="#exames-andamento">⏳ Requisições aguardando laudos</a><a class="btn grande" href="#exames-concluidas">🔎 Consultar requisições realizadas</a><a class="btn grande" href="#busca-exames">💡 Buscador de exames inteligente</a></div>`;
  const pre = preSolicitacao; preSolicitacao = null; // vindo da Busca inteligente: já traz os exames, os laboratórios e a coleta sugerida
  const abrir = () => modalExame(pre ? { exames: pre.exames, obs: pre.obs } : {}, profs, { aposSalvar: () => (location.hash = "#exames-executar") });
  $("#abrirForm").onclick = abrir; if (pre) abrir(); // só abre sozinho quando vem do Buscador inteligente
}

/* ================= 2.1 LIBERAR LAUDOS / 2.3 LAUDOS LIBERADOS ================= */
async function telaLaudosPendentes(v) {
  const [docs, profs] = await Promise.all([getDocs(collection(db, "exames")).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))), carregarProfissionais()]);
  const pend = docs.flatMap((x) => (x.exames || []).map(normEx).map((e, k) => ({ x, e, k }))).filter(({ e }) => precisaLaudo(e))
    .sort((a, b) => (a.x.prioridade === "Urgente" ? -1 : 0) - (b.x.prioridade === "Urgente" ? -1 : 0) || (a.e.realizadoEm || "").localeCompare(b.e.realizadoEm || ""));
  v.innerHTML = `<div class="barra"><h2>Laudos para liberar (${pend.length})</h2><button class="btn primary" id="lbNovo">+ Liberar laudo (novo)</button></div>
  <p class="muted small">Exames de imagem e do LAB VETPLUS entram aqui sozinhos. Libere pelo <b>modelo</b> (texto com assinatura digital) ou <b>anexe o PDF</b> pronto.</p>
  <div class="tabela-wrap"><table><thead><tr><th>Coleta / realização</th><th>Paciente / tutor</th><th>Exame</th><th>Destino</th><th>Solicitante</th><th></th></tr></thead><tbody>
  ${pend.map(({ x, e }, i) => `<tr><td>${e.realizadoEm ? new Date(e.realizadoEm).toLocaleString("pt-BR").slice(0, 17) : "—"}${x.prioridade === "Urgente" ? ` <span class="tag critico">Urgente</span>` : ""}</td>
    <td><b>${esc(x.paciente)}</b><div class="muted small">${esc(x.tutor)}</div></td><td><b>${esc(e.nome)}</b>${e.regiao ? `<div class="muted small">${esc(e.regiao)}</div>` : ""}</td>
    <td class="small">${isPrest(e) ? "Imagem" + (e.realizadoPor ? " · " + esc(e.realizadoPor) : "") : esc(e.laboratorio || "")}</td><td>${esc(x.veterinario || "")}</td>
    <td class="acoes-linha"><button class="btn small primary" data-m="${i}">📝 Pelo modelo</button><button class="btn small" data-p="${i}">📎 Anexar PDF</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nenhum laudo pendente. 👍</td></tr>`}</tbody></table></div>`;
  $("#lbNovo").onclick = async () => {
    const ms = (await getDocs(collection(db, "modelosLaudo"))).docs.map((d) => ({ id: d.id, ...d.data() })).sort((p, q) => (p.categoria || "").localeCompare(q.categoria || "") || p.nome.localeCompare(q.nome));
    const todos = docs.flatMap((x) => (x.exames || []).map(normEx).map((e, k) => ({ x, e, k }))).sort((p, q) => (q.e.realizadoEm || "").localeCompare(p.e.realizadoEm || ""));
    abrirModal("Liberar laudo", `<p class="muted small" style="margin:0">Puxe um paciente que já está no histórico <b>ou</b> preencha abaixo os mesmos dados da requisição.</p>
      <input id="lbBusca" autocomplete="off" placeholder="🔎 Buscar no histórico: paciente, tutor ou exame"><div id="lbRes" class="small res-cat" style="max-height:140px"></div>
      <h3 style="margin:8px 0 2px">Paciente</h3>
      <div class="duas"><label>Nome e sobrenome do pet<input name="paciente" required></label><label>Nome e sobrenome do tutor<input name="tutor" required></label></div>
      <div class="duas"><label>Espécie<input name="especie"></label><label>Raça<input name="raca"></label></div>
      <div class="duas"><label>Sexo<input name="sexo"></label><label>Idade<input name="idade"></label></div>
      <div class="duas"><label>Peso (kg)<input name="peso"></label><label>Data de abertura da requisição<input type="date" name="abre" value="${hoje()}"></label></div>
      <div class="duas"><label>Médico(a) solicitante<input name="vet"></label><label>CRMV do solicitante<input name="crmvSol"></label></div>
      <h3 style="margin:8px 0 2px">Exame / base do laudo</h3>
      <div class="duas"><label>Modelo de laudo<select name="modelo" id="lbMod"><option value="">— texto livre —</option>${[...new Set(ms.map((m) => m.categoria || "Sem categoria"))].map((cat) => `<optgroup label="${esc(cat)}">${ms.filter((m) => (m.categoria || "Sem categoria") === cat).map((m) => `<option value="${m.id}">${esc(m.nome)}</option>`).join("")}</optgroup>`).join("")}</select></label>
      <label>Nome do exame<input name="exame" id="lbEx" placeholder="Ex.: Ultrassom abdominal"></label></div>`,
    async (f) => { const m = ms.find((m) => m.id === f.modelo), nome = (f.exame || m?.nome || "").trim(); if (!nome) throw new Error("Escolha o modelo ou digite o nome do exame.");
      setTimeout(() => emitirLaudo({ paciente: f.paciente.trim(), tutor: f.tutor.trim(), veterinario: f.vet, crmv: f.crmvSol, especie: f.especie, raca: f.raca, sexo: f.sexo, idade: f.idade, peso: f.peso }, { nome, realizadoEm: f.abre || hoje(), modeloId: f.modelo }, 0, profs), 50); }, "Continuar para o laudo");
    $("#lbMod").onchange = () => { const m = ms.find((m) => m.id === $("#lbMod").value); if (m && !$("#lbEx").value) $("#lbEx").value = m.nome; };
    const mostra = () => { const q = norm($("#lbBusca").value); const r = todos.filter(({ x, e }) => !q || norm(`${x.paciente} ${x.tutor} ${e.nome}`).includes(q)).slice(0, 30);
      $("#lbRes").innerHTML = r.map(({ x, e }, i) => `<button type="button" class="res-item" data-i="${i}"><b>${esc(x.paciente)}</b> · ${esc(x.tutor || "")} — ${esc(e.nome)}</button>`).join("") || `<span class="muted">Nada no histórico.</span>`;
      $("#lbRes").onclick = (ev) => { const b = ev.target.closest("[data-i]"); if (!b) return; const it = r[b.dataset.i]; fecharModal(); emitirLaudo(it.x, it.e, it.k, profs); }; };
    $("#lbBusca").oninput = mostra; mostra();
  };
  v.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { const r = pend[b.dataset.m]; emitirLaudo(r.x, r.e, r.k, profs); }));
  v.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => anexarLaudoPdf(pend[b.dataset.p], profs)));
}
function anexarLaudoPdf({ x, e, k }, profs) {
  const laud = profs.filter((p) => p.podeLaudar);
  abrirModal(`📎 Anexar laudo em PDF — ${e.nome} · ${x.paciente}`, `
    <label>Arquivo PDF (até 700 KB)<input type="file" name="pdf" accept="application/pdf"></label>
    <p class="muted small">PDF maior? Salve no Google Drive, copie o link de compartilhamento e cole abaixo.</p>
    <label>…ou link do PDF<input name="link" placeholder="https://drive.google.com/…"></label>
    <label>Data da liberação do laudo<input type="date" name="dataLaudo" value="${hoje()}" required></label>
    <label>Profissional responsável<select name="prof"><option value="">—</option>${laud.map((p) => `<option value="${p.id}" ${p.nome === (e.laudoPor || e.realizadoPor) ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select></label>`,
  async (f, form) => {
    const arq = form.pdf.files[0]; let pdf = "";
    if (arq) { if (arq.size > 700 * 1024) throw new Error("PDF maior que 700 KB: use o link do Google Drive."); pdf = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(arq); }); }
    if (!pdf && !f.link.trim()) throw new Error("Escolha o PDF ou cole o link.");
    const p = laud.find((p) => p.id === f.prof);
    const ref = await addDoc(collection(db, "laudos"), { exameId: x.id, k, paciente: x.paciente, tutor: x.tutor, exame: e.nome, pdf, pdfLink: f.link.trim(), nomeArquivo: arq?.name || "", dataLaudo: f.dataLaudo,
      profissional: p?.nome || "", crmv: p?.crmv || "", liberadoPor: usuario.nome, liberadoUid: usuario.uid, liberadoEm: serverTimestamp() });
    await salvarCampo(x.id, k, "laudoId", ref.id); await salvarCampo(x.id, k, "laudo", "SIM");
    toast("Laudo anexado e liberado.");
  }, "Liberar laudo");
}
// Só quem liberou o laudo pode editar (as regras do Firestore também garantem isso)
function editarLaudo(l) {
  if (l.liberadoUid !== usuario.uid) return toast("Só quem liberou este laudo pode editá-lo.");
  abrirModal(`Editar laudo — ${l.exame} · ${l.paciente}`, `<div class="duas"><label>Data de abertura da requisição<input type="date" name="dataAbertura" value="${esc(l.dataAbertura || "")}"></label><label>Data da liberação<input type="date" name="dataLaudo" value="${esc(l.dataLaudo || hoje())}"></label></div>
    <label>Texto do laudo<textarea name="texto" rows="20" style="font-family:monospace">${esc(l.texto || "")}</textarea></label>
    <p class="muted small">Seu nome, CRMV e assinatura continuam os mesmos. A edição fica registrada.</p>`,
  async (f) => { await updateDoc(doc(db, "laudos", l.id), { texto: f.texto, dataAbertura: f.dataAbertura, dataLaudo: f.dataLaudo, editadoEm: serverTimestamp(), editadoPor: usuario.nome }); toast("Laudo atualizado."); render(); }, "Salvar alterações");
}
async function telaLaudosLiberados(v) {
  const ls = (await getDocs(query(collection(db, "laudos"), orderBy("liberadoEm", "desc")))).docs.map((d) => ({ id: d.id, ...d.data() }));
  let busca = "";
  v.innerHTML = `<div class="barra"><h2>Laudos liberados</h2><input id="lbB" placeholder="Buscar paciente, tutor, exame, profissional…"></div>
    <div class="tabela-wrap"><table><thead><tr><th>Liberado em</th><th>Paciente / tutor</th><th>Exame</th><th>Profissional</th><th>Formato</th><th></th></tr></thead><tbody id="lbTb"></tbody></table></div>`;
  const des = () => { const b = busca.toLowerCase();
    $("#lbTb").innerHTML = ls.filter((l) => !b || `${l.paciente} ${l.tutor} ${l.exame} ${l.profissional}`.toLowerCase().includes(b)).map((l) => `<tr><td>${l.dataLaudo ? fmtData(l.dataLaudo) : fmtTs(l.liberadoEm)}</td>
      <td><b>${esc(l.paciente)}</b><div class="muted small">${esc(l.tutor || "")}</div></td><td>${esc(l.exame)}</td><td>${esc(l.profissional || "")}<div class="muted small">por ${esc(l.liberadoPor || "")}</div></td>
      <td>${l.pdf || l.pdfLink ? `<span class="tag neutro">PDF</span>` : `<span class="tag ok">Modelo</span>`}</td><td class="acoes-linha"><button class="btn small primary" data-v="${l.id}">Abrir</button>${l.liberadoUid === usuario.uid && !(l.pdf || l.pdfLink) ? `<button class="btn small" data-ed="${l.id}">✏️ Editar</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6" class="muted">Nenhum laudo.</td></tr>`; };
  des(); $("#lbB").oninput = (e) => { busca = e.target.value; des(); };
  $("#lbTb").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) return abrirLaudo(ls.find((l) => l.id === b.dataset.v));
    const ed = e.target.closest("[data-ed]"); if (ed) editarLaudo(ls.find((l) => l.id === ed.dataset.ed)); };
}

/* ================= 3 · PRODUÇÃO POR MÉDICO, POR SEMANA ================= */
const inicioSemana = (iso) => { const d = new Date((iso || hoje()).slice(0, 10) + "T12:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
async function telaProducao(v) {
  const linhas = await linhasDoMes(planMes);
  const montar = (filtro, chave) => { const m = {}, sem = new Set();
    linhas.filter(filtro).forEach(({ x, e }) => { const k = chave(x, e) || "(sem nome)", s = inicioSemana(e.realizadoEm); sem.add(s); m[k] ??= {}; m[k][s] = (m[k][s] || 0) + 1; });
    return { m, sem: [...sem].sort() }; };
  const tabela = (titulo, { m, sem }) => `<div class="card" style="margin-bottom:14px"><h3 style="margin-top:0">${titulo}</h3><div class="tabela-wrap"><table><thead><tr><th>Profissional</th>${sem.map((s) => `<th>Semana de ${fmtData(s).slice(0, 5)}</th>`).join("")}<th>Total</th></tr></thead><tbody>
    ${Object.entries(m).sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0)).map(([k, w]) => `<tr><td><b>${esc(k)}</b></td>${sem.map((s) => `<td>${w[s] || ""}</td>`).join("")}<td><b>${Object.values(w).reduce((x, y) => x + y, 0)}</b></td></tr>`).join("") || `<tr><td class="muted">Sem registros.</td></tr>`}</tbody></table></div></div>`;
  const real = montar(({ e }) => isPrest(e), (x, e) => e.realizadoPor), sol = montar(() => true, (x) => x.veterinario);
  v.innerHTML = `<div class="barra"><h2>Produção por médico</h2><input type="month" id="pdMes" value="${planMes}"><button class="btn" id="pdCsv">Exportar (Excel)</button><button class="btn" onclick="print()">Imprimir</button></div>
    ${tabela("Exames de imagem / serviços realizados", real)}${tabela("Exames solicitados (por quem pediu)", sol)}`;
  $("#pdMes").onchange = (e) => { planMes = e.target.value; render(); };
  $("#pdCsv").onclick = () => { const rows = [["tipo", "profissional", "semana", "quantidade"]];
    [["realizados", real], ["solicitados", sol]].forEach(([t, { m }]) => Object.entries(m).forEach(([k, w]) => Object.entries(w).forEach(([s, n]) => rows.push([t, k, fmtData(s), n]))));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.join(";")).join("\n")], { type: "text/csv" })); a.download = `producao_${planMes}.csv`; a.click(); };
}
