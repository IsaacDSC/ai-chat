import { useCallback, useEffect, useRef, useState } from "react";
import { cancelConversation, listMessages, sendMessageStream } from "../api/client";
import { parseSSEStream } from "../api/sse";
import type { AgentMessage, ChatMessage, RunResult, SDKMessage, TextBlock } from "../types";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function extractAgentMessageText(message: AgentMessage): string {
  const content = message.content;

  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    return content
      .filter((block): block is TextBlock => Boolean(block) && (block as TextBlock).type === "text")
      .map((block) => block.text)
      .join("");
  }

  return "";
}

function agentMessagesToChatMessages(messages: AgentMessage[]): ChatMessage[] {
  return messages.map((message) => ({
    id: nextId("hist"),
    role: message.role === "user" ? "user" : "assistant",
    text: extractAgentMessageText(message),
    status: "done",
  }));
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

    if (!conversationId) return;

    let cancelled = false;
    setLoadingHistory(true);

    listMessages(conversationId)
      .then(({ messages }) => {
        if (!cancelled) setMessages(agentMessagesToChatMessages(messages));
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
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

  return { agentId, messages, loadingHistory, sending, send, stop };
}
