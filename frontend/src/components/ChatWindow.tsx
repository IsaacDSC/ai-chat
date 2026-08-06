import { useEffect, useRef, useState } from "react";
import { useChat } from "../hooks/useChat";
import type { SDKModel } from "../types";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";
import { ModelSelector } from "./ModelSelector";

interface ChatWindowProps {
  conversationId: string | null;
  models: SDKModel[];
  defaultModel: string;
  onAgentCreated: (agentId: string) => void;
}

export function ChatWindow({ conversationId, models, defaultModel, onAgentCreated }: ChatWindowProps) {
  const [model, setModel] = useState(defaultModel);
  const { messages, loadingHistory, historyError, sending, send, stop } = useChat(conversationId, onAgentCreated);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setModel(defaultModel);
  }, [defaultModel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <section className="chat-window">
      <header className="chat-header">
        <h2>{conversationId ? "Conversa" : "Nova conversa"}</h2>
        <ModelSelector models={models} value={model} onChange={setModel} disabled={sending} />
      </header>

      <div className="chat-messages">
        {loadingHistory && <p className="chat-status">Carregando historico...</p>}
        {!loadingHistory && historyError && (
          <p className="chat-status message-error">Falha ao carregar historico: {historyError}</p>
        )}
        {!loadingHistory && !historyError && messages.length === 0 && (
          <p className="chat-status">Envie uma mensagem para comecar.</p>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <div ref={bottomRef} />
      </div>

      <MessageInput disabled={loadingHistory} sending={sending} onSend={(text) => send(text, model)} onStop={stop} />
    </section>
  );
}
