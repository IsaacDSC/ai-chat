import { Router } from "express";
import { Agent, CursorAgentError } from "@cursor/sdk";
import { config } from "../config.js";
import { activeRuns } from "../sdk/activeRuns.js";
import { getMcpServers } from "../sdk/mcpServers.js";
import { toErrorMessage } from "../utils.js";

export const conversationsRouter = Router();

// GET /api/conversations - lista as conversas (agentes locais) existentes.
conversationsRouter.get("/", async (_req, res) => {
  try {
    const { items } = await Agent.list({
      runtime: "local",
      cwd: config.agentCwd,
      limit: 100,
    });

    const conversations = items
      .map((agent) => ({
        id: agent.agentId,
        title: agent.name || agent.summary || "Nova conversa",
        summary: agent.summary,
        status: agent.status,
        createdAt: agent.createdAt,
        lastModified: agent.lastModified,
      }))
      .sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0));

    res.json({ conversations });
  } catch (err) {
    res.status(500).json({ error: toErrorMessage(err) });
  }
});

// GET /api/conversations/:agentId/messages - historico persistido pelo SDK.
conversationsRouter.get("/:agentId/messages", async (req, res) => {
  try {
    const messages = await Agent.messages.list(req.params.agentId, {
      cwd: config.agentCwd,
    });
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: toErrorMessage(err) });
  }
});

// DELETE /api/conversations/:agentId - exclui a conversa permanentemente.
conversationsRouter.delete("/:agentId", async (req, res) => {
  try {
    await Agent.delete(req.params.agentId, { cwd: config.agentCwd });
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: toErrorMessage(err) });
  }
});

// POST /api/conversations/:agentId/cancel - cancela a geracao em andamento.
conversationsRouter.post("/:agentId/cancel", async (req, res) => {
  const run = activeRuns.get(req.params.agentId);
  if (!run) {
    res.status(404).json({ error: "Nenhuma geracao em andamento para esta conversa." });
    return;
  }

  try {
    if (run.supports("cancel")) {
      await run.cancel();
    }
    res.status(202).json({ status: "cancelling" });
  } catch (err) {
    res.status(500).json({ error: toErrorMessage(err) });
  }
});

interface SendMessageBody {
  agentId?: string;
  model?: string;
  text?: string;
}

// POST /api/conversations/messages - envia uma mensagem e transmite a
// resposta via Server-Sent Events. Cria uma nova conversa quando `agentId`
// nao e informado, ou retoma uma existente (Agent.resume) caso contrario.
conversationsRouter.post("/messages", async (req, res) => {
  const body = (req.body ?? {}) as SendMessageBody;
  const { agentId, model, text } = body;

  if (typeof text !== "string" || text.trim().length === 0) {
    res.status(400).json({ error: "Campo 'text' e obrigatorio." });
    return;
  }

  const modelId = typeof model === "string" && model.length > 0 ? model : config.defaultModel;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Servidores MCP inline (ex.: consulta ao Postgres) nao sao persistidos
  // pelo SDK - precisam ser passados de novo tanto na criacao quanto em
  // cada retomada da conversa.
  const mcpServers = getMcpServers();

  let agent: Awaited<ReturnType<typeof Agent.create>>;
  try {
    agent = agentId
      ? await Agent.resume(agentId, {
          apiKey: config.apiKey,
          model: { id: modelId },
          local: { cwd: config.agentCwd },
          mcpServers,
        })
      : await Agent.create({
          apiKey: config.apiKey,
          model: { id: modelId },
          local: { cwd: config.agentCwd },
          mcpServers,
        });
  } catch (err) {
    // Trap classico do SDK: um CursorAgentError aqui significa que o run
    // nunca chegou a comecar (auth, config, rede) - nao houve execucao.
    sendEvent("error", {
      phase: "startup",
      message: toErrorMessage(err),
      retryable: err instanceof CursorAgentError ? err.isRetryable : false,
    });
    res.end();
    return;
  }

  sendEvent("agent", { agentId: agent.agentId });

  req.on("close", () => {
    const run = activeRuns.get(agent.agentId);
    if (run && !res.writableEnded && run.supports("cancel")) {
      run.cancel().catch(() => {
        /* melhor esforco: o cliente ja desconectou */
      });
    }
  });

  try {
    const run = await agent.send(text);
    activeRuns.set(agent.agentId, run);

    for await (const event of run.stream()) {
      sendEvent("message", event);
    }

    const result = await run.wait();
    sendEvent("done", result);
  } catch (err) {
    if (err instanceof CursorAgentError) {
      sendEvent("error", { phase: "startup", message: err.message, retryable: err.isRetryable });
    } else {
      sendEvent("error", { phase: "run", message: toErrorMessage(err) });
    }
  } finally {
    activeRuns.delete(agent.agentId);
    await agent[Symbol.asyncDispose]();
    res.end();
  }
});
