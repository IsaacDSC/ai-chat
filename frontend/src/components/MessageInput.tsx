import { useState, type FormEvent, type KeyboardEvent } from "react";

interface MessageInputProps {
  disabled: boolean;
  sending: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function MessageInput({ disabled, sending, onSend, onStop }: MessageInputProps) {
  const [value, setValue] = useState("");

  const submit = () => {
    if (!value.trim() || sending || disabled) return;
    onSend(value);
    setValue("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form className="message-input-form" onSubmit={handleSubmit}>
      <textarea
        className="message-input"
        placeholder="Escreva uma mensagem... (Enter para enviar, Shift+Enter para quebrar linha)"
        value={value}
        disabled={disabled}
        rows={1}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      {sending ? (
        <button type="button" className="stop-button" onClick={onStop}>
          Parar
        </button>
      ) : (
        <button type="submit" className="send-button" disabled={disabled || !value.trim()}>
          Enviar
        </button>
      )}
    </form>
  );
}
