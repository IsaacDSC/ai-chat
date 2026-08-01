import type { McpServerConfig } from "@cursor/sdk";
import { config } from "../config.js";

/**
 * Monta a config inline de servidores MCP para os agentes do chat. Hoje só
 * inclui o "postgres", apontando para o container SSE persistente que
 * `ensurePostgresMcpRunning` (ver `postgresMcpService.ts`) sobe no boot do
 * backend. Habilitado apenas quando `POSTGRES_MCP_DATABASE_URI` esta
 * definida.
 *
 * Retorna `undefined` quando nenhuma ferramenta MCP está configurada, para
 * não sobrescrever à toa `mcpServers` nas chamadas do SDK.
 */
export function getMcpServers(): Record<string, McpServerConfig> | undefined {
  if (!config.postgresMcp.enabled) return undefined;

  return {
    postgres: {
      type: "sse",
      url: `http://localhost:${config.postgresMcp.port}/sse`,
    },
  };
}
