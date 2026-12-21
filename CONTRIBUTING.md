# Contribuir com o Marus AI

Comece usando o modo manual ou o teste de agendamento. O projeto usa Node.js 24+ e os testes funcionam sem chaves.

## Uma primeira contribuição útil

1. Confira se já existe uma discussão sobre o problema. Descreva um comportamento reproduzível com dados fictícios.
2. Em uma cópia do projeto, crie uma branch curta, por exemplo `git switch -c melhorar-mensagem-de-erro`.
3. Faça uma alteração por vez. Se afetar a integração, inclua uma resposta simulada ou um teste de erro. Evite exemplos que exijam contas pagas.
4. Rode `node --test`. Para mudanças de interface, confira navegação por teclado, um celular de tela estreita e a retomada de rascunhos.
5. Revise `git status --short` e `git diff --cached`. Remova chaves, dados pessoais, bases locais e respostas de clientes antes de confirmar as alterações.
6. Na proposta de alteração, descreva o problema, como reproduzi-lo e como você verificou a solução. Indique o que ainda precisa de validação.

Para sugestões de novos modelos de tarefa, inclua o pedido completo em português, o resultado esperado e pelo menos um caso em que um iniciante poderia se confundir. Para problemas com dados sensíveis, siga [SECURITY.md](SECURITY.md).

As contribuições de código seguem a licença MIT do projeto. Preserve os avisos de componentes de terceiros.
