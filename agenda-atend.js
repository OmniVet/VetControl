// Painel de Agenda de Atendimentos (Agenda Geral - CRM): semana com os dias, cada atendimento no seu dia,
// separado por profissional ou por sala. Coleção `agendaAtend`. Não envia nada sozinho.
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const STATUS = ["Agendado", "Confirmado", "Atendido", "Faltou", "Cancelado"];
const COR = { Agendado: "#1565c0", Confirmado: "#1b7a43", Atendido: "#6b7280", Faltou: "#b45309", Cancelado: "#b42318" };
// Sugestões de salas (podem ser trocadas digitando outro nome; o sistema também lembra as já usadas)
const SALAS_SUG = ["Consultório 1", "Consultório 2", "Ambulatório", "Centro cirúrgico", "Ultrassom", "Raio-X"];

export function iniciarAgendaAtend(c) {
  const { db, fb, $, esc, toast, abrirModal, hoje, eu, carregarPets, carregarProfissionais } = c;
  const { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp } = fb;
  const iso = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const somaDias = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  const segunda = (s) => { const d = new Date(s + "T12:00:00"); return somaDias(s, -((d.getDay() + 6) % 7)); };
  const br = (s) => s.split("-").reverse().slice(0, 2).join("/");
  const min = (h) => { const [a, b] = (h || "0:0").split(":").map(Number); return a * 60 + b; };
  const fim = (a) => { const t = min(a.hora) + Number(a.dur || 30); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

  let ini = segunda(hoje()), por = "profissional", filtro = "";

  async function carregar(de, ate) {
    const s = await getDocs(query(collection(db, "agendaAtend"), where("data", ">=", de), where("data", "<=", ate)));
    return s.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function modal(a, pets, profs, usados, dataIni) {
    const novo = !a.id; a = { data: dataIni || hoje(), hora: "08:00", dur: 30, status: "Agendado", ...a };
    const dl = (id, arr) => `<datalist id="${id}">${[...new Set(arr.filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt")).map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`;
    abrirModal(novo ? "Novo agendamento" : "Editar agendamento", `
      <div class="duas"><label>Data<input type="date" name="data" value="${a.data}" required></label><label>Hora<input type="time" name="hora" value="${a.hora}" required></label></div>
      <div class="duas"><label>Duração (minutos)<input type="number" name="dur" min="10" step="5" value="${a.dur}"></label>
        <label>Situação<select name="status">${STATUS.map((s) => `<option ${s === a.status ? "selected" : ""}>${s}</option>`).join("")}</select></label></div>
      <div class="duas"><label>Profissional<input name="profissional" list="dlProf" value="${esc(a.profissional || "")}" required placeholder="Quem vai atender"></label>
        <label>Sala<input name="sala" list="dlSala" value="${esc(a.sala || "")}" placeholder="Onde será"></label></div>
      <label>Paciente (digite o nome do pet; se já estiver cadastrado, escolha na lista)<input name="pet" id="agPet" list="dlPet" value="${esc(a.pet || "")}" required autocomplete="off"></label>
      <div class="duas"><label>Tutor<input name="tutor" id="agTutor" value="${esc(a.tutor || "")}"></label><label>Telefone<input name="telefone" id="agTel" value="${esc(a.telefone || "")}"></label></div>
      <label>Procedimento / motivo<input name="procedimento" value="${esc(a.procedimento || "")}" placeholder="Ex.: consulta, ultrassom, retorno"></label>
      <label>Observações<textarea name="obs" rows="2">${esc(a.obs || "")}</textarea></label>
      ${novo ? "" : `<button type="button" class="btn" id="agDel" style="color:#b42318">🗑 Apagar este agendamento</button>`}
      ${dl("dlProf", [...profs.map((p) => p.nome), ...usados.prof])}${dl("dlSala", [...SALAS_SUG, ...usados.sala])}
      <datalist id="dlPet">${pets.map((p) => `<option value="${esc(p.nome)} — ${esc(p.tutorNome || "")}">`).join("")}</datalist>`,
      async (f) => {
        const pet = (pets.find((p) => `${p.nome} — ${p.tutorNome || ""}` === f.pet)?.nome) || f.pet.split(" — ")[0];
        const d = { data: f.data, hora: f.hora, dur: Number(f.dur) || 30, status: f.status, profissional: f.profissional.trim(), sala: (f.sala || "").trim(), pet: pet.trim(), tutor: (f.tutor || "").trim(), telefone: (f.telefone || "").trim(), procedimento: (f.procedimento || "").trim(), obs: (f.obs || "").trim() };
        if (d.status !== "Cancelado") {
          const dia = await carregar(d.data, d.data), ini1 = min(d.hora), fim1 = ini1 + d.dur;
          const choque = dia.find((x) => x.id !== a.id && x.status !== "Cancelado" && min(x.hora) < fim1 && min(x.hora) + Number(x.dur || 30) > ini1 && ((d.profissional && x.profissional === d.profissional) || (d.sala && x.sala === d.sala)));
          if (choque && !confirm(`Atenção: ${choque.profissional === d.profissional ? "o(a) profissional " + d.profissional : "a sala " + d.sala} já tem ${choque.pet} às ${choque.hora} (até ${fim(choque)}). Agendar mesmo assim?`)) throw new Error("Agendamento não salvo: horário em conflito.");
        }
        novo ? await addDoc(collection(db, "agendaAtend"), { ...d, criadoPor: eu()?.nome || "", criadoEm: serverTimestamp() }) : await updateDoc(doc(db, "agendaAtend", a.id), { ...d, editadoPor: eu()?.nome || "" });
      });
    const sel = $("#agPet"); if (sel) sel.onchange = () => { const p = pets.find((x) => `${x.nome} — ${x.tutorNome || ""}` === sel.value); if (p) { $("#agTutor").value = p.tutorNome || ""; $("#agTel").value = p.whatsapp || p.telefone || ""; } };
    if (!novo) $("#agDel").onclick = async () => { if (!confirm("Apagar este agendamento?")) return; await deleteDoc(doc(db, "agendaAtend", a.id)); $("#modal").classList.add("hidden"); c.render(); };
  }

  async function tela(v) {
    const de = ini, ate = somaDias(ini, 5);
    v.innerHTML = `<p class="muted">Carregando agenda…</p>`;
    const [lista, pets, profs] = await Promise.all([carregar(de, ate), carregarPets().catch(() => []), carregarProfissionais().catch(() => [])]);
    const usados = { prof: lista.map((x) => x.profissional), sala: lista.map((x) => x.sala) };
    const chave = (x) => (por === "sala" ? x.sala || "Sem sala" : x.profissional || "Sem profissional");
    const opcoes = [...new Set([...lista.map(chave), ...(por === "sala" ? SALAS_SUG : profs.map((p) => p.nome))])].sort((a, b) => a.localeCompare(b, "pt"));
    const vis = lista.filter((x) => !filtro || chave(x) === filtro);
    const h = hoje();
    const resumo = lista.filter((x) => x.status !== "Cancelado").length;
    v.innerHTML = `<div class="barra"><h2>Agenda de atendimentos</h2><button class="btn primary" id="agNovo">+ Novo agendamento</button></div>
      <div class="ag-topo"><div class="ag-nav"><button class="btn" id="agAnt">◀</button><b>Semana de ${br(de)} a ${br(ate)}</b><button class="btn" id="agProx">▶</button><button class="btn" id="agHoje">Hoje</button></div>
        <div class="ag-nav"><label style="flex-direction:row;gap:6px;align-items:center;margin:0">Separar por
          <select id="agPor"><option value="profissional" ${por === "profissional" ? "selected" : ""}>Profissional</option><option value="sala" ${por === "sala" ? "selected" : ""}>Sala</option></select></label>
          <select id="agFil"><option value="">${por === "sala" ? "Todas as salas" : "Todos os profissionais"}</option>${opcoes.map((o) => `<option ${o === filtro ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
          <span class="muted small">${resumo} atendimento(s) na semana</span></div></div>
      <div class="ag-semana">${Array.from({ length: 6 }, (_, i) => {
        const dia = somaDias(de, i), ags = vis.filter((x) => x.data === dia).sort((a, b) => min(a.hora) - min(b.hora));
        const grupos = [...new Set(ags.map(chave))];
        return `<div class="ag-dia ${dia === h ? "hoje" : ""}"><div class="ag-dia-tit"><b>${DIAS[(i + 1) % 7]}</b><span>${br(dia)}</span><button class="ag-mais" data-dia="${dia}" title="Agendar neste dia">＋</button></div>
          ${ags.length ? grupos.map((g) => `<div class="ag-grupo">${esc(g)}</div>${ags.filter((x) => chave(x) === g).map((x) => `<div class="ag-item" data-id="${x.id}" style="border-left-color:${COR[x.status] || "#1565c0"}${x.status === "Cancelado" ? ";opacity:.55" : ""}">
            <b>${x.hora}–${fim(x)}</b> ${esc(x.pet)}${x.tutor ? `<div class="small muted">${esc(x.tutor)}</div>` : ""}
            <div class="small">${esc(x.procedimento || "")}${por === "sala" ? (x.profissional ? " · " + esc(x.profissional) : "") : (x.sala ? " · " + esc(x.sala) : "")}</div>
            <span class="ag-st" style="background:${COR[x.status] || "#1565c0"}">${x.status}</span></div>`).join("")}`).join("") : `<div class="muted small" style="padding:10px 4px">Sem atendimentos</div>`}</div>`;
      }).join("")}</div>`;
    $("#agAnt").onclick = () => { ini = somaDias(ini, -7); tela(v); }; $("#agProx").onclick = () => { ini = somaDias(ini, 7); tela(v); }; $("#agHoje").onclick = () => { ini = segunda(hoje()); tela(v); };
    $("#agPor").onchange = (e) => { por = e.target.value; filtro = ""; tela(v); }; $("#agFil").onchange = (e) => { filtro = e.target.value; tela(v); };
    $("#agNovo").onclick = () => modal({ profissional: por === "profissional" ? filtro : "", sala: por === "sala" ? filtro : "" }, pets, profs, usados);
    v.querySelectorAll(".ag-mais").forEach((b) => (b.onclick = () => modal({ profissional: por === "profissional" ? filtro : "", sala: por === "sala" ? filtro : "" }, pets, profs, usados, b.dataset.dia)));
    v.querySelectorAll(".ag-item").forEach((b) => (b.onclick = () => modal(lista.find((x) => x.id === b.dataset.id), pets, profs, usados)));
  }
  return { telas: { "agenda-atend": tela } };
}
