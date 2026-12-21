# Marus AI

**Versão 0.2.0** · [Instalação em servidor](docs/NUVEM.md) · [Controle de custos](docs/CUSTOS.md) · [Mudanças](CHANGELOG.md)

**Uma tarefa, três etapas de trabalho.** O Marus organiza pedidos e respostas entre OpenAI, Anthropic e Google. A primeira IA planeja, a segunda produz uma versão e a terceira revisa o material e entrega o resultado completo em texto.

Por exemplo, peça uma aventura para uma mesa de RPG. O plano pode incluir pistas independentes. A segunda etapa escreve a missão e a terceira confere se o grupo consegue resolver o mistério por caminhos diferentes. Em **Configurar** você escolhe quem assume cada etapa, inclusive repetindo um serviço.

| Modo | Como funciona | O que você precisa |
| --- | --- | --- |
| Demonstração | Abre a aventura “O sino submerso”, com respostas de exemplo | Só o painel |
| Manual | Você copia cada pedido, usa a conversa da sua escolha e cola a resposta | Acesso aos serviços que escolher |
| Automático | O servidor chama as APIs, em sequência, agora ou na data agendada | Servidor ativo, internet e chaves da equipe |

## Primeiro uso

1. Instale [Node.js 24 LTS ou superior](https://nodejs.org/pt-br/). Extraia a pasta do projeto se veio em ZIP.
2. No Windows, abra **Iniciar-Windows.cmd**. Em qualquer sistema, você também pode abrir o terminal na pasta que contém este guia e executar o comando abaixo. O projeto usa apenas módulos nativos. Não é preciso instalar pacotes.

```sh
node iniciar.mjs
```

3. No mesmo computador, abra [http://127.0.0.1:4411](http://127.0.0.1:4411). Se você trocou a porta, use o endereço mostrado no terminal.
4. Clique em **Ver demonstração**. Para conferir a fila sem usar créditos, escolha **Integrações → Testar agendamento** e defina um horário alguns minutos à frente. Feche a aba, deixe o terminal aberto e volte ao **Histórico** após o horário marcado.

Um aviso do Node sobre SQLite experimental pode aparecer em certas versões. Encerre o servidor com Ctrl+C. Abrir o arquivo HTML diretamente pelo gerenciador de arquivos não inicia o servidor.

## Quero usar meus próprios pedidos

Em **Fluxos**, escreva uma tarefa ou selecione um dos três modelos. **Anexar texto** acrescenta o conteúdo de um arquivo .txt ou .md ao pedido. O total é de 6.000 caracteres. Confira se o texto não contém dados confidenciais.

No modo manual, selecione **Iniciar fluxo → Copiar pedido**. Abra a IA indicada, envie o pedido e cole a resposta no Marus. Repita o processo até a revisão. O limite é de 32.000 caracteres por resposta. Ao final, use **Copiar** para obter o resultado ou **Baixar .txt** para guardar todo o fluxo.

O modo manual e a demonstração guardam os textos no navegador atual. Outro navegador, outra origem ou outro aparelho têm históricos independentes. Limpar os dados locais do site apaga esses registros.

## Como configurar as APIs

Crie uma cópia de `.env.example` chamada `.env` ao lado de `iniciar.mjs`. Use um editor de texto simples. No Windows, confirme que o nome não terminou em .txt. Preencha apenas as chaves necessárias e reinicie o servidor.

| Empresa | Variável | Onde obter a chave | Modelo inicial |
| --- | --- | --- | --- |
| OpenAI | OPENAI_API_KEY | [API keys](https://platform.openai.com/api-keys) | gpt-5.4-mini |
| Anthropic | ANTHROPIC_API_KEY | [Console](https://platform.claude.com/settings/keys) | claude-haiku-5-5 |
| Google | GEMINI_API_KEY | [AI Studio](https://aistudio.google.com/apikey) | gemini-3.5-flash-lite |

A disponibilidade depende da conta. Modelos sem tarifa cadastrada ficam indisponíveis no modo automático. Para configurar um modelo suportado, use OPENAI_MODEL, ANTHROPIC_MODEL ou GEMINI_MODEL. As variáveis do sistema prevalecem sobre as do arquivo. A indicação “Chave presente” confirma apenas o preenchimento. O Marus só faz uma requisição ao provedor quando chega a hora de uma tarefa autorizada.

**Custos.** Confira a cobrança das APIs antes de ativar. O acesso ao aplicativo de conversa e o acesso pela API podem ter condições distintas. O fluxo envia o objetivo e as respostas anteriores às empresas escolhidas. Reserva até três requisições por execução, cada uma com até 2.400 tokens de saída por padrão. Esse limite exclui a entrada e não é um teto de gastos em dinheiro. Ajuste MARUS_OUTPUT_TOKENS entre 256 e 8192 e configure limites no provedor quando disponíveis.

Em **Fluxos**, selecione **Automático**, descreva o objetivo e clique em **Revisar e agendar**. Confira os modelos, o horário e o envio de dados antes de confirmar. Deixe o horário em branco para começar agora. A hora exibida é a do dispositivo no momento da seleção.

## Controle de custos

Em **Custos**, simule as três etapas sem usar créditos. No servidor, o Marus também acompanha o uso informado pelas APIs e as reservas do dia. Comece com os limites sugeridos de US$ 0,10 por fluxo e US$ 1 por dia UTC. Você pode alterá-los em .env ou definir um deles como zero para suspender chamadas. A fatura é a do provedor. Veja os [preços, cálculos e limites da proteção](docs/CUSTOS.md).

## O que acontece durante a noite

- O servidor processa um fluxo por vez. Você pode fechar a aba. Para desligar o computador pessoal e continuar a fila, instale o projeto em um [servidor Linux com Docker Compose ou systemd](docs/NUVEM.md). Em uma instalação local, o computador precisa permanecer ligado e acordado.
- Cada agendamento dispara uma única vez. Cabem até 20 tarefas ativas ou pendentes. A janela de agendamento é de até 366 dias.
- Se o servidor voltar com atraso de até 15 minutos, tarefas pendentes ainda podem iniciar. Após esse prazo, o Marus interrompe a tarefa automática e pede novo agendamento. O mesmo vale para uma mudança de modelo ou limite.
- Se uma etapa falhar ou uma execução em andamento for interrompida por reinício, o histórico mostra a falha e mantém as etapas salvas. Não há repetição automática. Cancelar não estorna uma requisição já enviada. Voltar ao editor inicia um fluxo novo quando você confirmar.
- O Marus produz texto, inclusive sugestões de código. Não executa comandos gerados, altera arquivos do usuário, publica no GitHub ou envia mensagens ao Discord por conta própria.

## Privacidade e limites

Na instalação local, a pasta `.marus/` guarda a fila e os resultados em SQLite. O histórico e o arquivo de chaves ficam em texto legível para quem tiver acesso local. Use um computador de confiança. A instalação nativa e a porta publicada pelo Compose ficam restritas a 127.0.0.1. Não exponha essa porta à internet. **Nunca envie .env, .marus, o histórico ou chaves para o GitHub ou para um chat.** Consulte [Segurança](SECURITY.md).

## Desenvolvimento

Execute `node --test` para testar o projeto sem credenciais. Os testes usam servidores locais temporários e respostas simuladas dos provedores. Veja o [guia de contribuição](CONTRIBUTING.md), a [arquitetura](docs/ARQUITETURA.md) e o [plano de evolução](docs/PLANO.md).

Referências técnicas dos conectores disponíveis em [OpenAI Responses](https://developers.openai.com/api/docs/quickstart), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) e [Gemini generateContent](https://ai.google.dev/api/generate-content).

## Licença

O código do projeto está sob a [licença MIT](LICENSE). Os ícones de interface derivados do Lucide têm [avisos próprios](web/NOTICE.txt). Marcas e nomes dos provedores identificam os serviços correspondentes. Este é um projeto independente.
