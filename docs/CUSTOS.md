# Estimativa e controle de custos

Em **Custos**, use a equipe do editor para simular o valor de um fluxo, de um dia e de 30 dias. O formulário começa com o rascunho atual ou um exemplo de RPG. O simulador roda no navegador e não envia o texto aos provedores.

## Preços de referência

Tarifas de texto padrão em dólares por milhão de tokens no nível pago, consultadas em 21/12/2026. Os links abrem os preços dos respectivos provedores.

| Modelo | Entrada nova | Leitura de cache | Saída |
| --- | ---: | ---: | ---: |
| [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | 0,75 | 0,075 | 4,50 |
| [claude-haiku-5-5](https://platform.claude.com/docs/en/models/haiku-5-5/overview) até 100 mil tokens de entrada | 0,10 | 0,01 | 0,50 |
| claude-haiku-5-5 acima de 100 mil | 0,50 | 0,05 | 2,50 |
| [gemini-3.5-flash-lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) | 0,30 | 0,03 | 2,50 |

O consumo da OpenAI inclui o cache na entrada. O Marus separa essa parte antes de calcular a tarifa. Na Anthropic, soma os campos de entrada, leitura e escrita. Para Claude, gravações de 5 minutos e 1 hora custam 1,25 e 2 vezes o preço de entrada, respectivamente. No Gemini, os tokens de raciocínio são somados aos de saída.

## Antes da execução

O simulador aproxima a entrada como um token por três bytes UTF-8 mais 48 tokens de margem. Para cada etapa anterior, inclui 1,25 vez a quantidade de saída escolhida, pois os tokenizadores podem variar. Considera a saída completa em todas as etapas e não prevê descontos de cache. A regra é uma aproximação. A quantidade real pode ser menor ou maior.

Os limites padrão ficam em .env. Após editar, reinicie o serviço.

| Variável | Valor inicial | Finalidade |
| --- | ---: | --- |
| MARUS_FLOW_USD | 0.10 | Limite preventivo de um fluxo |
| MARUS_DAILY_USD | 1.00 | Limite de todas as execuções no servidor por dia UTC |
| MARUS_OUTPUT_TOKENS | 2400 | Quantidade máxima solicitada por etapa |

Valores monetários aceitam ponto ou vírgula e até seis casas decimais. Defina um dos dois limites em zero para pausar novos fluxos de API. Você pode continuar no modo manual ou na demonstração. Para adicionar um modelo, cadastre seu identificador e preço em web/costs.js, revise a normalização do consumo, atualize a data e os testes. O servidor bloqueia modelos sem preço conhecido.

## Durante e depois da execução

1. O servidor recalcula a estimativa e confere a autorização ao criar a tarefa. Ao iniciar, revalida o limite disponível, os modelos e a versão das tarifas. Agendar outros fluxos não garante saldo.
2. Antes de cada envio, o Marus reserva um valor preventivo usando um token por byte do pedido mais 128 tokens de margem e o limite de saída. Como as respostas anteriores já são conhecidas, o valor pode superar a simulação inicial. Se faltarem recursos, a fila para e mantém as etapas concluídas.
3. Ao receber as informações de consumo, o Marus troca a reserva pelo valor calculado. Em caso de consumo desconhecido, a reserva permanece no orçamento daquele dia. Cancelar uma chamada já enviada pode gerar cobrança. A data de referência é o início de cada chamada.
4. A aba Custos mostra a situação ao abrir. Para atualizar o saldo após uma execução, abra-a novamente. Consulte também **Histórico → Custos deste fluxo**. Excluir a tarefa remove os textos da fila, preservando o registro contábil sem prompts ou respostas.

As contas usam inteiros em bilionésimos de dólar. A interface arredonda apenas a exibição. Custos de hospedagem, impostos, créditos, descontos, preços regionais e alterações posteriores de tarifa não estão incluídos. O valor efetivo depende dos provedores. O Marus interrompe envios futuros quando necessário, mas não impede cobranças de pedidos já iniciados ou uso externo. Confira também os limites e as faturas de cada plataforma.
