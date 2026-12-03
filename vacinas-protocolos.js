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
