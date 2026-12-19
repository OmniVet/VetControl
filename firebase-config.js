// ⚙️ COLE AQUI a configuração do seu projeto Firebase
// (Console Firebase > Configurações do projeto > Seus apps > App da Web)
export const firebaseConfig = {
  apiKey: "AIzaSyCR0jOcUBkGHK6MLKiLc4mmTHzG8WtmkEc",
  authDomain: "vetcontrol-2026.firebaseapp.com",
  projectId: "vetcontrol-2026",
  storageBucket: "vetcontrol-2026.firebasestorage.app",
  messagingSenderId: "47779635314",
  appId: "1:47779635314:web:4980d1370c6a8dd200e2eb"
};

// E-mail do usuário MASTER (você). O primeiro login com este e-mail vira master.
// Use o MESMO e-mail no arquivo firestore.rules.
export const MASTER_EMAIL = "vetplusespecialidades@gmail.com";

// Listas editáveis
// Categorias = abas da planilha da clínica
export const DISTRIBUIDORAS = [
  "Hospitalar Humano",
  "Veterinário",
  "Distribuidora Odontológica",
  "Especiais e Oncológicos",
  "Distribuidora de Medicamentos Especiais",
  "Insumos Especiais (Medwell)",
  "Limpeza e Escritório",
  "Outros Custos"
];
export const MEDIDAS = ["Unidade", "Caixa", "Saco", "Pacote", "Frasco", "Frasco-ampola", "Ampola", "Flaconete", "Bolsa", "Rolo", "Galão", "Litro", "Kit"];
export const SALAS = [
  { id: "coleta", nome: "Sala de Coleta" },
  { id: "imagem", nome: "Sala de Imagem" },
  { id: "internamento", nome: "Internamento" },
  { id: "centro_cirurgico", nome: "Centro Cirúrgico" },
  { id: "instrumental", nome: "Sala de Instrumental Cirúrgico" },
  { id: "limpeza_material", nome: "Sala de Limpeza de Material" },
  { id: "geladeira_vacina", nome: "Geladeira de Vacina" },
  { id: "geladeira_especiais", nome: "Geladeira de Medicamentos Especiais (quimioterápicos)" }
];
export const DIAS_ALERTA_VALIDADE = 30;

// Sugestão automática de estoque mínimo/ideal (análise das saídas dos últimos 90 dias, sem IA: conta simples e conferível)
// Mínimo sugerido = consumo médio por dia × DIAS_COBERTURA_MINIMO (prazo de entrega + folga). Ideal = × DIAS_COBERTURA_IDEAL.
export const DIAS_ANALISE = 90;
export const DIAS_COBERTURA_MINIMO = 15;
export const DIAS_COBERTURA_IDEAL = 30;

// Busca automática de foto dos produtos (Google Programmable Search, busca de imagens: 100 buscas grátis por dia).
// Chave: https://console.cloud.google.com/apis/library/customsearch.googleapis.com · Mecanismo (cx): https://programmablesearchengine.google.com (ative "Pesquisa de imagens" e "Pesquisar na web toda").
export const GOOGLE_CSE_KEY = "";
export const GOOGLE_CSE_CX = "";

// Catálogo de exames (edite à vontade)
// Grupo "Imagem": pede quem realizou e quem vai laudar. Demais grupos: pede o laboratório.
export const EXAMES = {
  "Imagem": ["Ultrassonografia abdominal", "Raio-X", "Eletrocardiograma", "Ecocardiograma", "Tomografia"],
  "Sangue": ["Hemograma completo", "Bioquímico", "Perfil renal", "Perfil hepático", "Glicemia", "Coagulograma", "Hemogasometria", "Teste rápido (FIV/FeLV)", "Teste rápido (Cinomose/Parvovirose)", "Teste rápido (Erliquiose/Leishmaniose)"],
  "Fezes e urina": ["Coproparasitológico", "Urinálise"],
  "Citologia / outros": ["Citologia", "Histopatológico", "Cultura e antibiograma"]
};
export const LABORATORIOS = ["VETER", "VETEX", "LIAN", "LAFORVET", "IFVET", "TECSA", "LAB VETPLUS", "CDV", "LABMIL"];
export const CONVENIOS = ["Pet Love", "Dog Life", "A Pet", "Top Pet", "Plamev"];
// Sugestão inicial do catálogo (botão "Importar sugestão" na aba Catálogo). Depois tudo é editado pelo sistema.
export const CATALOGO_INICIAL = [
  ["Perfil renal", "Laboratorial", "VETER"], ["Hemograma completo", "Laboratorial", "TECSA"], ["Bioquímico", "Laboratorial", "TECSA"],
  ["Perfil hepático", "Laboratorial", "VETER"], ["Urinálise", "Laboratorial", "TECSA"], ["Coproparasitológico", "Laboratorial", "LAB VETPLUS"],
  ["Citologia", "Laboratorial", "LAFORVET"], ["Histopatológico", "Laboratorial", "LAFORVET"], ["Cultura e antibiograma", "Laboratorial", "CDV"],
  ["Ultrassonografia abdominal", "Imagem", ""], ["Raio-X", "Imagem", ""], ["Eletrocardiograma", "Imagem", ""], ["Ecocardiograma", "Imagem", ""]
];
// "Origem" das planilhas (pode digitar outras na hora)
export const ORIGENS = ["PARTICULAR", "PETLOVE", "PETTOP", "A.PET", "DOGLIFE", "PETLOVE/PARTICULAR", "PETLOVE/LOC. SALA"];
// Cabeçalho dos documentos impressos
// Dados que saem no cabeçalho dos laudos. Logo: arquivo logo-vetplus.png na pasta do sistema.
export const CLINICA = { nome: "VetPlus Especialidades", cnpj: "55.756.520/0001-10", endereco: "Rua José Cândido, 810, Monte Castelo – Fortaleza/CE – CEP 60325-490", telefone: "(85) 98171-5342", whatsapp: "(85) 98171-5342", logoLaudo: "logo-vetplus.png" };
export const DIAS_SEM_USO = 60; // alerta de produto parado
export const STATUS_EXAME = ["Solicitado", "Coletado", "Enviado ao laboratório", "Resultado disponível", "Entregue ao tutor", "Cancelado"];
export const STATUS_REPOSICAO = ["Pendente", "Em andamento", "Atendida", "Recusada"];

// Inventário / patrimônio
export const INV_CATEGORIAS = ["Móveis", "Equipamento médico-veterinário", "Eletrônicos / informática", "Eletrodomésticos", "Instrumental cirúrgico", "Utensílios", "Decoração", "Outros"];
export const INV_LOCAIS = ["Consultório 1", "Consultório 2", "Consultório 3", "Sala de Imagem", "Almoxarifado", "Gerência", "Banheiro", "Sala de Estoque", "Internamento", "Centro Cirúrgico", "Sala de Esterilização", "Sala de Instrumentais", "Copa", "Lavanderia", "Recepção", "Área Externa"];
export const INV_ESTADO = ["Novo", "Bom", "Regular", "Precisa de manutenção", "Em manutenção"];

// IA para ler as quantidades das notas ("CX C/ 100 SERINGA 1ML" -> 100 unidades)
// Chave gratuita em https://aistudio.google.com/apikey . Restrinja a chave ao domínio do seu site (veja o README).
export const GEMINI_API_KEY = "";
export const GEMINI_MODEL = "gemini-2.5-flash";

// Orçamentos: tabelas de preço. Um preço vazio numa tabela de plano = serviço NÃO coberto -> cobrado como PARTICULAR.
export const TABELAS_PRECO = ["PARTICULAR", "SOCIAL", "PETLOVE", "PETTOP", "A.PET", "DOGLIFE"];
export const CATEGORIAS_SERVICO = ["Consulta", "Cirurgia", "Anestesia", "Exames", "Internação", "Medicação", "Materiais", "Vacinas", "Outros"];
export const VALIDADE_ORCAMENTO_DIAS = 7;

// Vacinas: reforço padrão em dias (pode mudar na hora de lançar, ex.: filhote 21 dias)
// Tipos de vacina (cor da etiqueta no cartão e reforço padrão em dias)
export const VACINAS = [
  { nome: "V8 (virose de cães)", especie: "Canina", reforcoDias: 365, cor: "#1976d2" },
  { nome: "V10 (virose de cães)", especie: "Canina", reforcoDias: 365, cor: "#1565c0" },
  { nome: "V3 (virose de gatos)", especie: "Felina", reforcoDias: 365, cor: "#00897b" },
  { nome: "V4 (virose de gatos)", especie: "Felina", reforcoDias: 365, cor: "#00796b" },
  { nome: "V5 (virose de gatos)", especie: "Felina", reforcoDias: 365, cor: "#00695c" },
  { nome: "FeLV (leucemia felina)", especie: "Felina", reforcoDias: 365, cor: "#6a1b9a" },
  { nome: "Antirrábica", especie: "Ambas", reforcoDias: 365, cor: "#c62828" },
  { nome: "Tosse dos canis (gripe canina)", especie: "Canina", reforcoDias: 365, cor: "#ef6c00" },
  { nome: "Giárdia", especie: "Canina", reforcoDias: 365, cor: "#2e7d32" },
  { nome: "Leishmaniose", especie: "Canina", reforcoDias: 365, cor: "#6d4c41" }
];
// Nomes comerciais (aparecem na etiqueta do cartão). tipo = nome do tipo acima.
const V = (tipo, lista) => lista.map(([produto, fabricante]) => ({ tipo, produto, fabricante }));
export const VACINAS_COMERCIAIS = [
  ...V("V10 (virose de cães)", [["Vanguard Plus", "Zoetis"], ["Recombitek V10", "Boehringer Ingelheim"], ["Providean Viratec V10", "Agener União / Tecnovax"], ["Nobivac V10", "MSD Saúde Animal"], ["Canigen V10", "Virbac"], ["Duramune Max 10", "Elanco"]]),
  ...V("V3 (virose de gatos)", [["Felocell 3", "Zoetis"], ["Purevax RCP", "Boehringer Ingelheim"], ["Nobivac Tricat Trio", "MSD Saúde Animal"], ["Feligen CRP", "Virbac"]]),
  ...V("V4 (virose de gatos)", [["Felocell 4", "Zoetis"], ["Felocell CVR-C", "Zoetis"], ["Purevax RCPCh", "Boehringer Ingelheim"], ["Nobivac Feline 4", "MSD Saúde Animal"]]),
  ...V("V5 (virose de gatos)", [["Purevax RCPCh FeLV", "Boehringer Ingelheim"]]),
  ...V("FeLV (leucemia felina)", [["Purevax FeLV", "Boehringer Ingelheim"], ["Felocell FeLV", "Zoetis"], ["Leucogen", "Virbac"]]),
  ...V("Antirrábica", [["Defensor", "Zoetis"], ["Rabisin", "Boehringer Ingelheim"], ["Nobivac Rabies", "MSD Saúde Animal"], ["Rabigen", "Virbac"], ["Canigen Raiva", "Virbac"]]),
  ...V("Tosse dos canis (gripe canina)", [["Bronchi-Shield III", "Zoetis"], ["Vanguard i III", "Zoetis"], ["Vanguard B Oral", "Zoetis"], ["Bronchiguard", "Zoetis"], ["Nobivac KC", "MSD Saúde Animal"], ["Nobivac RESPIRA Bb", "MSD Saúde Animal"], ["Pneumodog", "Boehringer Ingelheim"], ["Defense Bronch", "Dechra"]]),
  ...V("Giárdia", [["GiardiaVax", "Zoetis"]])
];

export const DIAS_A_VENCER = 15;
// Portal do tutor (login por CPF). Não precisa existir: é só o formato interno do login.
export const DOMINIO_TUTOR = "tutor.vetcontrol.app";
export const TIPOS_AMBULATORIO = ["Check-up", "Exame", "Consulta", "Medicação", "Curativo", "Retorno"];

// Critérios da avaliação do time (notas de 1 a 5). A confirmar/editar pela gestão.
export const CRITERIOS_AVALIACAO = ["Cumprimento da rotina", "Qualidade do trabalho", "Pontualidade e presença", "Trabalho em equipe", "Comunicação e atendimento", "Iniciativa e organização"];

// Cargos. "clt: true" = entra na presença (ponto) e nas avaliações do time. Médicos veterinários são sempre PJ: ficam de fora.
export const CARGOS = [
  { id: "medico", nome: "Médico(a) veterinário(a) (PJ)", clt: false },
  { id: "auxiliar", nome: "Auxiliar veterinário", clt: true },
  { id: "gerente", nome: "Gerente", clt: true },
  { id: "recepcao", nome: "Recepcionista", clt: true },
  { id: "assistente", nome: "Assistente operacional", clt: true },
  { id: "limpeza", nome: "Limpeza geral", clt: true },
  { id: "auxadm", nome: "Auxiliar administrativo", clt: false },
  { id: "proprietario", nome: "Proprietário(a)", clt: false },
  { id: "estagiario", nome: "Estagiário(a)", clt: false }
];

// Quem pode aparecer como "Realizado por" nos exames de imagem (médicos ou empresas). Edite à vontade.
export const EXECUTORES_IMAGEM = ["Dr. João Paulo", "Dr. Alisson", "Dr. Dheygo", "Dr. Rodrigo Noronha", "Dr. Martiniano", "Hernani Bezerra", "Inpulse"];
// Quem realiza exame de imagem na clínica e o que faz (ultrassom, raio-x, cardio). Na Requisição, ao escolher o exame, só aparecem os que fazem aquele tipo. Edite à vontade.
export const PROFISSIONAIS_IMAGEM = [
  { nome: "Dr. Rodrigo Noronha", faz: ["ultrassom"] },
  { nome: "Dr. Dheygo", faz: ["ultrassom"] },
  { nome: "Dr. Alisson", faz: ["raio-x"] },
  { nome: "Dr. João Paulo", faz: ["raio-x"] },
  { nome: "Dr. Martiniano", faz: ["cardio"] }
];
// Exames de imagem disponíveis no início (a lista pode crescer depois no Catálogo de exames)
// Exames de imagem detalhados que aparecem na lista da Requisição (um para cada profissional). Edite à vontade.
export const EXAMES_IMAGEM_DETALHE = ["Ultrassom abdominal", "Ultrassom gestacional", "Raio-X tórax", "Raio-X laringe", "Raio-X abdome", "Raio-X coluna", "Raio-X membros", "Elastografia"];
export const EXAMES_IMAGEM = ["Raio-X", "Ultrassom", "Eletrocardiograma", "Ecocardiograma", "Pressão arterial"];

// E-mail do atendimento VetPlus: o botão "Enviar por e-mail" do laudo abre o e-mail já endereçado para ele. Preencha aqui.
export const EMAIL_ATENDIMENTO = "atendimentovetplus@gmail.com";
export const EMAIL_DOCUMENTOS = "vetplusespecialidades@gmail.com"; // documentos e apontamentos do time

// Laboratórios aceitos para exames de PLANO DE SAÚDE (lançados um por um). Vazio = qualquer laboratório. Ex.: ["VETEX", "VETER"]
export const LABS_PLANO = [];

// Lista de quimioterápicos para a agenda do paciente (editável). "cada" = intervalo sugerido entre sessões, em dias.
// Todos os intervalos e vias são SUGESTÕES: confira com o oncologista de cada caso (dá para mudar na hora de lançar).
export const QUIMIOTERAPICOS = [
  // Injetáveis (via = como é feito; cada = intervalo sugerido entre sessões, em dias)
  { nome: "Vincristina", cada: 7, via: "IV" }, { nome: "Vimblastina (vinblastina)", cada: 14, via: "IV" }, { nome: "Vinorelbina", cada: 7, via: "IV" },
  { nome: "Doxorrubicina", cada: 21, via: "IV" }, { nome: "Epirrubicina", cada: 21, via: "IV" }, { nome: "Mitoxantrona", cada: 21, via: "IV" },
  { nome: "Carboplatina", cada: 21, via: "IV" }, { nome: "Cisplatina", cada: 21, via: "IV", aviso: "Atenção: cisplatina é tóxica para gatos (não usar em felinos)." },
  { nome: "Paclitaxel", cada: 21, via: "IV" }, { nome: "Docetaxel", cada: 21, via: "IV" },
  { nome: "Ciclofosfamida", cada: 21, via: "IV" }, { nome: "Ifosfamida", cada: 21, via: "IV" },
  { nome: "Gencitabina", cada: 7, via: "IV" }, { nome: "Dacarbazina (DTIC)", cada: 21, via: "IV" }, { nome: "Actinomicina D (dactinomicina)", cada: 21, via: "IV" },
  { nome: "Metotrexato", cada: 7, via: "IV" }, { nome: "Bleomicina", cada: 7, via: "IV" }, { nome: "L-asparaginase", cada: 7, via: "IM / SC" },
  // Orais (feitos/entregues na clínica)
  { nome: "Lomustina (CCNU)", cada: 21, via: "Oral" }, { nome: "Clorambucil", cada: 14, via: "Oral" }
];

// Prazo (em dias corridos, contados da coleta ou da realização) para o laudo/resultado ficar pronto. A primeira linha que casar com o nome do exame vale.
// Exame que não casar com nenhuma linha não entra na cobrança. Edite à vontade (termos = pedaços do nome do exame).
export const PRAZOS_LAUDO = [
  { nome: "Histopatológico", dias: 12, termos: ["histopat", "anatomopat", "biopsia"] },
  { nome: "Raio-X", dias: 2, termos: ["raio", "rx", "radiograf"] },
  { nome: "Ultrassom", dias: 2, termos: ["ultrass", "usg", "elastograf", "ecografia"] },
  { nome: "Sorologia", dias: 5, termos: ["sorolog", "anticorpo", "igg", "igm", "titula", "elisa", "leishman", "ehrlic", "erliq", "cinomose", "leptospir", "brucel", "toxoplas", "neospor", "babes", "felv", "fiv", "4dx", "snap"] },
  { nome: "Hemograma, bioquímica e sangue", dias: 2, termos: ["hemograma", "bioquim", "ureia", "creatinina", "alt", "tgp", "ast", "tgo", "fosfatase", "ggt", "glicose", "colesterol", "trigliceride", "albumina", "proteina", "bilirrub", "amilase", "lipase", "cpk", "calcio", "fosforo", "sodio", "potassio", "magnesio", "gasometria", "perfil", "coagul", "leucograma", "plaqueta", "eletrolito", "uréia"] }
];

// Regras de recebimento mostradas no orçamento (editáveis). Valores de maquininha NÃO ficam aqui: ficam em Taxas de maquininha.
export const DESCONTO_AVISTA = { pedido: 5, maximo: 7 }; // % só se o cliente PEDIR, à vista (Pix ou espécie); débito não conta como Pix
export const REGRAS_RECEBIMENTO = {
  particular: [
    "Todos os serviços são pagos na recepção ANTES de serem executados: não há como fazer a cirurgia e pagar depois.",
    `Pix ou espécie: desconto de ${DESCONTO_AVISTA.pedido}% somente se o cliente pedir (se insistir, até ${DESCONTO_AVISTA.maximo}% pagando tudo à vista). Débito não conta como Pix.`,
    "Cartão de crédito e débito: sem desconto. O parcelamento é sobre o valor TOTAL, e cada parcela corresponde a esse total parcelado (veja Taxas de maquininha).",
  ],
  plano: [
    "Plano de saúde não tem desconto: vale o valor que o plano repassa.",
    "Anestesia e cirurgia: ou tudo pelo plano, ou tudo particular. Não se mistura (anestesia pelo plano e cirurgia particular, ou o contrário). A exceção é o histopatológico, que o plano trata só como exame.",
    "Adicional de anestesia (mais de um procedimento cirúrgico): sempre particular, pago por fora, mesmo que o resto seja pelo plano.",
    "Coparticipação e parcelamentos seguem a tabela de maquininha do plano (os parcelamentos são bem menores).",
    "Se o procedimento não for coberto pelo plano, todo ele é feito como particular.",
  ],
  histo: "Histopatológico é adicional, cobrado por peça retirada (ex.: castração de cão = 2 peças, com ou sem margem). Se aparecer nódulo a mais, é cobrado à parte.",
};
