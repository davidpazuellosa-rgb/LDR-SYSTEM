# Plano — Auditoria ISO 27001 + 27701 + LGPD (SASI LDR Hub)

Decisões fechadas com o David (10 perguntas, 02/12/2026). Servidor: **VPS da Amazônia**.

## Situação de hoje (levantada no banco e no código)
- 3 cargos: Administrador, LDR, Pré-vendedor (`src/lib/permissions.ts`). Hoje 3 admins e 10 LDRs.
- Remover usuário = `prisma.user.delete` (apaga de vez). **Não existe registro de quem foi removido.**
- Já registrado: `CelulaLog` (107 mil edições de célula desde 07/10, 46 MB), `CreditoLog`, `BaseEvento` (573 eventos de planilha).
- **Não registrado hoje:** login/logout/falha, troca de senha, criar/mudar cargo/remover usuário, exportação (CSV), importação, exclusões de contato/órgão fora da lixeira, ações do HubSpot, último acesso.
- Banco de produção: 112 MB. Tabelas novas nascem por `ensure*Table` (sem migração externa).

## Decisões
| # | Tema | Escolha |
|---|------|---------|
| 1 | Norma | ISO 27001 + 27701 + LGPD |
| 2 | Formato do documento | Google Docs |
| 3 | Dados da lista de pessoas | Nome, e-mail, cargo · data de criação e último acesso · território e metas · quem concedeu o acesso |
| 4 | Remoção de usuário | **Desativar em vez de apagar** (conta guardada com data, motivo e quem desativou; histórico segue ligado ao nome) |
| 5 | O que registrar | Entradas no sistema · usuários e permissões · exportações e importações · exclusões e integrações |
| 6 | Retenção | 5 anos |
| 7 | Compactação | 90 dias consultáveis na tela; depois arquivo comprimido por mês |
| 8 | Onde guardar | No servidor (pasta de backup da VPS da Amazônia). Envio para fora entra quando o destino externo for escolhido |
| 9 | Quem vê | Só administradores |
| 10 | Integridade | Registros encadeados (cada registro leva o hash do anterior) |

## Entregas (em fases)
**Fase 1 — Auditoria geral (núcleo)**
- Tabela `AuditoriaGeral` (id, em, ator, cargo do ator, ação, alvo, detalhes, IP, hash anterior, hash). Só inserção; nunca UPDATE/DELETE pelo sistema.
- Função única `registrarAuditoria(...)` chamada em: login/logout/falha, troca e recuperação de senha, criar/editar/mudar cargo/desativar usuário, exportar, importar, excluir/restaurar contato/planilha/órgão, sincronização HubSpot.
- Desativar usuário (colunas `ativo`, `desativadoEm`, `desativadoPorId`, `motivo` criadas por `ensure*`); login bloqueado para desativado; botão "Remover" vira "Desativar".
- Último acesso gravado no login.

**Fase 2 — Compactação e retenção**
- Rotina diária (cron já existente): registros com mais de 90 dias viram arquivo `.jsonl.gz` mensal na pasta de backup, com hash final do mês; o banco guarda só o resumo/marcador da cadeia.
- Apagar arquivos com mais de 5 anos.
- `CelulaLog` e `CreditoLog` entram na mesma rotina de compactação.

**Fase 3 — Tela do admin**
- Página (só admin): filtros por pessoa, ação, período; botão "Verificar integridade" (percorre a cadeia e mostra onde quebrou); baixar CSV/arquivo mensal.
- Relatório "pessoa removida/desativada: tudo que fez" (une `AuditoriaGeral`, `CelulaLog`, `CreditoLog`, `BaseEvento`).

**Fase 4 — Documento para o auditor (Google Docs)**
- Cargos e o que cada um pode (por ação: usuários, exclusão, exportação, importação, correção, HubSpot, áreas sensíveis).
- Lista de pessoas: nome, e-mail, cargo, criação, último acesso, território/metas, quem concedeu, status (ativo/desativado).
- Controles: como o registro é feito, guardado, compactado e protegido; mapa para ISO 27001/27701 e artigos da LGPD.

## Limites que o auditor vai perguntar (dizer com franqueza)
- Remoções ANTERIORES a esta entrega não têm registro (a conta foi apagada). Só dá para dizer o que as edições antigas mostram pelo `CelulaLog`/`CreditoLog` quando o autor ainda existe.
- Último acesso e quem concedeu acesso só existem a partir da Fase 1.
- Enquanto os arquivos ficarem só na VPS da Amazônia, a auditoria morre junto com o servidor; recomenda-se destino externo (item pendente).
