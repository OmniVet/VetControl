// Agenda de consultas (Agenda Geral - CRM): semana com os dias, cada atendimento no seu dia,
// separado por profissional ou por sala. Coleção `agendaAtend`. Não envia nada sozinho.
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const STATUS = ["Agendado", "Confirmado", "Atendido", "Faltou", "Cancelado"];
const COR = { Bloqueio: "#6b7280", Agendado: "#1565c0", Confirmado: "#1b7a43", Atendido: "#6b7280", Faltou: "#b45309", Cancelado: "#b42318" };
// Sugestões de salas (podem ser trocadas digitando outro nome; o sistema também lembra as já usadas)
const SALAS_SUG = ["Consultório 1", "Consultório 2", "Consultório 3", "Sala de coleta", "Sala de imagem", "Internamento"];
// Duração padrão (min) de cada serviço — confirmada pela clínica; ao escolher o serviço a duração é preenchida (pode trocar)
const DURACOES = { "Clínico geral": 60, "Retorno clínico": 30, "Protocolo vacinal": 30, "Periodontal": 30, "Castração": 40, "Pré-operatória": 40, "Oncologia": 60, "Geriatria": 40, "Retorno de especialista": 30, "Retorno oncológico": 30, "Microchip": 10, "Raio-X": 15, "Ultrassom": 30 };
const TIPOS_ATEND = ["Consulta clínica", "Consulta dermatológica", "Consulta oncológica", "Otoscopia", "Consulta oftalmológica", "Consulta nutrológica", "Consulta endocrinológica", "Consulta ortopédica", "Consulta cardiológica", "Oncologia", "Geriatria", "Ultrassom", "Raio-X"];
const ESPEC = ["Clínico geral", "Cirurgia", "Oncologia", "Geriatria", "Dermatologia", "Oftalmologia", "Nutrologia", "Endocrinologia", "Ortopedia", "Cardiologia", "Ultrassom", "Raio-X", "Outra"];
const RACAS_FOCINHEIRA = ["pit bull", "pitbull", "american staffordshire", "staffordshire bull terrier", "american bully", "rottweiler", "fila", "dogo argentino", "cane corso", "doberman"];
// Alertas do paciente (regras confirmadas pela clínica): cão → focinheira; gato → caixa de transporte
export function alertasPet(p) {
  if (!p) return [];
  const raca = String(p.raca || "").toLowerCase(), esp = String(p.especie || "").toLowerCase(), peso = parseFloat(String(p.peso || "").replace(",", ".")) || 0, t = p.temperamento || "";
  if (esp.startsWith("fel")) return ["🐱 Caixa de transporte com manta." + (t === "Arisco / reativo" ? " Arisco/reativo: pode precisar de sedação, senão não atende." : "")];
  if (!esp.startsWith("can")) return [];
  const motivos = [];
  if (t === "Arisco / reativo" || t === "Não gosta de outros animais") motivos.push(t.toLowerCase());
  if (peso > 10) motivos.push("mais de 10 kg");
  if (RACAS_FOCINHEIRA.some((x) => raca.includes(x))) motivos.push("raça de risco");
  const out = []; if (motivos.length) out.push(`🦮 Focinheira OBRIGATÓRIA (${motivos.join(", ")}).`); else if (t === "Muito medroso") out.push("🦮 Focinheira recomendada (muito medroso).");
  return out;
}
const TIPOS = ["Atendimento", "Bloqueio de horário", "Feriado"];
const SALA_PROF = { "Consultório 1": "Dr. Hernani Bezerra" };

export function iniciarAgendaAtend(c) {
  const { db, fb, $, esc, toast, abrirModal, hoje, eu, carregarPets, carregarProfissionais, ponte } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp } = fb;
  const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const somaDias = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  const segunda = (s) => { const d = new Date(s + "T12:00:00"); return somaDias(s, -((d.getDay() + 6) % 7)); };
  const br = (s) => s.split("-").reverse().slice(0, 2).join("/");
  const min = (h) => { const [a, b] = (h || "0:0").split(":").map(Number); return a * 60 + b; };
  const fim = (a) => { const t = min(a.hora) + Number(a.dur || 30); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

  let ini = segunda(hoje()), por = "profissional", filtro = "", diaSel = "";

  async function carregar(de, ate) {
    const s = await getDocs(query(collection(db, "agendaAtend"), where("data", ">=", de), where("data", "<=", ate)));
    return s.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function modal(a, pets, profs, usados, dataIni) {
    const novo = !a.id; a = { data: dataIni || hoje(), hora: "08:00", dur: 30, status: "Agendado", ...a };
    const dl = (id, arr) => `<datalist id="${id}">${[...new Set(arr.filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt")).map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`;
    abrirModal(novo ? "Novo agendamento" : "Editar agendamento", `
      <label>Tipo<select name="tipo">${TIPOS.map((t) => `<option ${t === (a.tipo || "Atendimento") ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="duas"><label>Data<input type="date" name="data" value="${a.data}" required></label><label>Hora<input type="time" name="hora" value="${a.hora}" required></label></div>
      <div class="duas"><label>Duração (minutos)<input type="number" name="dur" min="10" step="5" value="${a.dur}"></label>
        <label>Situação<select name="status">${STATUS.map((s) => `<option ${s === a.status ? "selected" : ""}>${s}</option>`).join("")}</select></label></div>
      <div class="duas"><label>Profissional<input name="profissional" list="dlProf" value="${esc(a.profissional || "")}" placeholder="Quem vai atender"></label>
        <label>Sala<input name="sala" list="dlSala" value="${esc(a.sala || "")}" placeholder="Onde será"></label></div>
      <label>Paciente (digite o nome do pet; se já estiver cadastrado, escolha na lista)<input name="pet" id="agPet" list="dlPet" value="${esc(a.pet || "")}" autocomplete="off"></label>
      <div class="duas"><label>Tutor<input name="tutor" id="agTutor" value="${esc(a.tutor || "")}"></label><label>Telefone<input name="telefone" id="agTel" value="${esc(a.telefone || "")}"></label></div>
      <label>Procedimento / motivo (bloqueio/feriado: escreva o motivo)<input name="procedimento" id="agProc" list="dlServ" value="${esc(a.procedimento || "")}" placeholder="Ex.: consulta, ultrassom, retorno"></label>
      <label>Observações<textarea name="obs" rows="2">${esc(a.obs || "")}</textarea></label>
      ${novo ? "" : `<button type="button" class="btn" id="agDel" style="color:#b42318">🗑 Apagar este agendamento</button>`}
      <datalist id="dlServ">${Object.keys(DURACOES).map((s) => `<option value="${s}">`).join("")}</datalist>${dl("dlProf", [...profs.map((p) => p.nome), ...usados.prof])}${dl("dlSala", [...SALAS_SUG, ...usados.sala])}
      <div id="agAlerta" class="small" style="color:#b42318;font-weight:600"></div>
      <datalist id="dlPet">${pets.map((p) => `<option value="${esc(p.nome)} — ${esc(p.tutorNome || "")}">`).join("")}</datalist>`,
      async (f) => {
        const pet = (pets.find((p) => `${p.nome} — ${p.tutorNome || ""}` === f.pet)?.nome) || f.pet.split(" — ")[0];
        if ((f.tipo || "Atendimento") === "Atendimento" && (!f.pet?.trim() || !f.profissional?.trim())) throw new Error("Atendimento precisa de paciente e profissional.");
        if (f.tipo === "Feriado") { f.sala = ""; f.pet = f.pet || "—"; }
        const d = { tipo: f.tipo || "Atendimento", data: f.data, hora: f.hora, dur: Number(f.dur) || 30, status: f.status, profissional: f.profissional.trim(), sala: (f.sala || "").trim(), pet: (pet || (f.tipo !== "Atendimento" ? "—" : "")).trim(), tutor: (f.tutor || "").trim(), telefone: (f.telefone || "").trim(), procedimento: (f.procedimento || "").trim(), obs: (f.obs || "").trim() };
        if (d.status !== "Cancelado") {
          const dia = await carregar(d.data, d.data), ini1 = min(d.hora), fim1 = ini1 + d.dur;
          const choque = dia.find((x) => x.id !== a.id && x.status !== "Cancelado" && min(x.hora) < fim1 && min(x.hora) + Number(x.dur || 30) > ini1 && ((d.profissional && x.profissional === d.profissional) || (d.sala && x.sala === d.sala)));
          if (choque && !confirm(`Atenção: ${choque.profissional === d.profissional ? "o(a) profissional " + d.profissional : "a sala " + d.sala} já tem ${choque.pet} às ${choque.hora} (até ${fim(choque)}). Agendar mesmo assim?`)) throw new Error("Agendamento não salvo: horário em conflito.");
        }
        novo ? await addDoc(collection(db, "agendaAtend"), { ...d, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }) : await updateDoc(doc(db, "agendaAtend", a.id), { ...d, editadoPor: eu()?.nome || "" });
      });
    const pr = $("#agProc"); if (pr) pr.onchange = () => { const d1 = DURACOES[pr.value]; if (d1) document.querySelector("[name=dur]").value = d1; };
    const mostraAlerta = () => { const p = pets.find((x) => `${x.nome} — ${x.tutorNome || ""}` === $("#agPet")?.value) || pets.find((x) => x.nome === $("#agPet")?.value); const el = $("#agAlerta"); if (el) el.innerHTML = alertasPet(p).map(esc).join("<br>"); };
    if ($("#agPet")) { $("#agPet").addEventListener("input", mostraAlerta); mostraAlerta(); }
    const sel = $("#agPet"); if (sel) sel.onchange = () => { const p = pets.find((x) => `${x.nome} — ${x.tutorNome || ""}` === sel.value); if (p) { $("#agTutor").value = p.tutorNome || ""; $("#agTel").value = p.whatsapp || p.telefone || ""; } };
    if (!novo) $("#agDel").onclick = async () => { if (!confirm("Apagar este agendamento?")) return; await deleteDoc(doc(db, "agendaAtend", a.id)); $("#modal").classList.add("hidden"); c.render(); };
  }

  async function tela(v) {
    const de = ini, ate = somaDias(ini, 6);
    v.innerHTML = `<p class="muted">Carregando agenda…</p>`;
    const [lista, pets, profs, ped] = await Promise.all([carregar(de, ate), carregarPets().catch(() => []), carregarProfissionais().catch(() => []), Promise.race([ponte ? ponte().pendentes() : [], new Promise((r) => setTimeout(() => r([]), 7000))]).catch(() => [])]);
    const pedHor = ped.filter((p) => p.horario?.data), pedSem = ped.filter((p) => !p.horario?.data);
    const cardPed = (p) => { const t = p.tutor || {}, h = p.horario, pets2 = (p.pacientes || []).map((x) => x.nome).filter(Boolean).join(" + ") || "?";
      return `<div class="ag-item ag-ped" style="border:2px dashed #d97706;background:#fff7e6;cursor:default"><b>${h ? h.inicio + "–" + fim({ hora: h.inicio, dur: h.duracao }) : "Pedido de sala"}</b> ⏳ <b>Pedido do site</b><div>${esc(pets2)} · ${esc(t.nome || "")}</div><div class="small">${esc(ponte().servico(p))}${h ? " · " + esc(ponte().salaNome(p)) : ""}</div>${h?.data === hoje() ? `<div class="small" style="color:#b42318"><b>HOJE: confirme com a recepção antes.</b></div>` : ""}<div class="acoes-linha" style="margin-top:4px"><button class="btn primary small" data-pconf="${p.id}">✅ Aprovar / ajustar</button> <button class="btn small" data-prec="${p.id}">✖ Recusar</button></div></div>`; };
    const ligaPed = () => { v.querySelectorAll("[data-pconf]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ponte().confirmar(ped.find((x) => x.id === b.dataset.pconf)); })); v.querySelectorAll("[data-prec]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ponte().recusar(ped.find((x) => x.id === b.dataset.prec)); })); };
    const faixaPed = ped.length ? `<div class="aviso" style="margin:8px 0">⏳ <b>${ped.length} pedido(s) do site aguardando você.</b> Eles aparecem em amarelo, no dia e horário que o cliente escolheu.${pedSem.length ? `<div style="margin-top:6px">${pedSem.map(cardPed).join("")}</div>` : ""}</div>` : "";
    const usados = { prof: lista.map((x) => x.profissional), sala: lista.map((x) => x.sala) };
    const chave = (x) => (por === "sala" ? x.sala || "Sem sala" : x.profissional || "Sem profissional");
    const opcoes = [...new Set([...lista.map(chave), ...(por === "sala" ? SALAS_SUG : profs.map((p) => p.nome))])].sort((a, b) => a.localeCompare(b, "pt"));
    const vis = lista.filter((x) => !filtro || chave(x) === filtro);
    const h = hoje();
    if (diaSel) {
      const dd = lista.filter((x) => x.data === diaSel).sort((x, y) => min(x.hora) - min(y.hora)), nd = DIAS[new Date(diaSel + "T12:00:00").getDay()];
      const abre = (sala, data) => modal({ sala, profissional: SALA_PROF[sala] || "" }, pets, profs, usados, data);
      v.innerHTML = `<div class="barra"><h2>${nd}, ${diaSel.split("-").reverse().join("/")}</h2><span><button class="btn" id="agVolta">← Voltar à semana</button> <button class="btn" id="agDAnt">◀ Dia anterior</button> <button class="btn" id="agDProx">Dia seguinte ▶</button></span></div>${faixaPed}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">${SALAS_SUG.map((s) => { const L = dd.filter((x) => (x.sala || "") === s);
          return `<div class="ag-dia"><div class="ag-dia-tit"><b>${s}</b>${SALA_PROF[s] ? `<span>${SALA_PROF[s]}</span>` : `<span>${L.filter((x) => x.status !== "Cancelado").length} atend.</span>`}<button class="ag-mais" data-sala="${esc(s)}" title="Novo atendimento nesta sala">＋</button></div>
          ${pedHor.filter((p) => p.horario.data === diaSel && ponte().salaNome(p) === s).map(cardPed).join("")}
          ${L.map((x) => `<div class="ag-item" data-id="${x.id}" style="border-left-color:${x.tipo && x.tipo !== "Atendimento" ? "#6b7280;background:#f1f1f1" : (COR[x.status] || "#1565c0")}"><b>${x.hora}–${fim(x)}</b> ${x.tipo === "Feriado" ? "🎌 Feriado" : x.tipo === "Bloqueio de horário" ? "⛔ Bloqueado" : esc(x.pet)}${x.tutor ? `<div class="small muted">${esc(x.tutor)}</div>` : ""}<div class="small">${esc(x.procedimento || "")}${x.profissional ? " · " + esc(x.profissional) : ""}</div><span class="ag-st" style="background:${COR[x.status] || "#1565c0"}">${x.status}</span></div>`).join("") || `<div class="muted small" style="padding:10px 4px">Livre</div>`}</div>`; }).join("")}</div>
        ${dd.filter((x) => !SALAS_SUG.includes(x.sala || "")).length ? `<h4>Sem sala / outra sala</h4>${dd.filter((x) => !SALAS_SUG.includes(x.sala || "")).map((x) => `<div class="ag-item" data-id="${x.id}"><b>${x.hora}</b> ${esc(x.pet)} · ${esc(x.procedimento || "")} · ${esc(x.sala || "sem sala")}</div>`).join("")}` : ""}`;
      $("#agVolta").onclick = () => { diaSel = ""; tela(v); }; $("#agDAnt").onclick = () => { diaSel = somaDias(diaSel, -1); ini = segunda(diaSel); tela(v); }; $("#agDProx").onclick = () => { diaSel = somaDias(diaSel, 1); ini = segunda(diaSel); tela(v); };
      v.querySelectorAll("[data-sala]").forEach((b) => (b.onclick = () => abre(b.dataset.sala, diaSel)));
      ligaPed();
      v.querySelectorAll(".ag-item[data-id]").forEach((b) => (b.onclick = () => modal(lista.find((x) => x.id === b.dataset.id), pets, profs, usados)));
      return;
    }
    const resumo = lista.filter((x) => x.status !== "Cancelado").length;
    v.innerHTML = `<div class="barra"><h2>Agenda de consultas</h2><span><button class="btn" id="agPonte" title="Ligar esta agenda ao site de marcação do cliente">📥 Pedidos do site</button> <button class="btn primary" id="agNovo">+ Novo agendamento</button></span></div>
      ${faixaPed}<div class="ag-topo"><div class="ag-nav"><button class="btn" id="agAnt">◀</button><b>Semana de ${br(de)} a ${br(ate)}</b><button class="btn" id="agProx">▶</button><button class="btn" id="agHoje">Hoje</button></div>
        <div class="ag-nav"><label style="flex-direction:row;gap:6px;align-items:center;margin:0">Separar por
          <select id="agPor"><option value="profissional" ${por === "profissional" ? "selected" : ""}>Profissional</option><option value="sala" ${por === "sala" ? "selected" : ""}>Sala</option></select></label>
          <select id="agFil"><option value="">${por === "sala" ? "Todas as salas" : "Todos os profissionais"}</option>${opcoes.map((o) => `<option ${o === filtro ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
          <span class="muted small">${resumo} atendimento(s) na semana</span></div></div>
      <div class="ag-semana">${Array.from({ length: 7 }, (_, i) => {
        const dia = somaDias(de, i), ags = vis.filter((x) => x.data === dia).sort((a, b) => min(a.hora) - min(b.hora));
        const grupos = [...new Set(ags.map(chave))], peds = pedHor.filter((p) => p.horario.data === dia);
        return `<div class="ag-dia ${dia === h ? "hoje" : ""}"><div class="ag-dia-tit"><b class="ag-abrir" data-abrir="${dia}" style="cursor:pointer;text-decoration:underline" title="Abrir a agenda deste dia">${DIAS[(i + 1) % 7]}</b><span>${br(dia)}</span><button class="ag-mais" data-dia="${dia}" title="Agendar neste dia">＋</button></div>
          ${peds.map(cardPed).join("")}${ags.length ? grupos.map((g) => `<div class="ag-grupo">${esc(g)}</div>${ags.filter((x) => chave(x) === g).map((x) => `<div class="ag-item" data-id="${x.id}" style="border-left-color:${COR[x.status] || "#1565c0"}${x.status === "Cancelado" ? ";opacity:.55" : ""}">
            <b>${x.hora}–${fim(x)}</b> ${x.tipo === "Feriado" ? "🎌 Feriado" : x.tipo === "Bloqueio de horário" ? "⛔ Bloqueado" : esc(x.pet)}${x.tutor ? `<div class="small muted">${esc(x.tutor)}</div>` : ""}
            <div class="small">${esc(x.procedimento || "")}${por === "sala" ? (x.profissional ? " · " + esc(x.profissional) : "") : (x.sala ? " · " + esc(x.sala) : "")}</div>
            <span class="ag-st" style="background:${COR[x.status] || "#1565c0"}">${x.status}</span></div>`).join("")}`).join("") : `<div class="muted small" style="padding:10px 4px">Sem atendimentos</div>`}</div>`;
      }).join("")}</div>`;
    v.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = () => { diaSel = b.dataset.abrir; tela(v); }));
    ligaPed();
    $("#agAnt").onclick = () => { ini = somaDias(ini, -7); tela(v); }; $("#agProx").onclick = () => { ini = somaDias(ini, 7); tela(v); }; $("#agHoje").onclick = () => { ini = segunda(hoje()); tela(v); };
    $("#agPor").onchange = (e) => { por = e.target.value; filtro = ""; tela(v); }; $("#agFil").onchange = (e) => { filtro = e.target.value; tela(v); };
    $("#agPonte").onclick = () => { location.hash = "#pedidos-site"; };
    $("#agNovo").onclick = () => modal({ profissional: por === "profissional" ? filtro : "", sala: por === "sala" ? filtro : "" }, pets, profs, usados);
    v.querySelectorAll(".ag-mais").forEach((b) => (b.onclick = () => modal({ profissional: por === "profissional" ? filtro : "", sala: por === "sala" ? filtro : "" }, pets, profs, usados, b.dataset.dia)));
    v.querySelectorAll(".ag-item[data-id]").forEach((b) => (b.onclick = () => modal(lista.find((x) => x.id === b.dataset.id), pets, profs, usados)));
  }
  // ---- Escala de profissionais: profissional → tipo de atendimento → dias → horários (várias faixas) → incluir mais atendimentos
  async function telaEscala(v) {
    const [s, profs] = await Promise.all([getDocs(collection(db, "escalaProf")), carregarProfissionais().catch(() => [])]);
    const todos = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const L = todos.filter((x) => !x.tipoApenas).sort((x, y) => (x.profissional || "").localeCompare(y.profissional || "", "pt") || (x.especialidade || "").localeCompare(y.especialidade || "", "pt"));
    const tipos = [...new Set([...TIPOS_ATEND, ...todos.map((x) => x.especialidade)].filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt"));
    const faixasDe = (x) => (x.faixas && x.faixas.length ? x.faixas : [{ ini: x.ini, fim: x.fim }]);
    const nomeDias = (ds) => (ds || []).slice().sort().map((d) => DIAS[d].slice(0, 3)).join(", ");
    const nomes = [...new Set([...profs.map((p) => p.nome), ...L.map((x) => x.profissional)])].filter(Boolean).sort((x, y) => x.localeCompare(y, "pt"));
    v.innerHTML = `<div class="barra"><h2>Escala de profissionais</h2><span><button class="btn" id="esTipo">+ Criar tipo de atendimento</button> <button class="btn primary" id="esNovo">+ Criar escala</button></span></div>
      <p class="muted small">Escolha o profissional, o tipo de atendimento, os dias e os horários disponíveis. Dá para incluir vários atendimentos do mesmo profissional (ex.: consulta dermatológica na segunda e otoscopia na quinta).</p>
      <p class="small"><b>Tipos de atendimento:</b> ${tipos.map((t) => `<span class="tag neutro">${esc(t)}</span>`).join(" ")}</p>
      ${nomes.map((n) => { const ls = L.filter((x) => x.profissional === n); return ls.length ? `<div class="card" style="padding:10px;margin:8px 0"><h3 style="margin:0 0 6px">👩‍⚕️ ${esc(n)}</h3><div class="tabela-wrap"><table><thead><tr><th>Atendimento</th><th>Dias</th><th>Horários</th><th>Período</th><th></th></tr></thead><tbody>${ls.map((x) => `<tr><td><b>${esc(x.especialidade)}</b> <span class="tag ${x.modalidade === "Plano de saúde" ? "alerta" : "neutro"}">${esc(x.modalidade || "Particular")}</span></td><td>${nomeDias(x.dias)}</td><td>${faixasDe(x).map((f) => `${esc(f.ini)}–${esc(f.fim)}`).join(" e ")}</td><td class="small">${x.de ? "de " + x.de.split("-").reverse().join("/") : "sempre"}${x.ate ? " até " + x.ate.split("-").reverse().join("/") : ""}</td><td class="acoes-linha"><button class="btn small" data-ed="${x.id}">✏</button><button class="btn small" data-del="${x.id}">🗑</button></td></tr>`).join("")}</tbody></table></div></div>` : ""; }).join("") || `<p class="muted">Nenhuma escala cadastrada.</p>`}`;
    const novoBloco = () => ({ tipo: "", modalidade: "Particular", dias: [], faixas: [{ ini: "08:00", fim: "12:00" }, { ini: "14:00", fim: "17:00" }], de: "", ate: "" });
    const form = (edit) => {
      let prof = edit ? edit.profissional : "";
      const B = [edit ? { id: edit.id, modalidade: edit.modalidade || "Particular", tipo: edit.especialidade, dias: edit.dias || [], faixas: faixasDe(edit).map((f) => ({ ...f })), de: edit.de || "", ate: edit.ate || "" } : novoBloco()];
      abrirModal(edit ? "Editar escala" : "Criar escala de profissional", `<label>Profissional<input id="esProf" list="dlEsProf" value="${esc(prof)}" placeholder="Escolha ou digite o nome" autocomplete="off"></label><datalist id="dlEsProf">${nomes.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
        <datalist id="dlEsTipo">${tipos.map((t) => `<option value="${esc(t)}">`).join("")}</datalist><div id="esBlocos"></div>${edit ? "" : `<button type="button" class="btn" id="esMais">➕ Incluir mais atendimentos</button>`}`,
      async () => {
        prof = $("#esProf").value.trim(); if (!prof) throw new Error("Escolha o profissional.");
        for (const [k, b] of B.entries()) { if (!b.tipo.trim()) throw new Error(`Atendimento ${k + 1}: escolha o tipo de atendimento.`); if (!b.dias.length) throw new Error(`Atendimento ${k + 1}: marque pelo menos um dia.`); if (!b.faixas.length || b.faixas.some((f) => !f.ini || !f.fim || f.fim <= f.ini)) throw new Error(`Atendimento ${k + 1}: confira os horários.`); }
        for (const b of B) { const d = { profissional: prof, especialidade: b.tipo.trim(), modalidade: b.modalidade || "Particular", dias: b.dias, faixas: b.faixas, ini: b.faixas[0].ini, fim: b.faixas[b.faixas.length - 1].fim, de: b.de || "", ate: b.ate || "" };
          b.id ? await updateDoc(doc(db, "escalaProf", b.id), d) : await addDoc(collection(db, "escalaProf"), { ...d, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); }
      }, "Salvar escala");
      const desenha = () => { $("#esBlocos").innerHTML = B.map((b, i) => `<div class="card" data-i="${i}" style="margin:8px 0;padding:10px;border-left:5px solid #2f6fd0">
          <div class="barra" style="margin:0 0 4px"><b>Atendimento ${i + 1}</b>${B.length > 1 ? `<button type="button" class="btn small danger" data-rm="${i}">Remover</button>` : ""}</div>
          <label>Tipo de atendimento<input data-k="tipo" list="dlEsTipo" value="${esc(b.tipo)}" placeholder="ex.: Consulta dermatológica, Otoscopia" autocomplete="off"></label>
          <label>Atendimento pelo<select data-k="modalidade">${["Particular", "Plano de saúde"].map((m) => `<option ${m === b.modalidade ? "selected" : ""}>${m}</option>`).join("")}</select></label>
          <div><b class="small">Dias da semana</b><div style="display:flex;gap:10px;flex-wrap:wrap;margin:4px 0">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label style="flex-direction:row;gap:4px;align-items:center"><input type="checkbox" data-d="${d}" ${b.dias.includes(d) ? "checked" : ""}> ${DIAS[d]}</label>`).join("")}</div></div>
          <b class="small">Horários disponíveis</b>${b.faixas.map((f, k) => `<div class="duas" data-f="${k}" style="align-items:end"><label>Das<input type="time" data-fk="ini" value="${f.ini}"></label><label>Até<input type="time" data-fk="fim" value="${f.fim}"></label>${b.faixas.length > 1 ? `<button type="button" class="btn small" data-rf="${k}">tirar</button>` : ""}</div>`).join("")}
          <button type="button" class="btn small" data-af="1">＋ outro horário</button>
          <div class="duas"><label>Vale a partir de (opcional)<input type="date" data-k="de" value="${esc(b.de)}"></label><label>Até (opcional, ex.: 4 meses)<input type="date" data-k="ate" value="${esc(b.ate)}"></label></div></div>`).join(""); };
      desenha();
      const corpo = $("#modalCorpo"), bl = (el) => B[Number(el.closest("[data-i]").dataset.i)];
      corpo.oninput = (e) => { const t = e.target, el = t.closest("[data-i]"); if (!el) return; const b = bl(t);
        if (t.dataset.k) b[t.dataset.k] = t.value; else if (t.dataset.fk) b.faixas[Number(t.closest("[data-f]").dataset.f)][t.dataset.fk] = t.value; };
      corpo.onchange = (e) => { const t = e.target; if (t.dataset.d === undefined) return; const b = bl(t), d = Number(t.dataset.d); b.dias = t.checked ? [...new Set([...b.dias, d])] : b.dias.filter((x) => x !== d); };
      corpo.onclick = (e) => { const t = e.target; if (t.id === "esMais") { B.push(novoBloco()); return desenha(); }
        const rm = t.closest("[data-rm]"); if (rm) { B.splice(Number(rm.dataset.rm), 1); return desenha(); }
        if (t.dataset?.af) { bl(t).faixas.push({ ini: "14:00", fim: "17:00" }); return desenha(); }
        const rf = t.closest("[data-rf]"); if (rf) { bl(rf).faixas.splice(Number(rf.dataset.rf), 1); desenha(); } };
    };
    $("#esNovo").onclick = () => form(null);
    $("#esTipo").onclick = () => abrirModal("Criar tipo de atendimento", `<label>Nome do atendimento<input name="nome" required placeholder="ex.: Otoscopia"></label><p class="muted small">Depois ele aparece na lista ao criar a escala de um profissional.</p>`,
      async (f) => { await addDoc(collection(db, "escalaProf"), { tipoApenas: true, especialidade: f.nome.trim(), criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }); }, "Criar");
    v.querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => form(L.find((x) => x.id === b.dataset.ed))));
    v.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { if (confirm("Apagar esta escala?")) { await deleteDoc(doc(db, "escalaProf", b.dataset.del)); c.render(); } }));
  }
  return { telas: { "agenda-atend": tela, "escala-prof": telaEscala } };
}
