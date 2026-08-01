import type { ConversationSummary } from "../types";

interface ConversationListProps {
  conversations: ConversationSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function ConversationList({ conversations, selectedId, onSelect, onDelete }: ConversationListProps) {
  if (conversations.length === 0) {
    return <p className="sidebar-status">Nenhuma conversa ainda.</p>;
  }

  return (
    <ul className="conversation-list">
      {conversations.map((conversation) => (
        <li
          key={conversation.id}
          className={`conversation-item${conversation.id === selectedId ? " active" : ""}`}
        >
          <button
            type="button"
            className="conversation-title"
            title={conversation.summary ?? conversation.title}
            onClick={() => onSelect(conversation.id)}
          >
            {conversation.title}
          </button>
          <button
            type="button"
            className="conversation-delete"
            title="Excluir conversa"
            onClick={(event) => {
              event.stopPropagation();
              if (window.confirm("Excluir esta conversa permanentemente?")) {
                onDelete(conversation.id);
              }
            }}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
