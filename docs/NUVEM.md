# Usar o Marus com o computador pessoal desligado

A fila roda onde o processo do Marus está ativo. Para executar tarefas à noite, instale uma única cópia em um servidor Linux individual, com disco persistente, acesso SSH e conexão de saída por HTTPS. O servidor pode ter custo próprio. Publicar no GitHub ou abrir a interface estática não inicia a fila.

O painel do servidor aceita acesso local. Acesse-o por um túnel SSH autenticado. Não abra a porta 4411 no firewall público. Pessoas ou processos com acesso ao próprio servidor podem ler os dados, acionar a fila ou consumir créditos.

## Opção A · Docker Compose

Use Docker Engine 28 ou posterior e o plugin Docker Compose em um servidor dedicado. A publicação da porta no endereço de loopback evita criar um painel público. Na máquina remota, copie o projeto e crie o arquivo de configuração privado apenas na primeira instalação.

```sh
git clone https://github.com/yMath-maxtac/Marus-IA-.git marus-ai
cd marus-ai
umask 077
cp -n .env.example .env
docker compose config --quiet
docker compose up --build -d
docker compose ps
curl --fail http://127.0.0.1:4411/healthz
```

A resposta esperada é `{"ready":true}`. Teste primeiro sem chaves. O contêiner roda como usuário sem privilégios e escuta a porta 4411 da rede interna do Docker. O Compose publica a porta apenas em 127.0.0.1 do servidor. Não use publicação automática de todas as portas. O armazenamento é o volume nomeado marus-data.

O Compose usa as chaves de .env como variáveis em tempo de execução. Um administrador do Docker consegue vê-las. Evite compartilhar saídas de inspeção ou de `docker compose config` sem a opção silenciosa. Não injete chaves no Dockerfile. A porta externa deste exemplo é fixa. Não defina MARUS_PORT para essa instalação.

## Opção B · Serviço Linux com systemd

Use esta opção em um servidor com Node.js 24+ instalado para todo o sistema. O executável node deve estar no PATH padrão do serviço. Não use uma instalação que dependa da pasta de um usuário conectado. Não rode as duas opções ao mesmo tempo.

Na raiz do repositório, use as instruções abaixo para uma instalação nova. Os comandos com sudo exigem permissão administrativa, instalam o serviço no servidor e habilitam seu início com o sistema.

```sh
node --version
sudo install -d -m 0755 /opt/marus-ai
sudo cp -R src web iniciar.mjs package.json LICENSE /opt/marus-ai/
sudo test -e /etc/marus-ai.env || sudo install -m 0600 .env.example /etc/marus-ai.env
sudo install -m 0644 deploy/marus-ai.service /etc/systemd/system/marus-ai.service
sudo systemctl daemon-reload
sudo systemctl enable --now marus-ai.service
systemctl status marus-ai.service
curl --fail http://127.0.0.1:4411/healthz
```

O serviço recebe as variáveis de /etc/marus-ai.env e grava a base em /var/lib/marus-ai. O systemd administra o usuário temporário e o diretório persistente. Para desativar o serviço, use `sudo systemctl disable --now marus-ai.service`.

## Acessar o painel e testar

No seu computador, substitua usuario e servidor pelos dados reais do acesso SSH. A porta 4411 local deve estar livre. Confirme a identidade do servidor conforme a orientação da sua hospedagem.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:4411:127.0.0.1:4411 usuario@servidor
```

1. Com o túnel ativo, abra [o painel do servidor](http://127.0.0.1:4411). Use um perfil de navegador separado caso também use o Marus local no mesmo endereço. Os registros manuais pertencem à origem do navegador.
2. Selecione **Integrações → Testar agendamento**. Escolha um horário alguns minutos à frente e confirme. Esta demonstração independe de chaves.
3. Feche o navegador e encerre o túnel com Ctrl+C. O servidor remoto precisa permanecer ativo. Reconecte o túnel depois do horário e confira o **Histórico**.
4. Para chamadas reais, configure somente as chaves necessárias e os limites de gasto no arquivo privado do servidor. Use um editor local à máquina remota. No Compose aplique `docker compose up -d --force-recreate`. No systemd use `sudo systemctl restart marus-ai.service`.
5. Teste primeiro com uma tarefa pequena sem dados pessoais. Confira o consumo nos provedores. Se faltar chave, escolha uma equipe que use apenas serviços configurados.

## Atualizar e preservar dados

Confira o histórico e aguarde a conclusão dos trabalhos em andamento. Faça backup do arquivo de configuração e do volume ou diretório de estado com o serviço parado. Restrinja o acesso aos backups. No Compose, use `docker compose stop` antes da cópia. Atualize o código e execute `docker compose up --build -d`. Remover o volume também remove o histórico, as reservas e a fila. No systemd, pare o serviço, atualize os arquivos em /opt/marus-ai e inicie o serviço novamente.

Use apenas uma instância por base SQLite. O horário do agendamento é convertido no navegador para um instante absoluto. A data de consumo usa UTC. O servidor deve manter o relógio sincronizado.

## Referências

- [Publicação de portas no Docker](https://docs.docker.com/engine/network/port-publishing/)
- [Volumes persistentes](https://docs.docker.com/engine/storage/volumes/)
- [Opções de serviços do Compose](https://docs.docker.com/reference/compose-file/services/)
- [Encaminhamento local via SSH](https://man.openbsd.org/ssh)
- [Configuração de execução do systemd](https://man7.org/linux/man-pages/man5/systemd.exec.5.html)
