import type { ChatMessage } from "../types";
import { MarkdownContent } from "./MarkdownContent";

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div className={`message-row ${isUser ? "message-row-user" : "message-row-assistant"}`}>
      <div className={`message-bubble ${isUser ? "message-bubble-user" : "message-bubble-assistant"}`}>
        {!isUser && message.thinking && <p className="message-thinking">{message.thinking}</p>}

        {!isUser && message.toolCalls && message.toolCalls.length > 0 && (
          <div className="tool-call-chips">
            {message.toolCalls.map((call) => (
              <span key={call.callId} className={`tool-chip tool-chip-${call.status}`}>
                {call.name}
                {call.status === "running" ? "…" : ""}
              </span>
            ))}
          </div>
        )}

        {isUser ? (
          <p className="message-text">
            {message.text || (message.status === "streaming" ? "…" : "")}
          </p>
        ) : message.text ? (
          <MarkdownContent content={message.text} />
        ) : (
          <p className="message-text">{message.status === "streaming" ? "…" : ""}</p>
        )}

        {message.status === "error" && message.errorMessage && (
          <p className="message-error">{message.errorMessage}</p>
        )}
      </div>
    </div>
  );
}
