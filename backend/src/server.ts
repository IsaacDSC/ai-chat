import cors from "cors";
import express from "express";
import { toErrorMessage } from "./utils.js";

async function main() {
  // Import dinamico: config.ts valida CURSOR_API_KEY na primeira importacao
  // e lanca um erro claro se faltar, que capturamos abaixo em vez de deixar
  // o processo morrer com um stack trace cru.
  const { config } = await import("./config.js");
  const { modelsRouter } = await import("./routes/models.js");
  const { conversationsRouter } = await import("./routes/conversations.js");
  const { ensurePostgresMcpRunning } = await import("./sdk/postgresMcpService.js");

  // Best-effort: sobe (ou reaproveita) o container do postgres-mcp antes de
  // aceitar requisicoes. Nao bloqueia o boot em caso de falha - so loga um
  // aviso e a ferramenta de Postgres fica indisponivel para os agentes.
  await ensurePostgresMcpRunning().catch((err) => {
    console.warn(`[postgres-mcp] Falha inesperada ao preparar o servico: ${toErrorMessage(err)}`);
  });

  const app = express();

  const LOCALHOST_ANY_PORT = /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/;

  app.use(
    cors({
      origin(origin, callback) {
        // Requisicoes sem header Origin (curl, health checks locais, apps
        // nativos) sao sempre permitidas. Para requisicoes de navegador, a
        // origem e refletida (em vez de um valor fixo) apenas quando esta
        // na lista configurada - senao o Access-Control-Allow-Origin nao
        // bate com a origem real e o navegador bloqueia a resposta.
        if (!origin || config.frontendOrigins.includes(origin)) {
          callback(null, true);
          return;
        }

        // Em dev, o Vite pula de porta (5173 -> 5174...) se a padrao
        // estiver ocupada. Aceitamos qualquer porta em localhost/127.0.0.1
        // para nao quebrar o CORS toda vez que isso acontecer.
        if (config.isDevelopment && LOCALHOST_ANY_PORT.test(origin)) {
          callback(null, true);
          return;
        }

        console.warn(`[cors] Origem bloqueada: ${origin}. Permitidas: ${config.frontendOrigins.join(", ")}`);
        callback(new Error(`Origem nao permitida pelo CORS: ${origin}`));
      },
    })
  );
  app.use(express.json({ limit: "5mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", agentCwd: config.agentCwd });
  });

  app.use("/api/models", modelsRouter);
  app.use("/api/conversations", conversationsRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof Error && err.message.startsWith("Origem nao permitida pelo CORS")) {
      res.status(403).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "Erro interno no servidor." });
  });

  app.listen(config.port, () => {
    console.log(`Backend rodando em http://localhost:${config.port}`);
    console.log(`Agent workspace: ${config.agentCwd}`);
  });
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n[backend] Falha ao iniciar: ${message}\n`);
  process.exit(1);
});
