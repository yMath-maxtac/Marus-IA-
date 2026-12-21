# Histórico de versões

## 0.2.0 · 21/12/2026

- Simulação por etapa e projeções diária e mensal, inclusive na interface estática.
- Orçamentos preventivos por fluxo e por dia UTC, com verificação antes de cada chamada.
- Consumo informado pelas APIs, cache e reservas persistentes para valores incertos.
- Instalação em servidor Linux com Docker Compose ou systemd, verificação de saúde e acesso por túnel SSH.
- Compatibilidade com o histórico anterior. Fluxos automáticos pendentes da versão anterior precisam de nova confirmação para receber os limites.

## 0.1.0

- Editor de três etapas com atribuição de modelos, modo manual e demonstração.
- Servidor Node.js com agendamento local, integração das APIs e histórico SQLite.
