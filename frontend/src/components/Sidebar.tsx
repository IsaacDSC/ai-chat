import type { ConversationSummary } from "../types";
import { ConversationList } from "./ConversationList";

interface SidebarProps {
  conversations: ConversationSummary[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onDelete: (id: string) => void;
}

export function Sidebar({ conversations, loading, error, selectedId, onSelect, onDelete }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h1>Cursor Chat</h1>
        <button type="button" className="new-chat-button" onClick={() => onSelect(null)}>
          + Nova conversa
        </button>
      </div>

      {loading && <p className="sidebar-status">Carregando...</p>}
      {error && <p className="sidebar-status sidebar-error">{error}</p>}

      <ConversationList conversations={conversations} selectedId={selectedId} onSelect={onSelect} onDelete={onDelete} />
    </aside>
  );
}
