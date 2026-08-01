import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { config } from "../config.js";

const execFileAsync = promisify(execFile);

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const FINGERPRINT_LABEL = "com.sdk-cursor.postgres-mcp.fingerprint";

// O container roda em sua propria rede isolada, entao "localhost"/"127.0.0.1"
// na string de conexao apontariam para o proprio container, nao para o host.
// Reescrevemos para o hostname que o Docker Desktop resolve de volta para a
// maquina hospedeira.
function rewriteHostForDocker(databaseUri: string): string {
  try {
    const url = new URL(databaseUri);
    if (LOOPBACK_HOSTS.has(url.hostname)) {
      url.hostname = "host.docker.internal";
    }
    return url.toString();
  } catch {
    return databaseUri;
  }
}

function fingerprintFor(rewrittenDatabaseUri: string): string {
  const { accessMode, dockerImage, port } = config.postgresMcp;
  return createHash("sha1")
    .update(JSON.stringify({ rewrittenDatabaseUri, accessMode, dockerImage, port }))
    .digest("hex")
    .slice(0, 16);
}

async function dockerInspect(field: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("docker", [
      "inspect",
      "-f",
      field,
      config.postgresMcp.containerName,
    ]);
    return stdout.trim();
  } catch {
    // "docker inspect" falha com exit code != 0 quando o container nao existe.
    return undefined;
  }
}

async function waitUntilReady(timeoutMs = 15000): Promise<boolean> {
  const url = `http://localhost:${config.postgresMcp.port}/sse`;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      // So precisamos saber que algo responde no endpoint SSE - a conexao
      // fica aberta indefinidamente, entao cancelamos o corpo em vez de
      // aguardar o stream terminar.
      res.body?.cancel().catch(() => {});
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return false;
}

/**
 * Garante que o servidor MCP do Postgres
 * (https://github.com/crystaldba/postgres-mcp) esteja rodando como um
 * container Docker persistente, exposto via transporte SSE, para que os
 * agentes se conectem sem pagar o custo (e o risco de vazar containers) de
 * subir um processo Docker novo a cada mensagem.
 *
 * Idempotente: reaproveita o container se a config (string de conexao, modo
 * de acesso, imagem, porta) nao mudou desde a ultima vez; recria caso
 * contrario. Falhas aqui nao derrubam o backend - a ferramenta de Postgres
 * so fica indisponivel para os agentes e um aviso e logado.
 */
export async function ensurePostgresMcpRunning(): Promise<void> {
  if (!config.postgresMcp.enabled) return;

  const { containerName, port, databaseUri, accessMode, dockerImage } = config.postgresMcp;
  const rewrittenUri = rewriteHostForDocker(databaseUri);
  const fingerprint = fingerprintFor(rewrittenUri);

  const [running, existingFingerprint] = await Promise.all([
    dockerInspect("{{.State.Running}}"),
    dockerInspect(`{{index .Config.Labels "${FINGERPRINT_LABEL}"}}`),
  ]);

  if (running === "true" && existingFingerprint === fingerprint) {
    console.log(`[postgres-mcp] Reaproveitando container "${containerName}" existente.`);
    return;
  }

  if (running !== undefined) {
    console.log(`[postgres-mcp] Config mudou (ou container parado) - recriando "${containerName}".`);
    await execFileAsync("docker", ["rm", "-f", containerName]).catch(() => {});
  }

  try {
    await execFileAsync(
      "docker",
      [
        "run",
        "-d",
        "--name",
        containerName,
        "--restart",
        "unless-stopped",
        "--label",
        `${FINGERPRINT_LABEL}=${fingerprint}`,
        "--add-host=host.docker.internal:host-gateway",
        "-p",
        `${port}:8000`,
        "-e",
        "DATABASE_URI",
        dockerImage,
        `--access-mode=${accessMode}`,
        "--transport=sse",
      ],
      { env: { ...process.env, DATABASE_URI: rewrittenUri } }
    );
  } catch (err) {
    console.warn(
      `[postgres-mcp] Nao foi possivel iniciar o container "${containerName}". A ferramenta de Postgres ficara indisponivel para os agentes. Detalhe: ${
        (err as Error).message
      }`
    );
    return;
  }

  const ready = await waitUntilReady();
  console.log(
    ready
      ? `[postgres-mcp] Pronto em http://localhost:${port}/sse (modo ${accessMode}).`
      : `[postgres-mcp] Container iniciado, mas o endpoint SSE nao respondeu a tempo. Verifique "docker logs ${containerName}".`
  );
}
