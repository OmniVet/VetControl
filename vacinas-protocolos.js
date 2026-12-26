// Protocolos de vacinação: definições e cálculo das datas (sem tela, sem Firestore).
// Cada protocolo tem "partes". Cada parte vira doses (vacina) ou um aviso (notificação) na agenda do paciente.
// Campos de uma parte:
//   vacina / nome   nome da vacina (ou do aviso)           tipo  "Vacina" | "Notificação"
//   doses {pad, ops}  quantidade de doses (padrão e opções)  intervalo {pad, ops, un}  entre doses ("dias" ou "meses")
//   variantes       lista de tipos (ex.: V3/V4/V5 de gatos)  anual  repete todo ano depois da última dose
//   junto           índice da parte: a 1ª dose cai na data da ÚLTIMA dose daquela parte (ex.: raiva junto da última de virose)
//   antes           aviso que fica na data de início, antes das doses

const V3 = "V3 (virose de gatos)", V4 = "V4 (virose de gatos)";
const VIROSE_GATO = [V4, V3]; // a clínica não usa mais V5
const V10 = "V10 (virose de cães)", V8 = "V8 (virose de cães)", VIROSE_CAO = [V10, V8];

export const PROTOCOLOS = [
  { id: "cao-filhote", nome: "Filhote de cão — protocolo completo", especie: "Canina", completo: true, partes: [
    { vacina: V10, variantes: VIROSE_CAO, doses: { pad: 3, ops: [3, 4] }, intervalo: { pad: 21, ops: [15, 21], un: "dias" }, anual: true },
    { vacina: "Tosse dos canis (gripe canina)", doses: { pad: 2, ops: [2] }, intervalo: { pad: 21, ops: [15, 21], un: "dias" }, anual: true },
    { vacina: "Antirrábica", doses: { pad: 1, ops: [1] }, junto: 0, anual: true } ] },
  { id: "gato-filhote", nome: "Filhote de gato — protocolo completo", especie: "Felina", completo: true, partes: [
    { vacina: V4, variantes: VIROSE_GATO, doses: { pad: 3, ops: [3] }, intervalo: { pad: 21, ops: [21], un: "dias" }, anual: true },
    { vacina: "Antirrábica", doses: { pad: 1, ops: [1] }, junto: 0, anual: true },
    { nome: "Fazer teste FIV/FeLV antes da 1ª dose de FeLV", tipo: "Notificação", antes: true },
    { vacina: "FeLV (leucemia felina)", doses: { pad: 2, ops: [2] }, intervalo: { pad: 21, ops: [21], un: "dias" }, anual: true } ] },
  { id: "cao-virose", nome: "Virose de cães (V10)", especie: "Canina", partes: [
    { vacina: V10, variantes: VIROSE_CAO, doses: { pad: 3, ops: [2, 3] }, intervalo: { pad: 21, ops: [15, 21], un: "dias" }, anual: true } ] },
  { id: "cao-tosse", nome: "Tosse dos canis", especie: "Canina", partes: [
    { vacina: "Tosse dos canis (gripe canina)", doses: { pad: 2, ops: [2] }, intervalo: { pad: 21, ops: [15, 21], un: "dias" }, anual: true } ] },
  { id: "raiva", nome: "Raiva (antirrábica)", especie: "Ambas", partes: [
    { vacina: "Antirrábica", doses: { pad: 1, ops: [1] }, anual: true } ] },
  { id: "giardia", nome: "Giárdia", especie: "Canina", partes: [
    { vacina: "Giárdia", doses: { pad: 2, ops: [2] }, intervalo: { pad: 21, ops: [21], un: "dias" }, anual: true } ] },
  { id: "proheart", nome: "ProHeart (prevenção de dirofilariose)", especie: "Canina", partes: [
    { nome: "Fazer teste 4DX antes do ProHeart", variantes: ["Fazer teste 4DX antes do ProHeart", "Fazer teste de dirofilariose antes do ProHeart"], tipo: "Notificação", antes: true },
    { vacina: "ProHeart", doses: { pad: 2, ops: [2] }, intervalo: { pad: 7, ops: [7], un: "meses" }, anual: false } ] },
  { id: "gato-virose", nome: "Virose de gatos", especie: "Felina", partes: [
    { vacina: V4, variantes: VIROSE_GATO, doses: { pad: 3, ops: [2, 3] }, intervalo: { pad: 21, ops: [21], un: "dias" }, anual: true } ] },
  { id: "gato-felv", nome: "FeLV (leucemia felina)", especie: "Felina", partes: [
    { nome: "Fazer teste FIV/FeLV antes da 1ª dose de FeLV", tipo: "Notificação", antes: true },
    { vacina: "FeLV (leucemia felina)", doses: { pad: 2, ops: [2] }, intervalo: { pad: 21, ops: [21], un: "dias" }, anual: true } ] },
];

export const TIPOS_NOTIFICACAO = ["Quimioterapia", "Teste / exame", "Retorno", "Revisão", "Outro"];

// ---- datas ----
export const somaDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
export const somaMeses = (iso, m) => { const d = new Date(iso + "T12:00:00"), dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.toISOString().slice(0, 10); };
const passo = (iso, n, un) => (un === "meses" ? somaMeses(iso, n) : somaDias(iso, n));

export const protocolosDaEspecie = (esp) => PROTOCOLOS.filter((p) => p.especie === "Ambas" || !esp || p.especie === esp);

// Escolhas padrão de um protocolo: uma entrada por parte
export const escolhasPadrao = (proto) => proto.partes.map((pt) => ({ doses: pt.doses?.pad || 1, intervalo: pt.intervalo?.pad || 0, variante: pt.vacina || pt.variantes?.[0] || "", anual: !!pt.anual }));

// Monta a lista de itens com data. escolhas[i] = { doses, intervalo, variante, anual }.
// Itens: { parte, vacina, tipo, dose, data, anual?:true, aviso?:true }
export function montarCronograma(proto, escolhas, inicio) {
  const itens = [], ultima = [];
  proto.partes.forEach((pt, i) => {
    const e = escolhas[i] || {};
    if (pt.tipo === "Notificação") { itens.push({ parte: i, vacina: e.variante || pt.nome, tipo: "Notificação", dose: "Aviso", data: inicio }); ultima[i] = inicio; return; }
    const vacina = e.variante || pt.vacina, n = Number(e.doses || pt.doses.pad), iv = Number(e.intervalo || pt.intervalo?.pad || 0), un = pt.intervalo?.un || "dias";
    let data = pt.junto != null && ultima[pt.junto] ? ultima[pt.junto] : inicio;
    for (let k = 1; k <= n; k++) {
      if (k > 1) data = passo(data, iv, un);
      itens.push({ parte: i, vacina, tipo: "Vacina", dose: n === 1 ? "Dose única" : `${k}ª dose`, data });
    }
    ultima[i] = data;
    if (e.anual ?? pt.anual) itens.push({ parte: i, vacina, tipo: "Vacina", dose: "Reforço anual", data: somaMeses(data, 12), anual: true });
  });
  return itens;
}

// Sessões repetidas (quimioterapia etc.): n sessões a cada "cada" dias
export function sessoes(inicio, n, cada) { return Array.from({ length: Math.max(1, n) }, (_, k) => somaDias(inicio, k * Math.max(0, cada))); }

// ---- Lembretes para o tutor (WhatsApp) ----
// Dias em relação à data do compromisso: negativo = antes, 0 = no dia, positivo = depois (atraso).
export const REGUAS = {
  Vacina: [-15, -7, -3, 0, 7, 15, 30, 90],
  "Medicação": [-2, 1, 2], Exame: [-2, 1, 2], "Notificação": [-2, 0, 1, 3], // medicação/exame: aviso 48 h antes e, se atrasar, 24 h e 48 h depois (depois disso só fica atrasado na agenda)
  Quimioterapia: [0, 1], // no dia da sessão (os avisos de 72 h/48 h antes e o "como está" são itens próprios)
  Lembrete: [-5, 0, 10, 30], // retornos e procedimentos: 5 dias antes, no dia, 10 dias e 1 mês de atraso
  "Exame pré-quimio": [-1, 0, 1], // data do item = 48 h antes da sessão; -1 = 72 h antes
};
export const reguaDe = (it) => (it.umaVez ? [0] : REGUAS[it.categoria]) || REGUAS[it.tipo || "Vacina"] || [-2, 0];
const dif = (a, b) => Math.round((new Date(a + "T12:00:00") - new Date(b + "T12:00:00")) / 864e5);
const br = (i) => (i ? i.split("-").reverse().join("/") : "");

// Qual lembrete está pendente hoje para este item? (só o mais recente; ignora os já enviados e backlog muito antigo)
export function lembreteDevido(it, hojeIso, enviados) {
  if (it.status !== "Agendada") return null;
  const d = dif(hojeIso, it.data), regua = [...reguaDe(it)].sort((a, b) => a - b);
  if (it.umaVez && d > 3) return null; // contato pós-quimio/cirurgia e aviso de exame: só no dia (ou até 3 dias depois), uma vez
  if (d > regua[regua.length - 1] + 14) return null;
  const cand = regua.filter((o) => o <= d).pop();
  if (cand === undefined || enviados.has(`${it.id}|${cand}`)) return null;
  return cand;
}

// n = quantas vezes já avisamos sobre este mesmo item (muda o jeito de falar para não parecer robô)
export function corpoLembrete(it, pet, off, n = 0) {
  const pn = pet.nome, v = it.vacina, d = br(it.data), t = it.tipo || "Vacina", atraso = Math.max(0, off);
  const quando = off === -1 ? "amanhã" : `em ${-off} dias`;
  const T = it.trat === "Imunoterapia" ? ["imunoterapia", "imunoterápico"] : ["quimioterapia", "quimioterápico"];
  let c;
  if (it.modelo === "lembrete") return off < 0 ? `🔔 Olá, tudo bem? Passando para lembrar que o(a) *${pn}* deve realizar *${v}* no dia *${d}*. Vamos agendar? Manter esse acompanhamento em dia é muito importante.`
    : off === 0 ? `🔔 Hoje é o dia de *${v}* do(a) *${pn}*. Estamos esperando vocês!`
    : off >= 30 ? `🔔 Olá! Já faz mais de 1 mês que o(a) *${pn}* deveria ter realizado *${v}* (previsto para ${d}). Esse acompanhamento é importante para a saúde dele(a). Vamos agendar o quanto antes?`
    : `🔔 Olá! O(a) *${pn}* deveria ter realizado *${v}* no dia ${d} e ainda não registramos. Vamos agendar? É importante manter o acompanhamento em dia.`;
  if (it.modelo === "posquimio") return (it.apos || 1) >= 3 ? `💙 Passando de novo para saber como o(a) *${pn}* tem passado desde a ${T[0]}. Estamos aguardando notícias.` : `💙 Estamos passando para saber como o(a) *${pn}* está agora após a administração do ${T[1]}. Estamos aguardando notícias.`;
  if (it.modelo === "preexame") return it.horas === 48 ? `🩸 Lembrando que a ${T[0]} do(a) *${pn}* é no dia *${br(it.sessao)}*. Os exames de sangue (hemograma e bioquímica) devem ser feitos agora, até 48 horas antes da sessão. Assim que tiver o resultado, é só nos enviar. Ficamos aguardando. Até logo.`
    : `🩸 Estamos passando para informar que a ${T[0]} do(a) *${pn}* está programada para o dia *${br(it.sessao)}* e é importante realizar os exames de sangue (hemograma e bioquímica) entre 72 e 48 horas antes da sessão e nos enviar o resultado. Ficamos aguardando. Até logo.`;
  if (it.modelo === "posop") { const pr = it.procedimento ? " (" + it.procedimento + ")" : "";
    return n === 0 ? `🐾 Gostaria de saber como o(a) *${pn}* está depois do procedimento${pr}. Qualquer dúvida, estamos à disposição.`
      : n === 1 ? `🐾 Lembramos do(a) *${pn}* por aqui e queríamos saber: como ele(a) está se recuperando${pr}?` : `🐾 Passando para saber como o(a) *${pn}* está. Está tudo bem na recuperação?`; }
  if (it.modelo === "pontos") return `✂️ O(a) *${pn}* já deve estar próximo do período de retirar os pontos${it.procedimento ? " (" + it.procedimento + ")" : ""}. É importante retirar no prazo certo. Vamos agendar o retorno?`;
  if (it.modelo === "pontos2") return `✂️ Chegou o momento de retirar os pontos do(a) *${pn}*${it.procedimento ? " (" + it.procedimento + ")" : ""}. Podemos agendar o retorno?`;
  if (it.categoria === "Exame pré-quimio") {
    const ses = br(it.sessao || it.data);
    c = off < 0 ? `🩸 Está na hora do exame pré-quimioterapia do(a) *${pn}*: hemograma e bioquímica devem ser coletados entre *${br(somaDias(it.data, -1))} e ${d}* (48 a 72 horas antes da sessão de ${ses}). Já conseguiu agendar a coleta?`
      : off === 0 ? `🩸 Hoje é o último dia (48 h antes da sessão de ${ses}) para o hemograma e a bioquímica do(a) *${pn}*. Já foi feito? Pode nos enviar o resultado.`
      : `🩸 O hemograma e a bioquímica do(a) *${pn}* ainda não foram registrados e a sessão de ${ses} depende deles. Podemos ajudar a agendar?`;
  } else if (it.categoria === "Quimioterapia") {
    const med = String(v || "").replace(/\s*—\s*sessão.*$/i, ""), marco = it.marco || "";
    if (marco === "ultima" && off <= 0) c = off < 0 ? `🎉 O(a) *${pn}* está de parabéns! Chegamos à última sessão deste protocolo e estamos muito felizes por realizarmos esta última administração (*${med}*). Estamos aguardando vocês no dia *${d}*.`
      : `🎉 Hoje é a última sessão deste protocolo do(a) *${pn}*! Parabéns, estamos muito felizes por realizarmos esta última administração (*${med}*). Estamos esperando vocês!`;
    else {
      c = off < 0 ? `💙 ${quando[0].toUpperCase() + quando.slice(1)} é o dia da ${T[0]} do(a) *${pn}* (*${med}*), dia ${d}. Traga os resultados do hemograma e da bioquímica.`
        : off === 0 ? `💙 Hoje é dia da ${T[0]} do(a) *${pn}* (*${med}*). Estamos esperando vocês!`
        : `💙 A ${T[0]} do(a) *${pn}* (*${med}*) estava prevista para ${d} e ainda não foi realizada (${atraso} dia(s)). Vamos reagendar?`;
      if (off <= 0 && marco === "primeira") c += `\n\nÉ importante nos mantermos informados neste primeiro momento. É normal surgirem dúvidas: estamos aqui para esclarecer e você pode contar com o nosso apoio durante todo o tratamento.`;
      if (off <= 0 && marco === "penultima") c += `\n\nO(a) *${pn}* está chegando próximo ao final das sessões de quimioterapia. Seguimos firmes para completarmos este ciclo de tratamento! 💪`;
    }
  } else if (t === "Vacina") {
    c = off < 0 ? `💉 A vacina *${v}* do(a) *${pn}* ${off === -1 ? "será amanhã" : `vence em ${-off} dias`} (${d}). Vamos agendar?`
      : off === 0 ? `💉 Hoje é o dia da vacina *${v}* do(a) *${pn}*. Esperamos vocês!`
      : `💉 A vacina *${v}* do(a) *${pn}* estava prevista para ${d} e está atrasada há ${atraso} dias. Vamos agendar? A proteção só vale com a vacina em dia.`;
  } else {
    const o = t === "Exame" ? "o exame" : t === "Medicação" ? "a medicação" : "o compromisso";
    c = off < 0 ? `🔔 ${o[0].toUpperCase() + o.slice(1)} *${v}* do(a) *${pn}* está marcad${o === "o exame" || o === "o compromisso" ? "o" : "a"} para ${d} (${quando}).`
      : off === 0 ? `🔔 Hoje: ${o} *${v}* do(a) *${pn}*.`
      : `🔔 ${o[0].toUpperCase() + o.slice(1)} *${v}* do(a) *${pn}* estava previst${o === "a medicação" ? "a" : "o"} para ${d} e ainda não foi registrad${o === "a medicação" ? "a" : "o"} (${atraso} dia(s)). Precisa de ajuda?`;
  }
  if (n > 0 && off > 0 && c) c = c.replace(/^(\S+ )/, "$1Só reforçando: ");
  return c;
}

// Uma mensagem só por tutor: junta todos os lembretes dos pets dele (itens = [{it, pet, off}])
export function textoGrupo(itens, clinica) {
  const nome = (itens[0].pet.tutorNome || "").split(" ")[0], rep = Math.max(...itens.map((x) => x.n || 0)) > 0;
  const abre = rep ? `Oi, ${nome}! Aqui é da ${clinica} de novo 🐾` : `Oi, ${nome}, tudo bem? Aqui é da ${clinica} 🐾`;
  return `${abre}\n${itens.map((x) => corpoLembrete(x.it, x.pet, x.real ?? x.off, x.n || 0)).join("\n\n")}\n\n${rep ? "Se precisar de algo, estamos por aqui." : "Qualquer dúvida, é só responder esta mensagem."}`;
}
export const textoLembrete = (it, pet, off, clinica) => textoGrupo([{ it, pet, off }], clinica);
