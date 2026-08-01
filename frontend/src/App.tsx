import { useCallback, useState } from "react";
import "./App.css";
import { ChatWindow } from "./components/ChatWindow";
import { Sidebar } from "./components/Sidebar";
import { useConversations } from "./hooks/useConversations";
import { useModels } from "./hooks/useModels";

export default function App() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { conversations, loading, error, refresh, remove } = useConversations();
  const { models, defaultModel } = useModels();

  const handleAgentCreated = useCallback(
    (agentId: string) => {
      setSelectedId(agentId);
      refresh();
    },
    [refresh]
  );

  const handleDelete = useCallback(
    async (agentId: string) => {
      await remove(agentId);
      setSelectedId((current) => (current === agentId ? null : current));
    },
    [remove]
  );

  return (
    <div className="app-layout">
      <Sidebar
        conversations={conversations}
        loading={loading}
        error={error}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onDelete={handleDelete}
      />
      <ChatWindow
        conversationId={selectedId}
        models={models}
        defaultModel={defaultModel}
        onAgentCreated={handleAgentCreated}
      />
    </div>
  );
}
