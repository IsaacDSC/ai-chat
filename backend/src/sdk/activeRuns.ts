import type { Run } from "@cursor/sdk";

/**
 * Runs em andamento, indexados por agentId, mantidos apenas em memoria do
 * processo. Existem so para permitir cancelar uma geracao (`POST
 * /api/conversations/:agentId/cancel`) enquanto a resposta SSE ainda esta
 * sendo transmitida.
 */
export const activeRuns = new Map<string, Run>();
