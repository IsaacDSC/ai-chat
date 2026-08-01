import type { AgentMessage, ConversationSummary, SDKModel } from "../types";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, init);

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Erro ${res.status} ao chamar ${path}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export function listConversations(): Promise<{ conversations: ConversationSummary[] }> {
  return requestJson("/api/conversations");
}

export function listMessages(agentId: string): Promise<{ messages: AgentMessage[] }> {
  return requestJson(`/api/conversations/${encodeURIComponent(agentId)}/messages`);
}

export function deleteConversation(agentId: string): Promise<void> {
  return requestJson(`/api/conversations/${encodeURIComponent(agentId)}`, { method: "DELETE" });
}

export function cancelConversation(agentId: string): Promise<{ status: string }> {
  return requestJson(`/api/conversations/${encodeURIComponent(agentId)}/cancel`, { method: "POST" });
}

export function listModels(): Promise<{ models: SDKModel[]; defaultModel: string }> {
  return requestJson("/api/models");
}

export interface SendMessageParams {
  agentId?: string;
  model: string;
  text: string;
}

export function sendMessageStream(params: SendMessageParams, signal?: AbortSignal): Promise<Response> {
  return fetch(`${API_BASE_URL}/api/conversations/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
}
