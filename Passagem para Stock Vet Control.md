# Passagem para Stock Vet Control

Leia esse arquivo. O site de agendamento é um projeto Firebase separado do Vet Control. Os pedidos devem aparecer na tela Pedidos da agenda do Vet Control, e os funcionários só usam o Vet Control. Dá para fazer assim?

## Como eu imagino

- **Site de agendamento** (projeto Firebase `agendamento-vetplus`, repositório OmniVet/AgendamentoVetplus): o cliente só cria pedidos e só vê horários livres. Não vê agenda nem dados de outros clientes.
- **Vet Control** (projeto Firebase `vetcontrol-2026`, privado): os dados reais da clínica ficam só aqui. Os dois projetos não se misturam.
- **Ligação:** o Vet Control abre um segundo app Firebase para o projeto do site e lê `pedidos` em tempo real, usando uma conta técnica "ponte" guardada só para o master (nunca no código nem no repositório).
- **Tela "Pedidos"** dentro da Agenda de consultas do Vet Control: mostra data, hora, serviços, plano, tutor, pets, estimativa e pedido de sala. A equipe confirma, recusa ou remarca.
  - Confirmar: copia tutor, paciente e horário para o Vet Control (tutor novo vai para Pré-cadastrados) e marca o pedido como confirmado no projeto do site.
  - Recusar ou cancelar: marca o pedido e apaga as `reservas` dele, para o horário voltar a ficar livre no site.
- **Horários livres:** o Vet Control publica para o site só a disponibilidade (dia, sala, hora livre), sem nomes, calculada pela Escala de profissionais, bloqueios e feriados. O site mostra poucas opções por dia, sempre coladas ao que já foi marcado, para não deixar horário quebrado.
- **Funcionários:** usam só o Vet Control. Nunca abrem o console do Firebase. Só o master mexe no Firebase.

## O que o Vet Control já tem

Agenda de consultas (semana e dia por sala), bloqueio e feriado, durações por serviço, Escala de profissionais (Particular ou Plano), alertas de focinheira e caixa de transporte, Tutores e animais (Cadastrados e Pré-cadastrados), Mensagens do dia.

## Ligação com o OmniVet (Internamento Plus)

Outra ligação, à parte. Só pacientes e tutores, nada de agenda nem prontuário. O Vet Control é a base principal; óbito vale para os dois lados. Fica para depois.

## O que falta decidir

1. Quantas opções de horário por dia o site mostra (2 ou 3).
2. Consulta que passaria do almoço (12h às 14h): pode aparecer ou não.
3. Antecedência mínima e até quantos dias à frente o cliente pode marcar.
4. Conta técnica "ponte": criada pelo master no projeto do site.
