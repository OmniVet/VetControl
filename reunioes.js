// Reuniões: ata (data, hora, tema, quem participou, o que foi conversado) + combinados (o que, quem executa, prazo).
// Coleção `reunioes` (só Master e Gerente). Ditado por voz = reconhecimento de fala do próprio navegador (Chrome/Edge), sem custo.
export function iniciarReunioes(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, podeAcessar, docImpressao, hoje, CLINICA_NOME } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } = fb;
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (nome) => (await getDocs(collection(db, nome))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const novoId = () => Math.random().toString(36).slice(2, 10);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let busca = "", verFeitos = false;

  const atrasado = (cb) => !cb.feito && cb.prazo && cb.prazo < hoje();
  const tagPrazo = (cb) => cb.feito ? `<span class="tag ok">✔ Feito${cb.feitoEm ? " em " + esc(br(cb.feitoEm)) : ""}</span>` : !cb.prazo ? `<span class="tag neutro">Sem prazo</span>` : atrasado(cb) ? `<span class="tag critico">Atrasado · ${esc(br(cb.prazo))}</span>` : `<span class="tag alerta">Prazo ${esc(br(cb.prazo))}</span>`;

  async function tela(v) {
    if (!podeAcessar()) { v.innerHTML = `<p>Reuniões: somente Master e Gerente.</p>`; return; }
    const rs = (await lista("reunioes")).sort((a, b) => String(b.data + (b.hora || "")).localeCompare(a.data + (a.hora || "")));
    const abertos = rs.flatMap((r) => (r.combinados || []).map((cb) => ({ r, cb }))).filter((x) => !x.cb.feito && x.cb.texto).sort((a, b) => String(a.cb.prazo || "9999").localeCompare(b.cb.prazo || "9999"));
    const q = busca.toLowerCase();
    const vis = rs.filter((r) => !q || [r.tema, r.conversado, r.outros, ...(r.participantes || []).map((p) => p.nome), ...(r.combinados || []).map((x) => x.texto + " " + x.responsavel)].join(" ").toLowerCase().includes(q));
    v.innerHTML = `<div class="barra"><h2>Reuniões</h2><button class="btn primary" id="rnNova">+ Abrir reunião</button><input id="rnBusca" placeholder="Buscar por tema, pessoa ou assunto…" value="${esc(busca)}" style="min-width:240px"></div>
      <p class="muted small">🔒 Só Master e Gerente veem. Abra a reunião, anote (ou dite) o que foi conversado e o que ficou combinado — com <b>quem executa</b> e o <b>prazo</b>. Os combinados em aberto ficam sempre aqui em cima até serem marcados como feitos.</p>
      <div class="card"><h3 style="margin-top:0">📌 Combinados em aberto (${abertos.length})</h3>
      ${abertos.length ? `<div class="tabela-wrap"><table><thead><tr><th>O que foi combinado</th><th>Quem</th><th>Prazo</th><th>Reunião</th><th></th></tr></thead><tbody>${abertos.map(({ r, cb }) => `<tr><td>${esc(cb.texto)}</td><td>${esc(cb.responsavel || "—")}</td><td>${tagPrazo(cb)}</td><td class="small">${esc(br(r.data))} · ${esc(r.tema)}</td><td><button class="btn small primary" data-feito="${r.id}|${cb.id}">✔ Feito</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nenhum combinado pendente. 🎉</p>`}</div>
      <h3>Reuniões registradas (${vis.length})</h3>
      ${vis.map((r) => { const cbs = r.combinados || [], pend = cbs.filter((x) => !x.feito).length; return `<div class="card" style="margin:8px 0;border-left:5px solid #2f6fd0">
        <div><b>${esc(br(r.data))}${r.hora ? " às " + esc(r.hora) : ""}${r.horaFim ? " – " + esc(r.horaFim) : ""}</b> · <b>${esc(r.tema)}</b>${r.local ? ` <span class="tag neutro">${esc(r.local)}</span>` : ""}${cbs.length ? ` <span class="tag ${pend ? "alerta" : "ok"}">${pend ? pend + " combinado(s) em aberto" : "tudo cumprido"}</span>` : ""}</div>
        <div class="small muted">Participantes: ${esc([...(r.participantes || []).map((p) => p.nome), r.outros].filter(Boolean).join(", ") || "—")}</div>
        <div id="rn-${r.id}" class="hidden">${r.conversado ? `<p style="white-space:pre-wrap;margin:8px 0"><b>O que foi conversado</b><br>${esc(r.conversado)}</p>` : ""}
          ${cbs.length ? `<table style="width:100%"><thead><tr><th>Combinado</th><th>Quem executa</th><th>Prazo</th></tr></thead><tbody>${cbs.map((cb) => `<tr><td>${esc(cb.texto)}</td><td>${esc(cb.responsavel || "—")}</td><td>${tagPrazo(cb)}</td></tr>`).join("")}</tbody></table>` : ""}
          <div class="muted small" style="margin-top:6px">Registrada por ${esc(r.criadoPor || "")}</div></div>
        <div class="acoes-linha"><button class="btn small" data-ver="${r.id}">Ver / ocultar detalhes</button><button class="btn small" data-e="${r.id}">Editar</button><button class="btn small" data-p="${r.id}">🖨 Ata</button><button class="btn small" data-c="${r.id}">📋 Copiar resumo</button><button class="btn small danger" data-x="${r.id}">Excluir</button></div></div>`; }).join("") || `<p class="muted">Nenhuma reunião ainda. Clique em “+ Abrir reunião”.</p>`}`;
    $("#rnNova").onclick = () => form(null);
    $("#rnBusca").onchange = (e) => { busca = e.target.value; tela(v); };
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.feito) { const [rid, cid] = b.dataset.feito.split("|"), r = rs.find((x) => x.id === rid); await updateDoc(doc(db, "reunioes", rid), { combinados: (r.combinados || []).map((x) => (x.id === cid ? { ...x, feito: true, feitoEm: hoje(), feitoPor: eu().nome } : x)) }); toast("Marcado como feito."); return tela(v); }
      const r = rs.find((x) => x.id === (b.dataset.ver || b.dataset.e || b.dataset.p || b.dataset.c || b.dataset.x)); if (!r) return;
      if (b.dataset.ver) return $("#rn-" + r.id).classList.toggle("hidden");
      if (b.dataset.e) return form(r);
      if (b.dataset.p) return ata(r);
      if (b.dataset.c) { try { await navigator.clipboard.writeText(resumo(r)); toast("Resumo copiado. É só colar no WhatsApp."); } catch (err) { prompt("Copie o resumo:", resumo(r)); } return; }
      if (b.dataset.x && confirm("Excluir esta reunião e seus combinados?")) { await deleteDoc(doc(db, "reunioes", r.id)); tela(v); } };
  }

  const resumo = (r) => `*Reunião — ${r.tema}*\n${br(r.data)}${r.hora ? " às " + r.hora : ""}\nParticipantes: ${[...(r.participantes || []).map((p) => p.nome), r.outros].filter(Boolean).join(", ") || "—"}\n\n${r.conversado ? "*O que foi conversado*\n" + r.conversado + "\n\n" : ""}${(r.combinados || []).length ? "*Combinados*\n" + r.combinados.map((x, i) => `${i + 1}. ${x.texto} — ${x.responsavel || "a definir"}${x.prazo ? " — até " + br(x.prazo) : ""}`).join("\n") : ""}`;

  function ata(r) {
    docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b></div><h1>Ata de reunião</h1>
      <p><b>Tema:</b> ${esc(r.tema)}<br><b>Data:</b> ${esc(br(r.data))}${r.hora ? " · <b>Hora:</b> " + esc(r.hora) + (r.horaFim ? " às " + esc(r.horaFim) : "") : ""}${r.local ? " · <b>Local:</b> " + esc(r.local) : ""}</p>
      <p><b>Participantes:</b> ${esc([...(r.participantes || []).map((p) => p.nome), r.outros].filter(Boolean).join(", ") || "—")}</p>
      <h3>O que foi conversado</h3><p style="white-space:pre-wrap">${esc(r.conversado || "—")}</p>
      <h3>O que foi combinado</h3>${(r.combinados || []).length ? `<table style="width:100%;border-collapse:collapse" border="1" cellpadding="5"><thead><tr><th>#</th><th>Combinado</th><th>Quem executa</th><th>Prazo</th><th>Situação</th></tr></thead><tbody>${r.combinados.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.texto)}</td><td>${esc(x.responsavel || "")}</td><td>${esc(br(x.prazo))}</td><td>${x.feito ? "Feito" + (x.feitoEm ? " " + esc(br(x.feitoEm)) : "") : "Em aberto"}</td></tr>`).join("")}</tbody></table>` : "<p>—</p>"}
      <br><br><p>Assinaturas dos participantes:</p><br><p>${(r.participantes || []).map((p) => `______________________________ ${esc(p.nome)}`).join("<br><br>")}</p>`, "a4", "Ata de reunião");
  }

  const linhaCmb = (cb = {}, pes = []) => `<div class="card cmb" data-id="${esc(cb.id || novoId())}" data-feito="${cb.feito ? "1" : ""}" data-feitoem="${esc(cb.feitoEm || "")}" style="margin:6px 0;padding:8px">
    <label>O que foi combinado<textarea class="cmbT ditavel" rows="2" placeholder="ex.: Conferir a validade dos medicamentos da geladeira toda segunda">${esc(cb.texto || "")}</textarea></label>
    <div class="duas"><label>Quem vai executar<input class="cmbR" list="rnPes" value="${esc(cb.responsavel || "")}" placeholder="nome ou “Todos”"></label><label>Prazo<input type="date" class="cmbP" value="${esc(cb.prazo || "")}"></label></div>
    <button type="button" class="btn small danger cmbX">Remover este combinado</button></div>`;

  async function form(r) {
    const pes = (await lista("users")).filter((u) => u.ativo).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
    const marcados = new Set((r?.participantes || []).map((p) => p.id));
    abrirModal(r ? "Editar reunião" : "Abrir reunião", `
      <div class="duas"><label>Data<input type="date" name="data" required value="${esc(r?.data || hoje())}"></label><label>Hora de início<input type="time" name="hora" required value="${esc(r?.hora || new Date().toTimeString().slice(0, 5))}"></label></div>
      <div class="duas"><label>Hora do fim (opcional)<input type="time" name="horaFim" value="${esc(r?.horaFim || "")}"></label><label>Local (opcional)<input name="local" value="${esc(r?.local || "")}" placeholder="ex.: sala de reunião, online"></label></div>
      <label>Tema principal<input name="tema" required value="${esc(r?.tema || "")}" placeholder="ex.: Rotina do internamento"></label>
      <h4 style="margin:8px 0 4px">Quem participou?</h4>
      <div id="rnPart" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:2px 10px">${pes.map((p) => `<label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" value="${esc(p.id)}" data-nome="${esc(p.nome)}" ${marcados.has(p.id) ? "checked" : ""}> ${esc(p.nome)}</label>`).join("")}</div>
      <label>Outros participantes (não cadastrados)<input name="outros" value="${esc(r?.outros || "")}" placeholder="ex.: representante do fornecedor"></label>
      <h4 style="margin:10px 0 4px">O que foi conversado?</h4>
      <div class="barra" style="margin:0 0 4px">${SR ? `<button type="button" class="btn primary" id="rnMic">🎤 Ditar (falar e escrever)</button><button type="button" class="btn small" id="rnLinha">↵ Novo tópico</button><span class="small muted" id="rnEst"></span>` : `<span class="small muted">Seu navegador não tem ditado por voz. Use o Google Chrome (celular ou computador) para ditar.</span>`}</div>
      <textarea name="conversado" id="rnTexto" class="ditavel" rows="8" placeholder="Escreva ou dite aqui o que foi conversado…">${esc(r?.conversado || "")}</textarea>
      <div class="small muted" id="rnInt" style="min-height:18px;font-style:italic"></div>
      <h4 style="margin:10px 0 4px">O que foi combinado? Quem executa? Qual o prazo?</h4>
      <datalist id="rnPes"><option value="Todos">${pes.map((p) => `<option value="${esc(p.nome)}">`).join("")}</datalist>
      <div id="rnCmbs">${(r?.combinados || []).map((cb) => linhaCmb(cb, pes)).join("")}</div>
      <button type="button" class="btn" id="rnAddCmb">+ Adicionar combinado</button>
      <p class="small muted">Dica: clique dentro de um combinado e use o botão 🎤 — a fala vai para o campo onde você clicou por último.</p>`,
    async (f, form) => {
      pararDitado();
      const part = [...form.querySelectorAll("#rnPart input:checked")].map((i) => ({ id: i.value, nome: i.dataset.nome }));
      const cmbs = [...form.querySelectorAll(".cmb")].map((el) => ({ id: el.dataset.id, texto: el.querySelector(".cmbT").value.trim(), responsavel: el.querySelector(".cmbR").value.trim(), prazo: el.querySelector(".cmbP").value, feito: !!el.dataset.feito, feitoEm: el.dataset.feitoem || "" })).filter((x) => x.texto);
      if (!part.length && !f.outros.trim()) throw new Error("Marque quem participou.");
      const d = { data: f.data, hora: f.hora, horaFim: f.horaFim, local: f.local.trim(), tema: f.tema.trim(), participantes: part, outros: f.outros.trim(), conversado: f.conversado.trim(), combinados: cmbs };
      if (r) await updateDoc(doc(db, "reunioes", r.id), { ...d, editadoPor: eu().nome, editadoEm: serverTimestamp() });
      else await addDoc(collection(db, "reunioes"), { ...d, criadoPor: eu().nome, criadoUid: eu().uid, criadoEm: serverTimestamp() });
      toast("Reunião salva.");
    }, "Salvar reunião");
    $("#modal .modal-card").style.width = "min(820px,100%)";
    const corpo = $("#modalCorpo"); let alvo = $("#rnTexto");
    corpo.addEventListener("focusin", (e) => { if (e.target.classList?.contains("ditavel")) alvo = e.target; });
    $("#rnAddCmb").onclick = () => { $("#rnCmbs").insertAdjacentHTML("beforeend", linhaCmb({}, pes)); const t = $("#rnCmbs").lastElementChild.querySelector(".cmbT"); t.focus(); alvo = t; };
    $("#rnCmbs").onclick = (e) => { if (e.target.classList.contains("cmbX")) e.target.closest(".cmb").remove(); };
    $("#modalCancelar").addEventListener("click", pararDitado, { once: true });
    if (SR) {
      $("#rnMic").onclick = () => (rec ? pararDitado() : iniciarDitado(() => alvo));
      $("#rnLinha").onclick = () => { alvo.value += (alvo.value && !alvo.value.endsWith("\n") ? "\n" : "") + "• "; alvo.focus(); };
    }
  }

  // ---- ditado por voz (Chrome/Edge): vai escrevendo conforme você fala, no campo onde clicou por último
  let rec = null, querDitar = false;
  function marcaMic(on) { const b = $("#rnMic"), s = $("#rnEst"); if (b) { b.textContent = on ? "⏹ Parar de ditar" : "🎤 Ditar (falar e escrever)"; b.classList.toggle("danger", on); } if (s) s.textContent = on ? "🔴 Ouvindo… fale normalmente." : ""; }
  function pararDitado() { querDitar = false; try { rec && rec.stop(); } catch (e) {} rec = null; marcaMic(false); const i = $("#rnInt"); if (i) i.textContent = ""; }
  function iniciarDitado(getAlvo) {
    rec = new SR(); rec.lang = "pt-BR"; rec.continuous = true; rec.interimResults = true; querDitar = true;
    rec.onresult = (ev) => {
      const alvo = getAlvo(); if (!alvo || !document.body.contains(alvo) || $("#modal").classList.contains("hidden")) return pararDitado();
      let fim = "", prov = ""; for (let i = ev.resultIndex; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fim += t; else prov += t; }
      if (fim.trim()) { const sep = alvo.value && !/[\s\n]$/.test(alvo.value) ? " " : ""; alvo.value += sep + fim.trim().replace(/^./, (m) => (/[.!?\n•]\s*$|^$/.test(alvo.value.trim().slice(-2)) || !alvo.value ? m.toUpperCase() : m)); alvo.scrollTop = alvo.scrollHeight; }
      const i = $("#rnInt"); if (i) i.textContent = prov;
    };
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { toast("Permita o uso do microfone no navegador para ditar."); pararDitado(); } else if (e.error === "audio-capture") { toast("Não encontrei o microfone."); pararDitado(); } };
    rec.onend = () => { if (querDitar && !$("#modal").classList.contains("hidden")) { try { rec.start(); } catch (e) { pararDitado(); } } else pararDitado(); };
    try { rec.start(); marcaMic(true); } catch (e) { pararDitado(); }
  }

  return { reunioes: tela };
}
