// Maquininhas da clínica: regras de uso, taxas, "Realizando venda" (qual maquininha usar, quem paga a taxa e quanto cobrar) e descontos.
// Fonte: guia interno "Maquininhas da clínica" (taxas em 18/12/2026). Os números ficam neste arquivo (constantes abaixo): para mudar uma taxa ou faixa, edite aqui.
// Em aberto no guia: (1) confirmar se, na quimioterapia, a taxa repassada ao tutor também é a da PagBank PJ; (2) prazo de recebimento da C6, InfinityPay e PagBank PF;
// (3) conta exata do desconto proporcional no pagamento misto (por enquanto o Financeiro define).
export const MAQ = {
  pj: { nome: "PagBank pessoa jurídica", sub: "ExaPay P1, a amarelinha", cor: "#d49a00", txt: "#1d1500" },
  c6: { nome: "C6 Bank", sub: "", cor: "#2b2f33", txt: "#fff" },
  inf: { nome: "InfinityPay", sub: "", cor: "#2f8f4e", txt: "#fff" },
  pf: { nome: "PagBank pessoa física", sub: "Maquininha laranja (P2)", cor: "#e2661e", txt: "#fff" },
  fin: { nome: "FinPet", sub: "Saúde Service", cor: "#3a62c8", txt: "#fff" }
};
// PagBank PJ (P1): crédito por número de parcelas (índice 1 = à vista)
export const P1_VM = [null, 2.97, 4.56, 5.26, 5.96, 6.64, 7.33, 8.05, 8.72, 9.38, 10.04, 10.69, 11.34, 11.98, 12.60, 13.23, 13.85, 14.47, 15.08];
export const P1_ELO = [null, 3.30, 4.71, 5.41, 6.11, 6.79, 7.48, 8.25, 8.92, 9.58, 10.24, 10.89, 11.54, 12.18, 12.80, 13.43, 14.05, 14.67, 15.28];
export const P1_DEB = { vm: 1.45, elo: 1.51, outras: 1.85 };
const INF_VM = [null, 2.69, 3.94, 4.46, 4.98, 5.49, 5.99, 6.51, 6.99, 7.51, 7.99, 8.49, 8.99];
const INF_OUT = [null, 4.46, 5.81, 6.32, 6.83, 7.33, 7.83, 8.34, 8.83, 9.32, 9.81, 10.29, 10.77];
const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n) => Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%";

const rateP1 = (forma, n, band) => (forma === "debito" ? P1_DEB[band] : band === "vm" ? P1_VM[n] : P1_ELO[n]);
const rateC6 = (forma, n, band) => { const x = band === "vm" ? 0 : 0.70; if (forma === "debito") return 1.29 + x; if (n === 1) return 2.39 + x; return (n <= 6 ? 2.67 : 2.99) + x; };
const rateP2 = (forma, n) => (forma === "debito" ? 1.05 : n === 1 ? 2.16 : n <= 6 ? 2.56 : 2.91);
const limitePart = (v) => (v <= 150 ? 1 : v <= 300 ? 2 : v <= 600 ? 3 : v <= 800 ? 4 : v <= 1300 ? 5 : 6);
const limiteConv = (v) => (v <= 300 ? 1 : v <= 600 ? 2 : v <= 800 ? 3 : 4);
const limiteQuimio = (v) => (v > 1800 ? 10 : limitePart(v));

// Desconto (só se o cliente pedir; só PIX ou dinheiro)
export function descontoVenda(tipo, v, forma, cirurgia) {
  if (tipo === "conv") return { pct: 0, texto: "Coparticipação de plano de saúde nunca tem desconto." };
  if (forma !== "pix" && forma !== "dinheiro") return { pct: 0, texto: "Pagamento no cartão não tem desconto. Se o cliente pagar uma parte em PIX ou dinheiro, o desconto é de até 5%, proporcional, só sobre essa parte (o Financeiro define o percentual)." };
  const nome = forma === "pix" ? "PIX" : "dinheiro";
  if (cirurgia && v > 3000) return { pct: 7, texto: `Cirurgia acima de R$ 3.000,00 paga toda em ${nome}: desconto máximo de 7%, somente se o cliente pedir.` };
  if (v >= 250) return { pct: 5, texto: `Serviço a partir de R$ 250,00 pago todo em ${nome}: desconto de até 5%, somente se o cliente pedir.` };
  return { pct: 0, texto: "Desconto só a partir de R$ 250,00." };
}

// Regra principal: devolve qual maquininha usar, quem paga a taxa, quanto cobrar e o que dizer ao cliente
export function calcularVenda({ tipo = "part", valor = 0, forma = "credito", parcelas = 1, band = "vm", cirurgia = false }) {
  const v = Number(valor) || 0, n = forma === "credito" ? Number(parcelas) || 1 : 1;
  if (v <= 0) return { erro: "Informe o valor do pagamento." };
  const avisos = [];
  if (forma === "dinheiro") return { maq: null, maqNome: "Dinheiro, sem maquininha", quem: "clinica", taxa: 0, total: v, n: 1, fala: "", detalhe: "Dinheiro não passa em maquininha e não tem taxa.", avisos, desc: descontoVenda(tipo, v, forma, cirurgia) };
  let maq, quem = "clinica", taxa = 0, total = v, fala = "", detalhe = "";
  if (tipo === "quimio" && forma !== "pix") {
    maq = "pf";
    if (forma === "debito") { taxa = rateP2("debito", 1); fala = "Débito, a clínica assume a taxa."; detalhe = "Quimioterapia e eletroquimioterapia são recebidas somente na PagBank pessoa física."; }
    else if (n === 1) { taxa = rateP2("credito", 1); fala = "Crédito à vista, sem acréscimo."; detalhe = "Quimioterapia e eletroquimioterapia são recebidas somente na PagBank pessoa física."; }
    else {
      const lim = limiteQuimio(v);
      if (n <= lim) { taxa = rateP2("credito", n); fala = `Parcelamos em até ${lim}x sem juros neste valor.`; detalhe = "Dentro da faixa, a clínica assume a taxa. A faixa é a mesma para particular e plano de saúde. O pagamento passa na PagBank pessoa física, em qualquer número de parcelas."; }
      else { quem = "cliente"; taxa = rateP1("credito", n, band); total = v * (1 + taxa / 100); fala = `Sem juros fazemos até ${lim}x. Acima disso a taxa da maquininha fica com você.`; detalhe = "Fora da faixa, a taxa cobrada é a da PagBank PJ. O pagamento passa na PagBank pessoa física, sem usar a C6 Bank."; avisos.push("Em aberto no guia: confirmar se, na quimioterapia, a taxa repassada ao tutor é mesmo a da PagBank PJ."); }
      if (v > 1800 && n > 10) avisos.push("Acima de 10x sem juros, consulte o Financeiro da clínica.");
    }
  } else if (forma === "pix") {
    maq = "inf"; fala = tipo === "conv" ? "O PIX é a nossa forma preferida para a coparticipação." : "O PIX não tem taxa para o cliente."; detalhe = "PIX é sempre na InfinityPay.";
  } else if (forma === "debito") {
    maq = "pj"; taxa = rateP1("debito", 1, band); fala = "Débito, a clínica assume a taxa."; detalhe = "Débito é sempre na PagBank pessoa jurídica.";
  } else if (n === 1) {
    maq = "pj"; taxa = rateP1("credito", 1, band); fala = "Crédito à vista, sem acréscimo."; detalhe = "Crédito em 1x é sempre na PagBank pessoa jurídica." + (tipo === "conv" ? " Coparticipação não tem desconto à vista." : "");
  } else {
    const lim = tipo === "conv" ? limiteConv(v) : limitePart(v), dentro = n <= lim;
    if (tipo === "conv") {
      if (dentro) { maq = "c6"; taxa = rateC6("credito", n, band); fala = `Parcelamos em até ${lim}x sem juros neste valor.`; detalhe = "Coparticipação parcelada dentro da faixa vai na C6 Bank e a clínica assume a taxa."; }
      else { maq = "pj"; quem = "cliente"; taxa = rateP1("credito", n, band); total = v * (1 + taxa / 100); fala = lim === 1 ? "Neste valor não parcelamos sem juros. Se quiser parcelar, a taxa da maquininha fica com você." : `Sem juros fazemos até ${lim}x. Acima disso a taxa da maquininha fica com você.`; detalhe = "Fora da faixa, a taxa é a da PagBank pessoa jurídica e o pagamento passa nela."; }
    } else {
      maq = n <= 4 ? "pj" : "c6";
      if (dentro) { taxa = maq === "pj" ? rateP1("credito", n, band) : rateC6("credito", n, band); fala = `Parcelamos em até ${lim}x sem juros neste valor.`; detalhe = maq === "pj" ? "Até 4x, o particular passa na PagBank pessoa jurídica." : "A partir de 5x, o particular passa na C6 Bank."; }
      else { quem = "cliente"; taxa = rateP1("credito", n, band); total = v * (1 + taxa / 100); fala = `Sem juros fazemos até ${lim}x. Acima disso a taxa da maquininha fica com você.`; detalhe = `A taxa cobrada é sempre a da PagBank PJ. O pagamento passa na ${maq === "pj" ? "PagBank pessoa jurídica (até 4x)" : "C6 Bank (a partir de 5x)"}.`; }
      if (v > 1800 && n > 6) avisos.push("Acima de 6x sem juros, consulte o Financeiro da clínica.");
    }
    if (n > 12) { maq = "pf"; detalhe = "Parcelamento acima de 12x é recebido na PagBank pessoa física. A taxa cobrada do cliente continua sendo a da PagBank PJ."; }
    if (P1_VM[n] === undefined) avisos.push("Número de parcelas fora da tabela.");
  }
  return { maq, maqNome: MAQ[maq].nome, quem, taxa, total, n, custo: quem === "clinica" ? (v * taxa) / 100 : 0, taxaNome: quem === "cliente" ? "PagBank PJ" : MAQ[maq].nome, fala, detalhe, avisos, desc: descontoVenda(tipo, v, forma, cirurgia) };
}

// Texto curto para colar na mensagem ao cliente (orçamento)
export function textoPagamento(valor, tipo = "part") {
  const v = Number(valor) || 0; if (v <= 0) return "";
  const lim = tipo === "conv" ? limiteConv(v) : tipo === "quimio" ? limiteQuimio(v) : limitePart(v);
  const d = tipo === "conv" ? "" : v >= 250 ? "\n• Se pedir, 5% de desconto para pagamento todo em PIX ou dinheiro." : "";
  return `Pagamento: PIX, débito ou crédito. ${lim <= 1 ? "Neste valor não parcelamos sem juros no cartão" : `Parcelamos em até ${lim}x sem juros no cartão`}; mais parcelas que isso têm a taxa da maquininha repassada.${d}`;
}

export function iniciarMaquininhas(c) {
  const { $, esc, toast, abrirModal } = c;
  const tag = (k) => `<span class="mq-tag" style="background:${MAQ[k].cor};color:${MAQ[k].txt}">${esc(k === "pj" ? "PagBank PJ" : k === "pf" ? "PagBank PF" : MAQ[k].nome)}</span>`;
  let aba = "regras";

  const TABELAS = {
    pj: { meta: "Recebimento no mesmo dia (D+0). Elo e Hipercard têm a mesma taxa no crédito; só o débito muda.", cols: ["Modalidade", "Visa e Master", "Elo", "Hipercard e outras"],
      rows: [["PIX", "0,56%", "0,56%", "0,56%"], ["Débito", pct(1.45), pct(1.51), pct(1.85)], ...P1_VM.map((x, i) => (i === 0 ? null : [i === 1 ? "Crédito à vista (1x)" : i + "x", pct(x), pct(P1_ELO[i]), pct(P1_ELO[i])])).filter(Boolean)] },
    c6: { meta: "Demais bandeiras (Elo, Amex, Hiper e outras) pagam 0,70 ponto percentual a mais que Visa e Master. Não parcela acima de 12x. Prazo de recebimento a confirmar.", cols: ["Modalidade", "Visa e Master", "Demais bandeiras (+0,70)"],
      rows: [["PIX", "0,01%", "0,01%"], ["Débito", "1,29%", "1,99%"], ["Crédito à vista (1x)", "2,39%", "3,09%"], ["Crédito de 2x a 6x", "2,67%", "3,37%"], ["Crédito de 7x a 12x", "2,99%", "3,69%"]] },
    inf: { meta: "Só para PIX, que é grátis em qualquer caso. No cartão, Elo e demais bandeiras custam de 1,1 a 1,8 ponto a mais que Visa e Master. Prazo de recebimento a confirmar.", cols: ["Modalidade", "Visa e Master", "Elo e demais bandeiras"],
      rows: [["PIX", "Grátis", "Grátis"], ["Débito", pct(0.75), pct(1.88)], ...INF_VM.map((x, i) => (i === 0 ? null : [i === 1 ? "Crédito à vista (1x)" : i + "x", pct(x), pct(INF_OUT[i])])).filter(Boolean)] },
    pf: { meta: "Usada somente para quimioterapia, eletroquimioterapia e parcelamento acima de 12x. A mesma taxa vale para todas as bandeiras e o parcelamento vai até 18x. O dinheiro cai em conta de pessoa física. Prazo de recebimento a confirmar.", cols: ["Modalidade", "Todas as bandeiras"],
      rows: [["PIX", "Não tem"], ["Débito", "1,05%"], ["Crédito à vista (1x)", "2,16%"], ["Crédito de 2x a 6x", "2,56%"], ["Crédito de 7x a 18x", "2,91%"]] },
    fin: { meta: "Não deve ser utilizada: foi substituída pela C6 Bank. As taxas ficam aqui só para consulta. Até 12x a clínica paga a taxa e recebe em 30 dias. De 13x a 24x a clínica não paga taxa, recebe em 1 dia e a parcela tem juros de 2,19%.", cols: ["Parcelas", "Visa, Master, Diners e Aura", "Amex, Sorocred e Elo", "Prazo de recebimento"],
      rows: [["1x", "4,19%", "5,19%", "30 dias"], ["2x a 6x", "4,69%", "5,69%", "30 dias"], ["7x a 12x", "5,09%", "6,09%", "30 dias"], ["13x a 24x", "0% (juros de 2,19%)", "0% (juros de 2,19%)", "1 dia"]] }
  };
  const tabela = (cols, rows) => `<div class="tabela-wrap"><table><thead><tr>${cols.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

  const htmlRegras = () => `
    <div class="aviso-av"><b>Regra de ouro.</b> A taxa que o cliente paga, quando escolhe parcelar além do que a clínica assume, é sempre a da <b>PagBank pessoa jurídica</b>. O que muda é a maquininha em que o pagamento passa.</div>
    <h3>As maquininhas</h3>
    <div class="mq-grade">
      <div class="mq-card" style="border-top-color:${MAQ.pj.cor}"><h4>PagBank pessoa jurídica</h4><div class="muted small">ExaPay P1, a amarelinha · conta PJ · recebe no mesmo dia (D+0)</div>
        <b>Usar para</b><ul><li>Débito e crédito em 1x, sempre.</li><li>Parcelamento do particular em até 4x.</li><li>Parcelamento de convênio em que o cliente assume a taxa.</li></ul><b>Não usar para</b><p class="erro">Parcelamento do particular a partir de 5x sem juros.</p></div>
      <div class="mq-card" style="border-top-color:${MAQ.c6.cor}"><h4>C6 Bank</h4><div class="muted small">Substituiu a FinPet nos parcelamentos · conta PJ · parcela até 12x</div>
        <b>Usar para</b><ul><li>Planos de saúde, no crédito em mais de uma vez: de 2x a 4x sem juros.</li><li>Parcelamento do particular a partir de 5x sem juros.</li></ul><p class="small">A taxa da C6 é menor para a clínica que assume o parcelamento.</p><b>Não usar para</b><p class="erro">Débito, crédito 1x e parcelamento acima de 12x (nesse caso, PagBank pessoa física).</p></div>
      <div class="mq-card" style="border-top-color:${MAQ.inf.cor}"><h4>InfinityPay</h4><div class="muted small">Maquininha do PIX · conta PJ · PIX grátis</div>
        <b>Usar para</b><p>Qualquer pagamento em PIX, particular ou convênio.</p><b>Não usar para</b><p class="erro">Nunca para débito, crédito ou parcelamento.</p></div>
      <div class="mq-card" style="border-top-color:${MAQ.pf.cor}"><h4>PagBank pessoa física</h4><div class="muted small">Maquininha laranja (P2) · conta PF · parcela até 18x</div>
        <b>Usar somente para</b><ul><li>Recebimento de quimioterapia e eletroquimioterapia.</li><li>Parcelamento em mais de 12x.</li></ul><p class="small">Quimioterapia: mesmas faixas do particular e, acima de R$ 1.800,00, até 10x sem juros. Vale para particular e plano. Todas as parcelas passam nesta maquininha, sem usar a C6 Bank.</p><b>Não usar para</b><p class="erro">Qualquer outro atendimento.</p></div>
      <div class="mq-card" style="border-top-color:${MAQ.fin.cor}"><h4>FinPet</h4><div class="aviso-av"><b>Não deve ser utilizada.</b> Foi substituída pela C6 Bank.</div><p class="small">Use a C6 Bank para os parcelamentos sem juros e a PagBank pessoa física para mais de 12x.</p></div>
    </div>
    <h3>Coparticipação de planos de saúde (Petlove e outros)</h3>
    <p class="muted">Vale para o valor que o tutor paga ao usar o plano. Sempre sem desconto à vista, qualquer que seja a forma de pagamento.</p>
    <ol class="mq-passos"><li><b>Peça o pagamento no PIX, se possível.</b> Receba na ${tag("inf")}.</li><li><b>Sem PIX, débito ou crédito em 1x.</b> Use a ${tag("pj")} (P1, amarelinha). Até R$ 300,00 não parcelamos.</li><li><b>Se o tutor quiser parcelar, veja a faixa do valor.</b> Dentro da faixa, use a ${tag("c6")} e a clínica assume a taxa.</li><li><b>Se pedir mais parcelas que a faixa permite, ele assume a taxa.</b> Cobre pela tabela da PagBank PJ e receba na ${tag("pj")}. Exemplo: R$ 200,00 em 2x.</li></ol>
    ${tabela(["Valor da coparticipação", "Parcelas sem juros (clínica assume)", "Maquininha"], [["Até R$ 300,00", "Não parcela. Somente débito ou crédito 1x", tag("pj")], ["R$ 301,00 a R$ 600,00", "Até 2x", tag("c6")], ["R$ 601,00 a R$ 800,00", "Até 3x", tag("c6")], ["Acima de R$ 800,00", "Até 4x", tag("c6")]])}
    <ul><li><b>Não some</b> o valor do particular com a coparticipação. São cobranças separadas, em maquininhas diferentes.</li><li><b>Não recebemos coparticipação de médicos volantes.</b> O valor vai direto ao especialista, que é o responsável por ele.</li></ul>
    <h3>Atendimento particular</h3>
    <p class="muted">A clínica assume a taxa dentro da faixa de valor. O cliente que pedir mais parcelas paga a taxa da PagBank PJ. Débito, crédito 1x e até 4x vão na PagBank PJ; a partir de 5x, na C6 Bank; PIX na InfinityPay.</p>
    ${tabela(["Valor do serviço", "Parcelas sem juros (clínica assume)", "Receber na"], [["Até R$ 150,00", "1x", tag("pj")], ["R$ 151,00 a R$ 300,00", "Até 2x", tag("pj")], ["R$ 301,00 a R$ 600,00", "Até 3x", tag("pj")], ["R$ 601,00 a R$ 800,00", "Até 4x", tag("pj")], ["R$ 801,00 a R$ 1.300,00", "Até 5x", tag("c6")], ["R$ 1.301,00 a R$ 1.800,00", "Até 6x", tag("c6")], ["Mais de 6x sem juros", "Consultar o Financeiro da clínica", tag("c6")]])}
    <p class="small">Quando o cliente pede mais parcelas que a faixa, a maquininha depende do número de parcelas escolhido: até 4x na PagBank PJ, de 5x em diante na C6 Bank. A taxa cobrada dele é sempre a da PagBank PJ.</p>
    <h3>Quimioterapia e eletroquimioterapia</h3>
    <p class="muted">Recebida somente na PagBank pessoa física. As faixas e a taxa são as mesmas para particular e plano de saúde.</p>
    ${tabela(["Valor do serviço", "Parcelas sem juros (clínica assume)", "Receber na"], [["Até R$ 150,00", "1x", tag("pf")], ["R$ 151,00 a R$ 300,00", "Até 2x", tag("pf")], ["R$ 301,00 a R$ 600,00", "Até 3x", tag("pf")], ["R$ 601,00 a R$ 800,00", "Até 4x", tag("pf")], ["R$ 801,00 a R$ 1.300,00", "Até 5x", tag("pf")], ["R$ 1.301,00 a R$ 1.800,00", "Até 6x", tag("pf")], ["Acima de R$ 1.800,00", "Até 10x", tag("pf")]])}
    <p class="small">Se o cliente pedir mais parcelas que a faixa, ele assume a taxa. Não usamos a C6 Bank nesses atendimentos.</p>
    <h3>Como calcular a taxa repassada</h3>
    <p><b>Valor do serviço × (1 + taxa da parcela na tabela da PagBank PJ)</b>. Exemplo: R$ 160,00 em 3x no Visa ou Master, com faixa só até 2x. A taxa de 3x é 5,26%, então 160 × 1,0526 = <b>R$ 168,42</b>. Para fazer a conta sem calculadora, use a aba “Realizar venda”.</p>
    <h3>Em aberto</h3><div class="aviso-av"><ul style="margin:0;padding-left:18px"><li>Confirmar se, na quimioterapia, a taxa repassada ao tutor também é a da PagBank pessoa jurídica.</li><li>Informar o prazo de recebimento da C6 Bank, da InfinityPay e da PagBank pessoa física.</li></ul></div>`;

  const htmlTaxas = () => `<p class="muted">Taxa que cada maquininha cobra, em porcentagem do valor. Estão todas as modalidades: PIX, débito, crédito à vista e parcelado. Taxas em 18/12/2026, sujeitas a mudança pelas operadoras.</p>` +
    Object.keys(TABELAS).map((k) => `<div class="mq-bloco" style="border-left-color:${MAQ[k].cor}"><h3>${esc(MAQ[k].nome)}${MAQ[k].sub ? ` <span class="muted small">(${esc(MAQ[k].sub)})</span>` : ""}</h3><p class="muted small">${esc(TABELAS[k].meta)}</p>${tabela(TABELAS[k].cols, TABELAS[k].rows)}</div>`).join("");

  const htmlDescontos = () => `<p class="muted">A clínica não oferece desconto. Ele só é dado quando o cliente pede, e somente para pagamento em PIX ou dinheiro.</p>
    <div class="mq-grade"><div class="mq-card"><div class="mq-pct">5%</div><b>Serviço a partir de R$ 250,00</b><p class="small">Se o cliente pedir e pagar tudo em PIX ou dinheiro.</p></div>
      <div class="mq-card"><div class="mq-pct">7%</div><b>Cirurgia acima de R$ 3.000,00</b><p class="small">Desconto máximo. Só se o cliente pagar tudo em PIX ou dinheiro.</p></div>
      <div class="mq-card"><div class="mq-pct">até 5%</div><b>Pagamento misto</b><p class="small">Proporcional ao que é pago em PIX ou dinheiro. Sem os 7%.</p></div>
      <div class="mq-card"><div class="mq-pct" style="color:#a32d2d">0%</div><b>Coparticipação de plano de saúde</b><p class="small">Nunca tem desconto, em nenhuma forma de pagamento.</p></div></div>
    ${tabela(["Situação", "Desconto"], [["Particular, a partir de R$ 250,00, tudo em PIX ou dinheiro, se o cliente pedir", "Até 5%"], ["Procedimento cirúrgico acima de R$ 3.000,00, tudo em PIX ou dinheiro", "Máximo de 7%"], ["Parte em PIX ou dinheiro e parte no cartão", "Até 5%, proporcional, só sobre a parte do PIX ou dinheiro"], ["Tudo no cartão (débito ou crédito)", "Sem desconto"], ["Coparticipação de plano de saúde (Petlove e outros)", "Nunca tem desconto"]])}
    <h3>Pagamento misto: PIX ou dinheiro com cartão</h3>
    <ul><li><b>Os 7% não valem.</b> Quem paga uma parte no cartão perde o desconto de 7% da cirurgia.</li><li><b>O desconto é de até 5%, proporcional</b> ao valor pago em PIX ou dinheiro e ao número de parcelas que o cliente quer no cartão.</li><li><b>O desconto incide só sobre o valor pago em PIX ou dinheiro.</b> Nunca sobre o valor do cartão de crédito.</li></ul>
    <div class="aviso-av"><b>Exemplo.</b> Serviço de R$ 1.800,00. O cliente quer pagar R$ 500,00 em PIX e o resto no cartão em 10x. Ele não recebe 5% cheios sobre os R$ 500,00: o desconto fica menor, por exemplo perto de 3%, porque tem de ser proporcional ao que ele de fato paga em PIX e ao parcelamento que pediu.</div>
    <h3>Em aberto</h3><div class="aviso-av">Definir a conta exata do desconto proporcional no pagamento misto. Por enquanto, o percentual é definido pelo Financeiro da clínica.</div>`;

  const formVenda = (ini = {}) => `<div class="mq-venda"><div class="mq-form">
      <label>Tipo de atendimento<select id="mqTipo"><option value="part" ${ini.tipo === "part" || !ini.tipo ? "selected" : ""}>Particular</option><option value="conv" ${ini.tipo === "conv" ? "selected" : ""}>Coparticipação de convênio</option><option value="quimio" ${ini.tipo === "quimio" ? "selected" : ""}>Quimioterapia ou eletroquimioterapia</option></select></label>
      <label>Valor, em reais<input id="mqVal" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(ini.valor ?? 160)}"></label>
      <label>Forma de pagamento<select id="mqForma"><option value="pix">PIX</option><option value="dinheiro">Dinheiro</option><option value="debito">Débito</option><option value="credito" selected>Crédito</option></select></label>
      <label id="mqParcL">Parcelas desejadas pelo cliente<select id="mqParc">${Array.from({ length: 18 }, (_, i) => `<option value="${i + 1}" ${i + 1 === 3 ? "selected" : ""}>${i === 0 ? "À vista (1x)" : i + 1 + "x"}</option>`).join("")}</select></label>
      <label id="mqCirL">Procedimento cirúrgico?<select id="mqCir"><option value="nao">Não</option><option value="sim">Sim</option></select><span class="muted small">Cirurgia acima de R$ 3.000,00 pode ter desconto maior.</span></label>
      <label id="mqBandL">Bandeira do cartão<select id="mqBand"><option value="vm">Visa ou Master</option><option value="elo">Elo</option><option value="outras">Hipercard e outras</option></select><span class="muted small">As taxas mudam um pouco por bandeira.</span></label></div>
    <div class="mq-res" id="mqOut"></div></div>`;
  const ligarVenda = () => {
    const calc = () => {
      const forma = $("#mqForma").value, tipo = $("#mqTipo").value;
      $("#mqParcL").style.display = forma === "credito" ? "" : "none"; $("#mqBandL").style.display = forma === "pix" || forma === "dinheiro" ? "none" : ""; $("#mqCirL").style.display = tipo !== "conv" && (forma === "pix" || forma === "dinheiro") ? "" : "none";
      const r = calcularVenda({ tipo, valor: $("#mqVal").value, forma, parcelas: $("#mqParc").value, band: $("#mqBand").value, cirurgia: $("#mqCir").value === "sim" });
      if (r.erro) { $("#mqOut").innerHTML = `<p>${r.erro}</p>`; return; }
      const m = r.maq ? MAQ[r.maq] : null, v = Number($("#mqVal").value);
      let h = `<div class="mq-usar"><span class="muted small">USE ESTA MAQUININHA</span><div class="mq-nome" style="border-left:10px solid ${m ? m.cor : "#999"}">${esc(r.maqNome)}</div>${m?.sub ? `<div class="muted small">${esc(m.sub)}</div>` : ""}</div>
        <div class="mq-kv"><div><span>Quem paga a taxa</span><b style="color:${r.quem === "cliente" ? "#8a5a00" : "#1b7a43"}">${r.quem === "cliente" ? "O cliente" : "A clínica"}</b></div><div><span>Cobrar do cliente</span><b>${brl(r.total)}</b></div>`;
      if (forma === "credito" && r.n > 1) h += `<div><span>Parcelas</span><b>${r.n}x de ${brl(r.total / r.n)}</b></div>`;
      if (forma !== "pix" && forma !== "dinheiro") { h += `<div><span>Taxa aplicada</span><b>${pct(r.taxa)}</b><span class="small">${esc(r.taxaNome)}</span></div>`; h += r.quem === "clinica" ? `<div><span>Custo para a clínica</span><b>${brl(r.custo)}</b></div>` : `<div><span>Taxa repassada</span><b>${brl(r.total - v)}</b></div>`; }
      h += `</div>`;
      if (r.fala) h += `<div class="aviso-info"><b>O que dizer ao cliente:</b> ${esc(r.fala)}</div>`;
      h += `<p class="muted">${esc(r.detalhe)}</p>`;
      if (r.desc.pct) { const d = (v * r.desc.pct) / 100; h += `<div class="aviso-info"><b>Desconto, somente se o cliente pedir:</b> ${esc(r.desc.texto)} Abatimento de ${brl(d)}, valor final de <b>${brl(v - d)}</b>.</div>`; } else h += `<p class="muted small">${esc(r.desc.texto)}</p>`;
      r.avisos.forEach((a) => (h += `<div class="aviso-av">${esc(a)}</div>`));
      $("#mqOut").innerHTML = h;
    };
    ["mqTipo", "mqVal", "mqForma", "mqParc", "mqBand", "mqCir"].forEach((id) => { $("#" + id).oninput = calc; $("#" + id).onchange = calc; }); calc();
  };

  async function tela(v) {
    const abas = [["regras", "📘 Regras"], ["taxas", "📊 Taxas"], ["venda", "🧮 Realizar venda"], ["descontos", "🏷 Descontos"]];
    v.innerHTML = `<div class="barra"><h2>Maquininhas da clínica</h2></div><p class="muted small">Qual maquininha usar, quanto ela cobra e como receber cada pagamento. Guia atualizado em 18/12/2026.</p>
      <div class="tabs">${abas.map(([k, n]) => `<button class="btn ${aba === k ? "primary" : ""}" data-aba="${k}">${n}</button>`).join("")}</div><div id="mqCorpo"></div>`;
    $("#mqCorpo").innerHTML = aba === "regras" ? htmlRegras() : aba === "taxas" ? htmlTaxas() : aba === "descontos" ? htmlDescontos() : formVenda();
    if (aba === "venda") ligarVenda();
    v.querySelectorAll("[data-aba]").forEach((b) => (b.onclick = () => { aba = b.dataset.aba; tela(v); }));
  }
  // Calculadora em janela (usada no orçamento): já vem com o valor e o tipo
  function abrirCalculadora(valor, tipo = "part") {
    abrirModal("🧮 Como receber este pagamento", formVenda({ valor: Number(valor || 0).toFixed(2), tipo }), async () => {}, "Fechar");
    ligarVenda();
  }
  return { telas: { taxas: tela }, abrirCalculadora };
}
