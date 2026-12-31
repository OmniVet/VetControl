// Reuniões: ata (data, hora, tema, quem participou, o que foi conversado) + combinados (o que, quem executa, prazo).
// Coleção `reunioes` (só Master e Gerente). Ditado por voz = reconhecimento de fala do próprio navegador (Chrome/Edge), sem custo.
export function iniciarReunioes(c) {
  const { db, fb, $, esc, toast, abrirModal, eu, podeAcessar, docImpressao, hoje, CLINICA_NOME } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, serverTimestamp } = fb;
  const br = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  const lista = async (nome) => (await getDocs(collection(db, nome))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const novoId = () => Math.random().toString(36).slice(2, 10);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let busca = "", verFeitos = false, fTipo = "";
  const soDig = (s) => String(s || "").replace(/\D/g, "");
  const wa = (tel, txt) => `https://wa.me/${(soDig(tel).length <= 11 ? "55" : "") + soDig(tel)}?text=${encodeURIComponent(txt)}`;
  const PADRAO_LOCAL = "VetPlus Especialidades";
  const addMeses = (s, k) => { const [y, m, d] = s.split("-").map(Number), x = new Date(y, m - 1 + k, 1), ult = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, ult)).padStart(2, "0")}`; };
  const ehTreino = (r) => r.tipo === "Treinamento";
  const nomes = (r) => [...(r.participantes || []).map((p) => p.nome), r.outros].filter(Boolean).join(", ") || "—";
  const presTxt = (r) => { const m = r.presenca || {}, ps = r.participantes || []; if (!ps.some((p) => m[p.id])) return ""; return ps.map((p) => `${p.nome}: ${m[p.id] === "presente" ? "presente" : m[p.id] === "ausente" ? "ausente" : "—"}`).join("; "); };
  const convite = (r, nome) => `Olá, ${String(nome).split(" ")[0]}! 📅 Reunião *${r.tema}*\n🗓 ${br(r.data)}${r.hora ? " às " + r.hora : ""}${r.horaFim ? " (até " + r.horaFim + ")" : ""}\n📍 ${r.local || PADRAO_LOCAL}\n👤 Convocada por: ${r.convocadoPor || "—"}${(r.topicos || "").trim() ? "\n\n*Assuntos:*\n" + r.topicos.trim().split(/\n+/).map((x) => "• " + x.replace(/^[•\-\s]+/, "")).join("\n") : ""}\n\nPor favor, confirme presença.`;
  const futura = (r) => !r.conversado && (r.data + " " + (r.hora || "00:00")) > hoje() + " " + new Date().toTimeString().slice(0, 5);

  const atrasado = (cb) => !cb.feito && cb.prazo && cb.prazo < hoje();
  const tagPrazo = (cb) => cb.feito ? `<span class="tag ok">✔ Feito${cb.feitoEm ? " em " + esc(br(cb.feitoEm)) : ""}</span>` : !cb.prazo ? `<span class="tag neutro">Sem prazo</span>` : atrasado(cb) ? `<span class="tag critico">Atrasado · ${esc(br(cb.prazo))}</span>` : `<span class="tag alerta">Prazo ${esc(br(cb.prazo))}</span>`;

  async function tela(v) {
    if (!podeAcessar()) { v.innerHTML = `<p>Reuniões: somente Master e Gerente.</p>`; return; }
    const rs0 = await lista("reunioes"); rs0.filter((x) => !x.pessoasIds && (x.participantes || []).length).forEach((x) => updateDoc(doc(db, "reunioes", x.id), { pessoasIds: x.participantes.map((p) => p.id) }).catch(() => {}));
    const rs = rs0.sort((a, b) => String(b.data + (b.hora || "")).localeCompare(a.data + (a.hora || "")));
    const abertos = rs.flatMap((r) => (r.combinados || []).map((cb) => ({ r, cb }))).filter((x) => !x.cb.feito && x.cb.texto).sort((a, b) => String(a.cb.prazo || "9999").localeCompare(b.cb.prazo || "9999"));
    const q = busca.toLowerCase();
    const vis = rs.filter((r) => (!fTipo || (r.tipo || "Reunião") === fTipo) && (!q || [r.tema, r.topicos, r.convocadoPor, r.conversado, r.outros, ...(r.participantes || []).map((p) => p.nome), ...(r.combinados || []).map((x) => x.texto + " " + x.responsavel)].join(" ").toLowerCase().includes(q)));
    v.innerHTML = `<div class="barra"><h2>Reuniões e treinamentos</h2><button class="btn primary" id="rnNova">+ Abrir reunião ou treinamento</button><select id="rnTipoF"><option value="">Reuniões e treinamentos</option><option ${fTipo === "Reunião" ? "selected" : ""}>Reunião</option><option ${fTipo === "Treinamento" ? "selected" : ""}>Treinamento</option></select><input id="rnBusca" placeholder="Buscar por tema, pessoa ou assunto…" value="${esc(busca)}" style="min-width:240px"></div>
      <p class="muted small">🔒 Só Master e Gerente veem. Abra a reunião, anote (ou dite) o que foi conversado e o que ficou combinado — com <b>quem executa</b> e o <b>prazo</b>. Os combinados em aberto ficam sempre aqui em cima até serem marcados como feitos.</p>
      <div class="card"><h3 style="margin-top:0">📌 Combinados em aberto (${abertos.length})</h3>
      ${abertos.length ? `<div class="tabela-wrap"><table><thead><tr><th>O que foi combinado</th><th>Quem</th><th>Prazo</th><th>Reunião</th><th></th></tr></thead><tbody>${abertos.map(({ r, cb }) => `<tr><td>${esc(cb.texto)}</td><td>${esc(cb.responsavel || "—")}</td><td>${tagPrazo(cb)}</td><td class="small">${esc(br(r.data))} · ${esc(r.tema)}</td><td><button class="btn small primary" data-feito="${r.id}|${cb.id}">✔ Feito</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nenhum combinado pendente. 🎉</p>`}</div>
      <h3>Reuniões registradas (${vis.length})</h3>
      ${vis.map((r) => { const cbs = r.combinados || [], pend = cbs.filter((x) => !x.feito).length; return `<div class="card" style="margin:8px 0;border-left:5px solid #2f6fd0">
        <div><b>${esc(br(r.data))}${r.hora ? " às " + esc(r.hora) : ""}${r.horaFim ? " – " + esc(r.horaFim) : ""}</b> · <b>${esc(r.tema)}</b>${r.local ? ` <span class="tag neutro">📍 ${esc(r.local)}</span>` : ""}${ehTreino(r) ? ` <span class="tag ok">🎓 Treinamento${r.treinoGrupo ? (r.ciclo ? " · reciclagem " + r.ciclo : " · 1ª vez") : ""}</span>` : ""}${r.cada ? ` <span class="tag neutro">🔁 a cada ${r.cada} mês(es)${r.sempre ? " · sempre" : ""}</span>` : ""}${futura(r) ? ` <span class="tag alerta">📅 Agendada</span>` : ""}${cbs.length ? ` <span class="tag ${pend ? "alerta" : "ok"}">${pend ? pend + " combinado(s) em aberto" : "tudo cumprido"}</span>` : ""}</div>
        <div class="small muted">${r.convocadoPor ? "Convocada por <b>" + esc(r.convocadoPor) + "</b> · " : ""}Envolvidos: ${esc(nomes(r))}</div>${presTxt(r) ? `<div class="small muted">Presença: ${esc(presTxt(r))}</div>` : ""}
        <div id="rn-${r.id}" class="hidden">${(r.topicos || "").trim() ? `<p style="white-space:pre-wrap;margin:8px 0"><b>Subtemas / tópicos</b><br>${esc(r.topicos)}</p>` : ""}${r.conversado ? `<p style="white-space:pre-wrap;margin:8px 0"><b>O que foi conversado</b><br>${esc(r.conversado)}</p>` : ""}
          ${cbs.length ? `<table style="width:100%"><thead><tr><th>Combinado</th><th>Quem executa</th><th>Prazo</th></tr></thead><tbody>${cbs.map((cb) => `<tr><td>${esc(cb.texto)}</td><td>${esc(cb.responsavel || "—")}</td><td>${tagPrazo(cb)}</td></tr>`).join("")}</tbody></table>` : ""}
          <div class="muted small" style="margin-top:6px">Registrada por ${esc(r.criadoPor || "")}</div></div>
        <div class="acoes-linha"><button class="btn small" data-ver="${r.id}">Ver / ocultar detalhes</button><button class="btn small" data-e="${r.id}">Editar</button><button class="btn small" data-w="${r.id}">📲 Avisar no WhatsApp</button><button class="btn small" data-p="${r.id}">🖨 Ata</button><button class="btn small" data-c="${r.id}">📋 Copiar resumo</button><button class="btn small danger" data-x="${r.id}">Excluir</button></div></div>`; }).join("") || `<p class="muted">Nenhuma reunião ainda. Clique em “+ Abrir reunião”.</p>`}`;
    $("#rnNova").onclick = () => form(null);
    $("#rnTipoF").onchange = (e) => { fTipo = e.target.value; tela(v); };
    $("#rnBusca").onchange = (e) => { busca = e.target.value; tela(v); };
    v.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.feito) { const [rid, cid] = b.dataset.feito.split("|"), r = rs.find((x) => x.id === rid); await updateDoc(doc(db, "reunioes", rid), { combinados: (r.combinados || []).map((x) => (x.id === cid ? { ...x, feito: true, feitoEm: hoje(), feitoPor: eu().nome } : x)) }); toast("Marcado como feito."); return tela(v); }
      const r = rs.find((x) => x.id === (b.dataset.ver || b.dataset.e || b.dataset.p || b.dataset.c || b.dataset.x || b.dataset.w)); if (!r) return;
      if (b.dataset.ver) return $("#rn-" + r.id).classList.toggle("hidden");
      if (b.dataset.e) return form(r);
      if (b.dataset.p) return ata(r);
      if (b.dataset.w) { const us = await lista("users"), tel = (id) => us.find((u) => u.id === id)?.whatsapp || "";
        return abrirModal("📲 Avisar no WhatsApp", `<p class="small muted">Cada botão abre o WhatsApp já com o convite escrito. O envio é por você (um clique por pessoa). O número é cadastrado em <b>Usuários e acessos → 📱</b>.</p>${(r.participantes || []).map((p) => `<div class="barra" style="margin:4px 0"><span style="flex:1">${esc(p.nome)}${(r.presenca || {})[p.id] ? ` <span class="tag neutro">${esc(r.presenca[p.id])}</span>` : ""}</span>${tel(p.id) ? `<a class="btn small primary" target="_blank" href="${wa(tel(p.id), convite(r, p.nome))}">WhatsApp</a>` : `<span class="small erro">sem número</span>`}</div>`).join("") || "<p>Nenhuma pessoa marcada.</p>"}<button type="button" class="btn small" id="rnCpC">📋 Copiar convite</button>`, async () => {}, "Fechar");
        $("#rnCpC").onclick = async () => { try { await navigator.clipboard.writeText(convite(r, "pessoal")); toast("Convite copiado."); } catch (er) { prompt("Copie:", convite(r, "pessoal")); } }; return; }
      if (b.dataset.c) { try { await navigator.clipboard.writeText(resumo(r)); toast("Resumo copiado. É só colar no WhatsApp."); } catch (err) { prompt("Copie o resumo:", resumo(r)); } return; }
      if (b.dataset.x && confirm("Excluir esta reunião e seus combinados?")) { for (const id of r.agendaIds || []) { try { await deleteDoc(doc(db, "timeAtividades", id)); } catch (er) {} } await deleteDoc(doc(db, "reunioes", r.id)); tela(v); } };
  }

  const resumo = (r) => `*Reunião — ${r.tema}*\n${br(r.data)}${r.hora ? " às " + r.hora : ""}\nLocal: ${r.local || PADRAO_LOCAL}${r.convocadoPor ? " · Convocada por " + r.convocadoPor : ""}\nEnvolvidos: ${nomes(r)}${presTxt(r) ? "\nPresença: " + presTxt(r) : ""}\n\n${(r.topicos || "").trim() ? "*Tópicos*\n" + r.topicos.trim() + "\n\n" : ""}${r.conversado ? "*O que foi conversado*\n" + r.conversado + "\n\n" : ""}${(r.combinados || []).length ? "*Combinados*\n" + r.combinados.map((x, i) => `${i + 1}. ${x.texto} — ${x.responsavel || "a definir"}${x.prazo ? " — até " + br(x.prazo) : ""}`).join("\n") : ""}`;

  function ata(r) {
    docImpressao(`<div class="cab"><b>${esc(CLINICA_NOME)}</b></div><h1>Ata de reunião</h1>
      <p><b>Tema:</b> ${esc(r.tema)}<br><b>Data:</b> ${esc(br(r.data))}${r.hora ? " · <b>Hora:</b> " + esc(r.hora) + (r.horaFim ? " às " + esc(r.horaFim) : "") : ""}${r.local ? " · <b>Local:</b> " + esc(r.local) : ""}</p>
      <p><b>Convocada por:</b> ${esc(r.convocadoPor || "—")}<br><b>Pessoas envolvidas:</b> ${esc(nomes(r))}</p>${(r.topicos || "").trim() ? `<h3>Subtemas / tópicos</h3><p style="white-space:pre-wrap">${esc(r.topicos)}</p>` : ""}<h3>Presença</h3><table style="width:100%;border-collapse:collapse" border="1" cellpadding="4"><tr><th align="left">Nome</th><th>Presente</th><th>Ausente</th></tr>${(r.participantes || []).map((p) => `<tr><td>${esc(p.nome)}</td><td align="center">${(r.presenca || {})[p.id] === "presente" ? "✔" : ""}</td><td align="center">${(r.presenca || {})[p.id] === "ausente" ? "✔" : ""}</td></tr>`).join("")}</table>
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
    abrirModal(r ? "Editar reunião / treinamento" : "Abrir reunião ou treinamento", `
      <div class="duas"><label>Data<input type="date" name="data" required value="${esc(r?.data || hoje())}"></label><label>Hora de início<input type="time" name="hora" required value="${esc(r?.hora || new Date().toTimeString().slice(0, 5))}"></label></div>
      <div class="duas"><label>Hora do fim (opcional)<input type="time" name="horaFim" value="${esc(r?.horaFim || "")}"></label><label>Local<input name="local" value="${esc(r?.local ?? PADRAO_LOCAL)}" placeholder="ex.: VetPlus Especialidades, online"></label></div>
      <label>O que é?<select name="tipo" id="rnTipo"><option value="Reunião" ${(r?.tipo || "Reunião") === "Reunião" ? "selected" : ""}>Reunião (pontual: explicar uma situação e o que vamos fazer)</option><option value="Treinamento" ${r?.tipo === "Treinamento" ? "selected" : ""}>Treinamento (pode ter reciclagens)</option></select></label>
      <div id="rnReciclaBox" class="card hidden" style="padding:8px">${r?.treinoGrupo && r?.ciclo ? `<b>🔁 Reciclagem nº ${r.ciclo}</b> deste treinamento. Registre aqui o que aconteceu e quem esteve presente.` : r ? `<b>🔁 Reciclagens:</b> já definidas ao abrir este treinamento.${r.cada ? " A cada " + r.cada + " mês(es)." : ""}` : `<label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="recicla"> 🔁 Este treinamento terá reciclagem</label><div class="duas"><label>Repetir a cada (meses)<input type="number" name="cada" min="1" max="24" value="3"></label><label>Quantas reciclagens agendar agora<input type="number" name="vezes" min="1" max="12" value="3"></label></div><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="sempre"> Continuar para sempre (ao registrar uma reciclagem, o sistema cria a próxima)</label><p class="small muted" style="margin:2px 0">Cada reciclagem vira uma nota própria: depois é só abrir, escrever o que aconteceu e marcar quem veio e quem faltou.</p>`}</div>
      <label>Tema principal<input name="tema" required value="${esc(r?.tema || "")}" placeholder="ex.: Rotina do internamento"></label>
      <label>Quem convocou a reunião<select name="convocadoPor">${[...new Set([r?.convocadoPor, eu().nome, ...pes.map((p) => p.nome)].filter(Boolean))].map((n) => `<option ${n === (r?.convocadoPor || eu().nome) ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <label>Subtemas / tópicos que serão discutidos (um por linha)<textarea name="topicos" class="ditavel" rows="3" placeholder="ex.:\nEscala de fim de semana\nLimpeza do internamento">${esc(r?.topicos || "")}</textarea></label>
      <h4 style="margin:8px 0 4px">Pessoas envolvidas (convidadas)</h4>
      <div id="rnPart" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:2px 10px">${pes.map((p) => `<label style="flex-direction:row;gap:6px;align-items:center"><input type="checkbox" value="${esc(p.id)}" data-nome="${esc(p.nome)}" ${marcados.has(p.id) ? "checked" : ""}> ${esc(p.nome)}</label>`).join("")}</div>
      <div id="rnPres"></div>
      <label>Outros participantes (não cadastrados)<input name="outros" value="${esc(r?.outros || "")}" placeholder="ex.: representante do fornecedor"></label>
      <label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="naAgenda" ${r?.agendaIds?.length || !r ? "checked" : ""}> 📅 Colocar na agenda de cada pessoa envolvida (data e hora acima)</label>
      <p class="small muted" style="margin:2px 0">O aviso por WhatsApp é pelo botão <b>📲 Avisar no WhatsApp</b> na reunião salva.</p>
      <h4 style="margin:10px 0 4px">O que foi conversado?</h4>
      <div class="barra" style="margin:0 0 4px">${SR ? `<button type="button" class="btn primary" id="rnMic">🎤 Ditar (falar e escrever)</button><button type="button" class="btn small" id="rnLinha">↵ Novo tópico</button><span class="small muted" id="rnEst"></span>` : `<span class="small muted">Seu navegador não tem ditado por voz. Use o Google Chrome (celular ou computador) para ditar.</span>`}</div>
      <textarea name="conversado" id="rnTexto" class="ditavel" rows="8" placeholder="Escreva ou dite aqui o que foi conversado…">${esc(r?.conversado || "")}</textarea>
      <div class="small muted" id="rnInt" style="min-height:18px;font-style:italic"></div>
      <h4 style="margin:10px 0 4px">Surgiu alguma atividade com prazo? O que é, quem executa e até quando (pode ser mais de uma)</h4>
      <datalist id="rnPes"><option value="Todos">${pes.map((p) => `<option value="${esc(p.nome)}">`).join("")}</datalist>
      <div id="rnCmbs">${(r?.combinados || []).map((cb) => linhaCmb(cb, pes)).join("")}</div>
      <button type="button" class="btn" id="rnAddCmb">+ Adicionar atividade com prazo</button>
      <p class="small muted">Dica: clique dentro de um combinado e use o botão 🎤 — a fala vai para o campo onde você clicou por último.</p>`,
    async (f, form) => {
      pararDitado();
      const part = [...form.querySelectorAll("#rnPart input:checked")].map((i) => ({ id: i.value, nome: i.dataset.nome }));
      const cmbs = [...form.querySelectorAll(".cmb")].map((el) => ({ id: el.dataset.id, texto: el.querySelector(".cmbT").value.trim(), responsavel: el.querySelector(".cmbR").value.trim(), prazo: el.querySelector(".cmbP").value, feito: !!el.dataset.feito, feitoEm: el.dataset.feitoem || "" })).filter((x) => x.texto);
      if (!part.length && !f.outros.trim()) throw new Error("Marque quem participou.");
      const presenca = {}; form.querySelectorAll("#rnPres select").forEach((s) => { if (s.value) presenca[s.dataset.id] = s.value; });
      const d = { data: f.data, hora: f.hora, horaFim: f.horaFim, local: f.local.trim(), tema: f.tema.trim(), convocadoPor: f.convocadoPor, topicos: f.topicos.trim(), participantes: part, pessoasIds: part.map((p) => p.id), presenca, outros: f.outros.trim(), conversado: f.conversado.trim(), combinados: cmbs };
      d.tipo = f.tipo || "Reunião";
      const agendar = async (rid0, dd) => { const ids0 = []; if (f.naAgenda) for (const p of part) { try { const x = await addDoc(collection(db, "timeAtividades"), { pessoaId: p.id, pessoaNome: p.nome, titulo: (dd.tipo === "Treinamento" ? "Treinamento: " : "Reunião: ") + dd.tema, horaIni: dd.hora, horaFim: dd.horaFim || "", dias: [], data: dd.data, obs: "📍 " + (dd.local || PADRAO_LOCAL) + " · convocada por " + (dd.convocadoPor || ""), ativo: true, reuniaoId: rid0, criadoPor: eu().nome, criadoEm: serverTimestamp() }); ids0.push(x.id); } catch (e) { toast("Não consegui colocar na agenda de " + p.nome); } } await updateDoc(doc(db, "reunioes", rid0), { agendaIds: ids0 }); };
      const filho = async (grupo, k, cada, sempre, base) => { const dd = { ...d, data: addMeses(base, k * cada), presenca: {}, conversado: "", combinados: [], treinoGrupo: grupo, ciclo: k, cada, sempre: !!sempre, reciclagem: true }; const x = await addDoc(collection(db, "reunioes"), { ...dd, criadoPor: eu().nome, criadoUid: eu().uid, criadoEm: serverTimestamp() }); await agendar(x.id, dd); return x.id; };
      let rid = r?.id;
      if (r) await updateDoc(doc(db, "reunioes", r.id), { ...d, editadoPor: eu().nome, editadoEm: serverTimestamp() });
      else rid = (await addDoc(collection(db, "reunioes"), { ...d, ...(d.tipo === "Treinamento" && f.recicla ? { treinoGrupo: "", ciclo: 0, cada: Number(f.cada) || 3, sempre: !!f.sempre } : {}), criadoPor: eu().nome, criadoUid: eu().uid, criadoEm: serverTimestamp() })).id;
      for (const id of r?.agendaIds || []) { try { await deleteDoc(doc(db, "timeAtividades", id)); } catch (e) {} }
      await agendar(rid, d);
      if (!r && d.tipo === "Treinamento" && f.recicla) { const cada = Number(f.cada) || 3, vezes = Math.min(12, Math.max(1, Number(f.vezes) || 1)); await updateDoc(doc(db, "reunioes", rid), { treinoGrupo: rid }); for (let k = 1; k <= vezes; k++) await filho(rid, k, cada, f.sempre, d.data); }
      // "para sempre": ao registrar uma reciclagem (texto escrito), garante a próxima
      if (r && r.treinoGrupo && r.sempre && d.conversado) { const irm = (await lista("reunioes")).filter((x) => x.treinoGrupo === r.treinoGrupo), maior = Math.max(...irm.map((x) => x.ciclo || 0)); if ((r.ciclo || 0) >= maior) await filho(r.treinoGrupo, (r.ciclo || 0) + 1, r.cada || 3, true, irm.find((x) => !x.ciclo)?.data || r.data); }
      toast("Reunião salva.");
    }, "Salvar reunião");
    $("#modal .modal-card").style.width = "min(820px,100%)";
    const corpo = $("#modalCorpo"); let alvo = $("#rnTexto");
    corpo.addEventListener("focusin", (e) => { if (e.target.classList?.contains("ditavel")) alvo = e.target; });
    const caixaRec = () => $("#rnReciclaBox").classList.toggle("hidden", $("#rnTipo").value !== "Treinamento"); $("#rnTipo").onchange = caixaRec; caixaRec();
    const pintaPres = () => { const marc = [...corpo.querySelectorAll("#rnPart input:checked")], atual = {}; corpo.querySelectorAll("#rnPres select").forEach((s) => (atual[s.dataset.id] = s.value));
      $("#rnPres").innerHTML = marc.length ? `<h4 style="margin:10px 0 4px">Presença (marque depois da reunião)</h4>${marc.map((i) => { const v0 = atual[i.value] ?? (r?.presenca || {})[i.value] ?? ""; return `<div class="barra" style="margin:2px 0"><span style="flex:1">${esc(i.dataset.nome)}</span><select data-id="${esc(i.value)}"><option value="" ${v0 === "" ? "selected" : ""}>— ainda não</option><option value="presente" ${v0 === "presente" ? "selected" : ""}>✔ Presente</option><option value="ausente" ${v0 === "ausente" ? "selected" : ""}>✖ Ausente</option></select></div>`; }).join("")}` : ""; };
    corpo.querySelector("#rnPart").addEventListener("change", pintaPres); pintaPres();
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
