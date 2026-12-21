# Como os pedidos circulam

O navegador prepara o objetivo e uma sequência de três provedores. A ordem padrão é OpenAI, Anthropic e Google. O usuário pode trocar cada posição independentemente.

| Etapa | O que recebe | O que entrega |
| --- | --- | --- |
| Planejamento | Objetivo original | Plano e critérios de revisão |
| Execução | Objetivo e plano | Primeira versão completa |
| Revisão | Objetivo, plano e primeira versão | Resposta final autônoma |

## Componentes

- `web/flow.js` define os papéis, os exemplos e a montagem do contexto. Tanto o modo manual quanto a fila usam a mesma função de preparação.
- `web/app.js` gerencia o editor, o histórico, a transferência manual, o agendamento e a exportação. Servir só a pasta web por HTTP disponibiliza a experiência manual. Ela usa armazenamento local e não inclui chaves.
- `iniciar.mjs` lê a configuração, abre a porta local e inicia a verificação periódica da fila.
- `src/server.mjs` entrega apenas os arquivos públicos permitidos. As operações de API exigem o cabeçalho X-Marus e verificam a origem nas alterações.
- `src/queue.mjs` registra cada execução, valida os dados antes das chamadas, controla cancelamentos e salva cada resposta antes de iniciar a próxima.
- `src/providers.mjs` monta as requisições aos destinos fixos e extrai os blocos de texto finais. A chave não entra no pedido textual. Os erros apresentados ao usuário omitem o corpo devolvido pelo provedor.
- `test/marus.test.mjs` verifica a fila, os contratos HTTP simulados e o servidor local.

- `web/costs.js` concentra tarifas e cálculo. `src/ledger.mjs` salva os valores antes e após cada chamada. Os valores permanecem disponíveis mesmo se a tarefa for apagada.
- `test/costs.test.mjs` cobre orçamento, normalização e falhas. A verificação local de saúde em GET /healthz executa uma consulta simples na base.
- `compose.yaml` e `deploy/marus-ai.service` oferecem dois modos independentes de manter a mesma fila em um servidor. Veja o [guia de instalação](NUVEM.md).

## Estados persistidos

Ao confirmar, o registro entra na fila como pending. O servidor seleciona o primeiro registro cujo horário chegou e muda para running. Após três respostas completas, muda para done. Uma falha leva a error e um cancelamento a cancelled. Um banco em modo exclusivo evita duas instâncias do servidor operando a mesma fila simultaneamente.

A verificação de chaves é local. Uma chave configurada não garante créditos nem suporte ao modelo. O tempo limite por requisição é de 150 segundos. Uma resposta truncada, filtrada ou sem texto utilizável interrompe o fluxo. Em um reinício, uma tarefa que já estava em andamento não é reenviada.

## Verificação com conta real

Escolha uma tarefa curta, sem informações pessoais. Confirme o acesso aos modelos nas três plataformas. Após autorizar o gasto, acompanhe a transição das três etapas no Histórico. Compare os registros de consumo nos provedores e confira se a revisão atende ao pedido original. Esse teste é separado dos testes automatizados.
