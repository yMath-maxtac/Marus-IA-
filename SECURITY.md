# Segurança e privacidade

Use o Marus em um dispositivo individual e confiável. O servidor nativo escuta na interface de loopback e espera o painel da mesma origem. O contêiner usa sua própria interface de rede e o Compose restringe a porta no host a 127.0.0.1. Não há autenticação entre usuários do computador. Outros programas locais com acesso à máquina podem obter dados ou iniciar requisições. Não use túneis públicos. Para acesso em uma máquina dedicada, veja o [guia de acesso privado via SSH](docs/NUVEM.md).

- Guarde as chaves em variáveis de ambiente ou no arquivo local .env. Restrinja o acesso à pasta, inclusive em backups. Uma variável definida no sistema tem prioridade sobre o arquivo.
- O servidor envia o objetivo e os resultados anteriores a cada API selecionada, por HTTPS. Revise o conteúdo e as condições de tratamento de dados de cada empresa antes de autorizar.
- Respostas e tarefas podem conter instruções ou conteúdo incorreto. O painel as exibe como texto. Revise o conteúdo antes de compartilhar ou executar qualquer trecho de código.
- Apague os fluxos no Histórico quando não forem mais necessários. O controle de gastos retém o identificador aleatório da tarefa, data, modelo, contagens de tokens e valor. Downloads, backups, conversas e registros nos provedores têm ciclos de retenção separados.
- Em caso de exposição, revogue a chave no provedor imediatamente, confira o uso e gere outra se necessário. Remover o arquivo do último commit não elimina cópias anteriores.

## Comunicação de falhas

Se a opção **Security → Report a vulnerability** estiver habilitada no repositório, envie um relato privado. Caso contrário, peça ao mantenedor um canal privado sem incluir detalhes da falha no pedido público. Inclua a versão do Node, o sistema operacional, o comportamento observado e o efeito esperado usando entradas fictícias. Não envie credenciais ou registros de terceiros.
