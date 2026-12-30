// Módulo Gestão → Tokens (senhas guardadas). Só Chefe/CEO e Gerente. As SENHAS são criptografadas no navegador (AES-GCM, chave derivada de uma
// "senha do cofre" por PBKDF2); no Firebase fica só o texto embaralhado. Quem perder a senha do cofre perde as senhas guardadas (não há recuperação).
// Coleções: tokensCat (categorias), tokensItens (itens), tokensCofre/meta (sal + verificador). Login, descrição e link ficam legíveis (sem senha).
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8)), des = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derivar(frase, sal) {
  const base = await crypto.subtle.importKey("raw", enc.encode(frase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sal, iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function cifrar(chave, texto) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, chave, enc.encode(texto))); return b64(iv) + "." + b64(ct); }
async function decifrar(chave, s) { const [iv, ct] = s.split("."); return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: des(iv) }, chave, des(ct))); }
const SUGERIDAS = ["E-mails", "Sistemas", "Portais de exames dos laboratórios", "Redes sociais e site", "Bancos e maquininhas"];
const VERIF = "vetplus-cofre-ok";
export function iniciarTokens(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, podeAcessar, render } = c;
  const { collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp } = fb;
  let chave = null, timer = null, catSel = "", busca = "", visiveis = {};
  const travar = () => { chave = null; visiveis = {}; clearTimeout(timer); };
  const reiniciaTimer = () => { clearTimeout(timer); timer = setTimeout(() => { travar(); if (location.hash.startsWith("#tokens")) { toast("Cofre trancado por inatividade."); render(); } }, 10 * 60 * 1000); };
  async function tela(v) {
    if (!podeAcessar()) { v.innerHTML = `<p class="muted">Só o Chefe e o Gerente têm acesso a esta área.</p>`; return; }
    const metaS = await getDoc(doc(db, "tokensCofre", "meta")), meta = metaS.exists() ? metaS.data() : null;
    if (!chave) return abrirCofre(v, meta);
    reiniciaTimer();
    const [cs, is] = await Promise.all([getDocs(collection(db, "tokensCat")), getDocs(collection(db, "tokensItens"))]);
    const cats = cs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome));
    const itens = is.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!catSel || !cats.some((x) => x.id === catSel)) catSel = cats[0]?.id || "";
    const q = busca.toLowerCase(), lista = itens.filter((i) => (q ? `${i.titulo} ${i.login} ${i.uso} ${i.url}`.toLowerCase().includes(q) : i.catId === catSel)).sort((a, b) => (a.titulo || "").localeCompare(b.titulo || ""));
    v.innerHTML = `<div class="barra"><h2>🔐 Tokens (senhas guardadas)</h2><span><input id="tkB" placeholder="🔎 Buscar em todas as categorias" value="${esc(busca)}"> <button class="btn" id="tkTrava">🔒 Trancar</button></span></div>
      <p class="muted small">Só Chefe e Gerente veem esta área. As senhas ficam criptografadas; o cofre tranca sozinho após 10 minutos parado.</p>
      <div class="duas" style="align-items:start;grid-template-columns:240px 1fr">
        <div><div class="tabs" style="flex-direction:column">${cats.map((x) => `<button class="${x.id === catSel && !q ? "ativo" : ""}" data-cat="${x.id}">${esc(x.nome)} <span class="muted small">(${itens.filter((i) => i.catId === x.id).length})</span></button>`).join("") || '<span class="muted small">Nenhuma categoria ainda.</span>'}</div>
          <p><button class="btn small" id="tkNovaCat">＋ Nova categoria</button></p>${cats.length ? "" : `<p><button class="btn small" id="tkSug">✨ Criar categorias sugeridas</button></p>`}
          ${catSel && !q ? `<p><button class="btn small" id="tkRenCat">✏ Renomear</button> <button class="btn small" id="tkDelCat">🗑 Apagar categoria</button></p>` : ""}</div>
        <div>${catSel || q ? `<p>${q ? `<b>Resultado da busca</b>` : `<button class="btn primary" id="tkNovo">＋ Novo item</button>`}</p>
          <table><thead><tr><th>Nome / para que serve</th><th>Login / e-mail</th><th>Senha</th><th>Link</th><th></th></tr></thead><tbody>${lista.map((i) => `<tr><td><b>${esc(i.titulo || "")}</b><div class="muted small">${esc(i.uso || "")}</div></td><td>${esc(i.login || "")}</td>
            <td><span id="sn-${i.id}">${visiveis[i.id] ? esc(visiveis[i.id]) : "••••••••"}</span><br><button class="btn small" data-ver="${i.id}">👁</button> <button class="btn small" data-cp="${i.id}">📋 Copiar</button></td>
            <td>${i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ""}</td><td><button class="btn small" data-ed="${i.id}">✏</button> <button class="btn small" data-del="${i.id}">🗑</button></td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nada aqui ainda.</td></tr>`}</tbody></table>` : `<p class="muted">Crie uma categoria (por exemplo E-mails) para começar.</p>`}</div></div>`;
    $("#tkTrava").onclick = () => { travar(); render(); };
    $("#tkB").onchange = (e) => { busca = e.target.value.trim(); render(); };
    v.querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => { catSel = b.dataset.cat; busca = ""; visiveis = {}; render(); }));
    if ($("#tkNovaCat")) $("#tkNovaCat").onclick = () => abrirModal("Nova categoria", `<label>Nome<input name="nome" required placeholder="Ex.: E-mails"></label>`, async (f) => { const r = await addDoc(collection(db, "tokensCat"), { nome: f.nome.trim(), ordem: cats.length, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); catSel = r.id; }, "Criar");
    if ($("#tkSug")) $("#tkSug").onclick = async () => { for (const [k, n] of SUGERIDAS.entries()) await addDoc(collection(db, "tokensCat"), { nome: n, ordem: k, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); render(); };
    if ($("#tkRenCat")) $("#tkRenCat").onclick = () => { const x = cats.find((k) => k.id === catSel); abrirModal("Renomear categoria", `<label>Nome<input name="nome" required value="${esc(x.nome)}"></label>`, async (f) => { await updateDoc(doc(db, "tokensCat", x.id), { nome: f.nome.trim() }); }, "Salvar"); };
    if ($("#tkDelCat")) $("#tkDelCat").onclick = async () => { const n = itens.filter((i) => i.catId === catSel).length; if (n) return toast("Apague primeiro os itens desta categoria."); if (!confirm("Apagar esta categoria?")) return; await deleteDoc(doc(db, "tokensCat", catSel)); catSel = ""; render(); };
    if ($("#tkNovo")) $("#tkNovo").onclick = () => formItem(null);
    v.querySelectorAll("[data-ver]").forEach((b) => (b.onclick = async () => { const i = itens.find((x) => x.id === b.dataset.ver); if (visiveis[i.id]) delete visiveis[i.id]; else { try { visiveis[i.id] = await decifrar(chave, i.senhaEnc); } catch (e) { toast("Não consegui abrir esta senha."); } } render(); }));
    v.querySelectorAll("[data-cp]").forEach((b) => (b.onclick = async () => { const i = itens.find((x) => x.id === b.dataset.cp); try { await navigator.clipboard.writeText(await decifrar(chave, i.senhaEnc)); toast("Senha copiada."); } catch (e) { toast("Não consegui copiar."); } }));
    v.querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => formItem(itens.find((x) => x.id === b.dataset.ed))));
    v.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { const i = itens.find((x) => x.id === b.dataset.del); if (!confirm(`Apagar "${i.titulo}"?`)) return; await deleteDoc(doc(db, "tokensItens", i.id)); render(); }));
    async function formItem(it) {
      let senha = ""; if (it) { try { senha = await decifrar(chave, it.senhaEnc); } catch (e) { /* vazio */ } }
      abrirModal(it ? "Editar item" : "Novo item", `<label>Nome<input name="titulo" required value="${esc(it?.titulo || "")}" placeholder="Ex.: E-mail do atendimento"></label>
        <label>Para que é usado<input name="uso" value="${esc(it?.uso || "")}"></label>
        <label>Login / e-mail<input name="login" value="${esc(it?.login || "")}"></label>
        <label>Senha<input name="senha" required value="${esc(senha)}" autocomplete="off"></label>
        <label>Link (opcional)<input name="url" value="${esc(it?.url || "")}" placeholder="https://"></label>`,
        async (f) => { const url = (f.url || "").trim(); if (url && !/^https?:\/\//i.test(url)) throw new Error("O link deve começar com http:// ou https://"); const d = { catId: it?.catId || catSel, titulo: f.titulo.trim(), uso: f.uso || "", login: f.login || "", url, senhaEnc: await cifrar(chave, f.senha), atualizadoPor: eu()?.nome || "", atualizadoEm: serverTimestamp() };
          it ? await updateDoc(doc(db, "tokensItens", it.id), d) : await addDoc(collection(db, "tokensItens"), { ...d, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); }, "Salvar");
    }
  }
  function abrirCofre(v, meta) {
    v.innerHTML = `<div class="barra"><h2>🔐 Tokens (senhas guardadas)</h2></div>
      <div class="card" style="max-width:480px"><p>${meta ? "Digite a <b>senha do cofre</b> para abrir." : "Primeira vez: crie a <b>senha do cofre</b>. Ela criptografa todas as senhas guardadas aqui."}</p>
      <input id="cfS" type="password" placeholder="Senha do cofre" autocomplete="off">${meta ? "" : `<input id="cfS2" type="password" placeholder="Repita a senha do cofre" autocomplete="off"><p class="aviso small">Anote a senha do cofre em lugar seguro. Se for perdida, as senhas guardadas <b>não podem ser recuperadas</b>. Gerente e Chefe usam a mesma senha do cofre.</p>`}
      <p><button class="btn primary" id="cfOk">${meta ? "Abrir cofre" : "Criar cofre"}</button></p></div>`;
    const go = async () => {
      const s = $("#cfS").value; if (s.length < 8) return toast("Use pelo menos 8 caracteres.");
      try {
        if (!meta) { if (s !== $("#cfS2").value) return toast("As senhas não são iguais."); const sal = crypto.getRandomValues(new Uint8Array(16)); const k = await derivar(s, sal); await setDoc(doc(db, "tokensCofre", "meta"), { sal: b64(sal), verificador: await cifrar(k, VERIF), criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); chave = k; }
        else { const k = await derivar(s, des(meta.sal)); if ((await decifrar(k, meta.verificador).catch(() => "")) !== VERIF) return toast("Senha do cofre incorreta."); chave = k; }
      } catch (e) { return toast("Erro: " + e.message); }
      render();
    };
    $("#cfOk").onclick = go; $("#cfS").onkeydown = (e) => { if (e.key === "Enter" && meta) go(); };
  }
  return { telas: { tokens: tela }, travar };
}
