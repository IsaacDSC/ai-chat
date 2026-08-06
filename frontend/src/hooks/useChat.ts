import { useCallback, useEffect, useRef, useState } from "react";
import { cancelConversation, listMessages, sendMessageStream } from "../api/client";
import { parseSSEStream } from "../api/sse";
import type {
  AgentConversationTurn,
  AgentConversationTurnStep,
  AgentMessage,
  ChatMessage,
  ChatToolCall,
  RunResult,
  SDKMessage,
  TextBlock,
} from "../types";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function extractLegacyContentText(content: unknown): string {
  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    return content
      .filter((block): block is TextBlock => Boolean(block) && (block as TextBlock).type === "text")
      .map((block) => block.text)
      .join("");
  }

  return "";
}

function toolCallFromStep(stepToolCall: NonNullable<AgentConversationTurnStep["toolCall"]>, index: number): ChatToolCall {
  const mcp = stepToolCall.mcpToolCall;
  const args = mcp?.args;
  let status = "completed";
  if (mcp?.result?.error) status = "error";

  return {
    callId: stepToolCall.toolCallId || args?.toolCallId || `tool-${index}`,
    name: args?.toolName || args?.name || "tool",
    status,
  };
}

/**
 * Converte o historico do SDK (`Agent.messages.list`) para bolhas do chat.
 *
 * O SDK persiste cada turno como um unico item `{ type, message: { agentConversationTurn } }`
 * contendo a mensagem do usuario + steps (thinking / assistant / toolCall). O streaming
 * ao vivo, por outro lado, chega como eventos separados — por isso expandimos o turn
 * em mensagens user + assistant aqui.
 */
function agentMessagesToChatMessages(messages: AgentMessage[]): ChatMessage[] {
  const result: ChatMessage[] = [];

  for (const message of messages) {
    const envelope = message.message as { agentConversationTurn?: AgentConversationTurn } | undefined;
    const turn = envelope?.agentConversationTurn;

    if (turn) {
      const userText = turn.userMessage?.text?.trim() ?? "";
      if (userText) {
        result.push({
          id: nextId("hist-user"),
          role: "user",
          text: userText,
          status: "done",
        });
      }

      let assistantText = "";
      let thinking = "";
      const toolCalls: ChatToolCall[] = [];

      for (const [index, step] of (turn.steps ?? []).entries()) {
        if (step.thinkingMessage?.text) thinking += step.thinkingMessage.text;
        if (step.assistantMessage?.text) assistantText += step.assistantMessage.text;
        if (step.toolCall) toolCalls.push(toolCallFromStep(step.toolCall, index));
      }

      if (assistantText || thinking || toolCalls.length > 0) {
        result.push({
          id: nextId("hist-assistant"),
          role: "assistant",
          text: assistantText,
          thinking: thinking || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          status: "done",
        });
      }
      continue;
    }

    // Fallback para formatos com role/content (se o SDK mudar ou cloud diferir).
    const legacyText = extractLegacyContentText(message.content);
    if (!legacyText && !message.role && !message.type) continue;

    result.push({
      id: nextId("hist"),
      role: message.role === "user" || message.type === "user" ? "user" : "assistant",
      text: legacyText,
      status: "done",
    });
  }

  return result;
}

function applyStreamEvent(
  event: SDKMessage,
  assistantMessageId: string,
  setMessages: (updater: (prev: ChatMessage[]) => ChatMessage[]) => void
) {
  setMessages((prev) =>
    prev.map((message) => {
      if (message.id !== assistantMessageId) return message;

      switch (event.type) {
        case "assistant": {
          const text = event.message.content
            .filter((block): block is TextBlock => block.type === "text")
            .map((block) => block.text)
            .join("");
          return { ...message, text: message.text + text };
        }
        case "thinking":
          return { ...message, thinking: (message.thinking ?? "") + event.text };
        case "tool_call": {
          const toolCalls = message.toolCalls ? [...message.toolCalls] : [];
          const existingIndex = toolCalls.findIndex((call) => call.callId === event.call_id);
          const entry = { callId: event.call_id, name: event.name, status: event.status };
          if (existingIndex >= 0) toolCalls[existingIndex] = entry;
          else toolCalls.push(entry);
          return { ...message, toolCalls };
        }
        default:
          return message;
      }
    })
  );
}

export function useChat(conversationId: string | null, onAgentCreated?: (agentId: string) => void) {
  const [agentId, setAgentId] = useState<string | null>(conversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const agentIdRef = useRef<string | null>(conversationId);
  // Guarda o agentId criado pelo proprio `send()` (conversa nova). Quando o
  // componente pai propaga esse id de volta via prop `conversationId`, o
  // efeito abaixo deve ignorar essa transicao em vez de zerar as mensagens
  // que ja estao em streaming.
  const createdInternallyRef = useRef<string | null>(null);

  useEffect(() => {
    if (conversationId && conversationId === createdInternallyRef.current) {
      createdInternallyRef.current = null;
      return;
    }

    agentIdRef.current = conversationId;
    setAgentId(conversationId);
    setMessages([]);
    setHistoryError(null);

    if (!conversationId) return;

    let cancelled = false;
    setLoadingHistory(true);

    listMessages(conversationId)
      .then(({ messages }) => {
        if (!cancelled) setMessages(agentMessagesToChatMessages(messages));
      })
      .catch((err) => {
        if (!cancelled) {
          setMessages([]);
          setHistoryError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const send = useCallback(
    async (text: string, model: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const userMessage: ChatMessage = { id: nextId("user"), role: "user", text: trimmed, status: "done" };
      const assistantMessage: ChatMessage = { id: nextId("assistant"), role: "assistant", text: "", status: "streaming" };

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setSending(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await sendMessageStream(
          { agentId: agentIdRef.current ?? undefined, model, text: trimmed },
          controller.signal
        );

        if (!response.ok || !response.body) {
          throw new Error(`Falha ao enviar mensagem (HTTP ${response.status})`);
        }

        for await (const evt of parseSSEStream(response)) {
          if (evt.event === "agent") {
            const data = JSON.parse(evt.data) as { agentId: string };
            if (!agentIdRef.current) {
              agentIdRef.current = data.agentId;
              createdInternallyRef.current = data.agentId;
              setAgentId(data.agentId);
              onAgentCreated?.(data.agentId);
            }
          } else if (evt.event === "message") {
            const data = JSON.parse(evt.data) as SDKMessage;
            applyStreamEvent(data, assistantMessage.id, setMessages);
          } else if (evt.event === "done") {
            const data = JSON.parse(evt.data) as RunResult;
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantMessage.id
                  ? {
                      ...message,
                      status: data.status === "finished" ? "done" : "error",
                      text: data.status === "finished" && data.result ? data.result : message.text,
                      errorMessage: data.error?.message,
                    }
                  : message
              )
            );
          } else if (evt.event === "error") {
            const data = JSON.parse(evt.data) as { message: string };
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantMessage.id
                  ? { ...message, status: "error", errorMessage: data.message }
                  : message
              )
            );
          }
        }
      } catch (err) {
        const aborted = err instanceof DOMException && err.name === "AbortError";
        setMessages((prev) =>
          prev.map((message) =>
            message.id === assistantMessage.id
              ? {
                  ...message,
                  status: aborted ? "done" : "error",
                  errorMessage: aborted ? undefined : err instanceof Error ? err.message : String(err),
                }
              : message
          )
        );
      } finally {
        setSending(false);
        abortRef.current = null;
      }
    },
    [onAgentCreated]
  );

  const stop = useCallback(async () => {
    abortRef.current?.abort();
    if (agentIdRef.current) {
      await cancelConversation(agentIdRef.current).catch(() => {
        /* melhor esforco */
      });
    }
  }, []);

  return { agentId, messages, loadingHistory, historyError, sending, send, stop };
}
