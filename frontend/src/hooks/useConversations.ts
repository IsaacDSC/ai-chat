import { useCallback, useEffect, useState } from "react";
import { deleteConversation, listConversations } from "../api/client";
import type { ConversationSummary } from "../types";

export function useConversations() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { conversations } = await listConversations();
      setConversations(conversations);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const remove = useCallback(async (agentId: string) => {
    await deleteConversation(agentId);
    setConversations((prev) => prev.filter((conversation) => conversation.id !== agentId));
  }, []);

  return { conversations, loading, error, refresh, remove };
}
