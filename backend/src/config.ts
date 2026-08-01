import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";

function resolveAgentCwd(): string {
  const configured = process.env.CURSOR_AGENT_CWD?.trim();
  const cwd = configured && configured.length > 0
    ? path.resolve(configured)
    : path.resolve(process.cwd(), "..", "agent-workspace");

  mkdirSync(cwd, { recursive: true });
  return cwd;
}

function requireApiKey(): string {
  const apiKey = process.env.CURSOR_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "CURSOR_API_KEY nao configurada. Defina-a em backend/.env (veja backend/.env.example)."
    );
  }
  return apiKey;
}

// `FRONTEND_ORIGIN` aceita uma lista separada por virgulas, ja que
// "localhost" e "127.0.0.1" sao origens diferentes para o navegador e o
// Vite pode subir em outra porta se a 5173 estiver ocupada.
const DEFAULT_FRONTEND_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function resolveFrontendOrigins(): string[] {
  const configured = process.env.FRONTEND_ORIGIN?.trim();
  if (!configured) return DEFAULT_FRONTEND_ORIGINS;

  return configured
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

type PostgresMcpAccessMode = "restricted" | "unrestricted";

function resolvePostgresMcpAccessMode(): PostgresMcpAccessMode {
  const configured = process.env.POSTGRES_MCP_ACCESS_MODE?.trim().toLowerCase();
  return configured === "unrestricted" ? "unrestricted" : "restricted";
}

// A ferramenta de Postgres (via MCP) so fica disponivel para os agentes
// quando POSTGRES_MCP_DATABASE_URI esta definida em backend/.env.
function resolvePostgresMcp() {
  const databaseUri = process.env.POSTGRES_MCP_DATABASE_URI?.trim();
  return {
    enabled: Boolean(databaseUri),
    databaseUri: databaseUri || "",
    accessMode: resolvePostgresMcpAccessMode(),
    dockerImage: process.env.POSTGRES_MCP_DOCKER_IMAGE?.trim() || "crystaldba/postgres-mcp",
    // Porta local onde o container do postgres-mcp expoe o transporte SSE.
    port: Number(process.env.POSTGRES_MCP_PORT) || 8008,
    containerName: process.env.POSTGRES_MCP_CONTAINER_NAME?.trim() || "sdk-cursor-postgres-mcp",
  };
}

export const config = {
  apiKey: requireApiKey(),
  agentCwd: resolveAgentCwd(),
  defaultModel: process.env.DEFAULT_MODEL?.trim() || "composer-2.5",
  port: Number(process.env.PORT) || 3001,
  frontendOrigins: resolveFrontendOrigins(),
  // O Vite pula para a proxima porta livre (5174, 5175...) sempre que a
  // porta padrao ja estiver ocupada por outro processo. Fora de producao,
  // em vez de exigir que FRONTEND_ORIGIN seja atualizado toda vez, aceitamos
  // qualquer porta em localhost/127.0.0.1 automaticamente.
  isDevelopment: process.env.NODE_ENV !== "production",
  postgresMcp: resolvePostgresMcp(),
};
