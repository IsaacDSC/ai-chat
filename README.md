# Chat Frontend com Cursor SDK

Chat web (React + Vite) que conversa com um backend Node/Express, o qual usa o
[Cursor SDK](https://cursor.com/docs/sdk/typescript) (`@cursor/sdk`, runtime
**local**) para rodar agentes do Cursor. Suporta streaming em tempo real,
conversas multi-turno, histórico persistido pelo próprio SDK e seleção de
modelo.

## Por que existe um backend

O `@cursor/sdk` precisa de uma `CURSOR_API_KEY` e roda o loop do agente dentro
de um processo Node — ele não pode rodar no navegador. Por isso:

- **`frontend/`** (React + Vite) fala só com o backend, via REST + SSE.
- **`backend/`** (Node + Express) fala com o Cursor SDK e nunca expõe a API
  key ao cliente.

Não há banco de dados próprio: o SDK já persiste os agentes locais em disco
(SQLite, sob o diretório `local.cwd` configurado) e expõe `Agent.list()` /
`Agent.messages.list()` para listar conversas e reconstituir o histórico.

## Estrutura

```
sdk-cursor/
  backend/     API Express que encapsula o Cursor SDK
  frontend/    Chat React/Vite
```

## Pré-requisitos

- Node.js 20+
- Uma `CURSOR_API_KEY` válida (Cursor Dashboard → Integrations, ou Team
  Settings → Service accounts)

## Configuração

1. Instale as dependências na raiz (workspaces do npm cuidam de `backend` e
   `frontend`):

   ```bash
   npm install
   ```

2. Configure o backend:

   ```bash
   cp backend/.env.example backend/.env
   # edite backend/.env e defina CURSOR_API_KEY
   ```

   Variáveis relevantes em `backend/.env`:

   | Variável | Descrição | Padrão |
   | --- | --- | --- |
   | `CURSOR_API_KEY` | Obrigatória. Chave de API do Cursor. | — |
   | `CURSOR_AGENT_CWD` | Diretório onde os agentes locais leem/escrevem arquivos e persistem estado. | `<repo>/agent-workspace` |
   | `DEFAULT_MODEL` | Modelo sugerido quando o frontend não especifica um. | `composer-2.5` |
   | `PORT` | Porta do servidor Express. | `3001` |
   | `FRONTEND_ORIGIN` | Origem permitida no CORS. | `http://localhost:5173` |
   | `POSTGRES_MCP_DATABASE_URI` | String de conexão (`postgres://usuario:senha@host:porta/banco`) usada pela ferramenta de consulta ao Postgres. Vazio desabilita a ferramenta. | — |
   | `POSTGRES_MCP_ACCESS_MODE` | `restricted` (somente leitura) ou `unrestricted` (leitura e escrita). | `restricted` |
   | `POSTGRES_MCP_DOCKER_IMAGE` | Imagem Docker do servidor MCP do Postgres. | `crystaldba/postgres-mcp` |
   | `POSTGRES_MCP_PORT` | Porta local onde o container do postgres-mcp expõe o transporte SSE. | `8008` |
   | `POSTGRES_MCP_CONTAINER_NAME` | Nome do container Docker persistente do postgres-mcp. | `sdk-cursor-postgres-mcp` |

3. (Opcional) configure o frontend:

   ```bash
   cp frontend/.env.example frontend/.env
   # edite frontend/.env se o backend não estiver em http://localhost:3001
   ```

## Rodando em desenvolvimento

Na raiz do monorepo, sobe backend e frontend juntos:

```bash
npm run dev
```

- Backend: http://localhost:3001
- Frontend: http://localhost:5173

Ou rode cada um separadamente com `npm run dev:backend` / `npm run dev:frontend`.

## Como funciona

- Cada **conversa** no chat corresponde a um **agente local** do Cursor SDK
  (`agentId`).
- `POST /api/conversations/messages` cria (`Agent.create`) ou retoma
  (`Agent.resume`) o agente, envia a mensagem (`agent.send`) e transmite a
  resposta via Server-Sent Events (`run.stream()` + `run.wait()`).
- `GET /api/conversations` lista as conversas existentes (`Agent.list`) e
  `GET /api/conversations/:agentId/messages` carrega o histórico
  (`Agent.messages.list`).
- `POST /api/conversations/:agentId/cancel` cancela uma geração em andamento
  (`run.cancel()`).
- `DELETE /api/conversations/:agentId` exclui a conversa permanentemente
  (`Agent.delete`).
- `GET /api/models` expõe os modelos disponíveis para a conta
  (`Cursor.models.list()`), cacheados em memória por 5 minutos.

## Consultas ao Postgres em linguagem natural

Quando `POSTGRES_MCP_DATABASE_URI` está definida em `backend/.env`, toda
conversa passa a ter acesso a uma ferramenta MCP de banco de dados
([`postgres-mcp`](https://github.com/crystaldba/postgres-mcp)), que expõe ao
agente operações como listar schemas/tabelas, rodar `EXPLAIN` e executar
consultas SQL — permitindo perguntas em linguagem natural do tipo "quantos
usuários se cadastraram na última semana?" sem que você escreva SQL.

Detalhes de implementação:

- Ao subir, o backend garante (`backend/src/sdk/postgresMcpService.ts`) um
  **container Docker persistente** rodando `postgres-mcp` com transporte SSE
  (`docker run -d ... crystaldba/postgres-mcp --transport=sse`) — é
  necessário ter o Docker instalado e rodando na máquina do backend. O
  container é reaproveitado entre reinicializações; se a string de conexão,
  o modo de acesso, a imagem ou a porta mudarem em `backend/.env`, ele é
  recriado automaticamente (comparação por fingerprint num label Docker).
  Um container persistente evita subir/derrubar um processo Docker a cada
  mensagem (mais rápido e sem risco de containers órfãos).
- Cada conversa se conecta a esse container via HTTP/SSE
  (`backend/src/sdk/mcpServers.ts`), sem precisar spawnar processos novos.
- `POSTGRES_MCP_ACCESS_MODE=restricted` (padrão) limita o agente a
  transações somente-leitura com timeout — use também um usuário do
  Postgres com permissão apenas de `SELECT` para uma defesa em profundidade
  real. `unrestricted` libera escrita/DDL e só deve ser usado em ambientes
  de desenvolvimento descartáveis.
- `localhost`/`127.0.0.1` na string de conexão são reescritos
  automaticamente para `host.docker.internal`, já que o container do MCP
  não compartilha a rede do host.
- Se o Docker não estiver disponível, o backend loga um aviso e continua
  subindo normalmente — a ferramenta de Postgres apenas fica indisponível
  para os agentes.

## Build de produção

```bash
npm run build
```

Compila o backend para `backend/dist` (execute com `npm run start -w backend`)
e gera o build estático do frontend em `frontend/dist`.

## Solução de problemas

### Erro de CORS no navegador

O backend só aceita requisições de navegador cuja origem (protocolo + host +
porta) esteja liberada. Se o console do navegador mostrar um erro de CORS (a
linha "Referrer Policy: strict-origin-when-cross-origin" que aparece na aba
Network do DevTools é só metadado da requisição, não é o erro em si — procure
a mensagem "has been blocked by CORS policy" no console):

1. Fora de produção (`NODE_ENV` diferente de `production`), o backend aceita
   automaticamente **qualquer porta** em `http://localhost` ou
   `http://127.0.0.1` — cobre o caso comum do Vite subir em `5174`, `5175`
   etc. porque a `5173` já estava ocupada por outro processo. Confira o log
   do backend: uma linha `[cors] Origem bloqueada: ...` mostra exatamente
   qual origem chegou e quais estão na lista explícita.
2. Se ainda assim aparecer bloqueio (por exemplo, um domínio que não é
   `localhost`/`127.0.0.1`, ou em produção), adicione a origem exata em
   `FRONTEND_ORIGIN` no `backend/.env` (lista separada por vírgulas).
3. Reinicie o backend depois de editar `backend/.env` (variáveis de
   ambiente só são lidas na inicialização).
4. Se quiser eliminar de vez o pulo de porta do Vite, descubra e encerre o
   processo que já está ocupando a `5173` (`lsof -i :5173` no macOS/Linux).

## Fora do escopo deste MVP

- Runtime cloud do Cursor SDK (este projeto usa apenas o runtime local).
- Ferramentas customizadas / servidores MCP inline além do Postgres descrito
  acima.
- Autenticação de usuários (app single-user local).
