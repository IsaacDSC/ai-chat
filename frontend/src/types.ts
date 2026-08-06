export interface ConversationSummary {
  id: string;
  title: string;
  summary?: string;
  status?: "running" | "finished" | "error";
  createdAt?: number;
  lastModified?: number;
}

export interface ModelParameterDefinition {
  id: string;
  displayName?: string;
  values: Array<{ value: string; displayName?: string }>;
}

export interface ModelVariant {
  params: Array<{ id: string; value: string }>;
  displayName: string;
  description?: string;
  isDefault?: boolean;
}

export interface SDKModel {
  id: string;
  displayName: string;
  description?: string;
  aliases?: string[];
  parameters?: ModelParameterDefinition[];
  variants?: ModelVariant[];
}

export interface TextBlock {
  type: "text";
  text: string;
}

export interface ToolUseBlock {
  type: "tool_use";
  id: string;
  name: string;
  input: unknown;
}

export type SDKMessage =
  | { type: "system"; agent_id: string; run_id: string; subtype?: "init"; tools?: string[] }
  | { type: "user"; agent_id: string; run_id: string; message: { role: "user"; content: TextBlock[] } }
  | {
      type: "assistant";
      agent_id: string;
      run_id: string;
      message: { role: "assistant"; content: Array<TextBlock | ToolUseBlock> };
    }
  | { type: "thinking"; agent_id: string; run_id: string; text: string; thinking_duration_ms?: number }
  | {
      type: "tool_call";
      agent_id: string;
      run_id: string;
      call_id: string;
      name: string;
      status: "running" | "completed" | "error";
      args?: unknown;
      result?: unknown;
    }
  | { type: "status"; agent_id: string; run_id: string; status: string; message?: string }
  | { type: "task"; agent_id: string; run_id: string; status?: string; text?: string }
  | { type: "request"; agent_id: string; run_id: string; request_id: string }
  | { type: "usage"; agent_id: string; run_id: string; usage: unknown };

export interface RunResult {
  id: string;
  requestId?: string;
  status: "finished" | "error" | "cancelled";
  result?: string;
  error?: { message: string; code?: string };
  durationMs?: number;
}

/** Formato retornado por `Agent.messages.list` (SDK). */
export interface AgentConversationTurnStep {
  thinkingMessage?: { text?: string; durationMs?: number };
  assistantMessage?: { text?: string };
  toolCall?: {
    toolCallId?: string;
    mcpToolCall?: {
      args?: { name?: string; toolName?: string; toolCallId?: string };
      result?: { success?: unknown; error?: unknown };
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface AgentConversationTurn {
  userMessage?: { text?: string };
  steps?: AgentConversationTurnStep[];
}

export interface AgentMessage {
  type?: "user" | "assistant";
  uuid?: string;
  agent_id?: string;
  /** Envelope do turn (`{ agentConversationTurn: ... }`) ou formato legado. */
  message?: { agentConversationTurn?: AgentConversationTurn } | unknown;
  /** Formato legado / hipotético com role+content. */
  role?: string;
  content?: unknown;
  [key: string]: unknown;
}

export type ChatMessageStatus = "streaming" | "done" | "error";

export interface ChatToolCall {
  callId: string;
  name: string;
  status: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: ChatMessageStatus;
  thinking?: string;
  toolCalls?: ChatToolCall[];
  errorMessage?: string;
}
