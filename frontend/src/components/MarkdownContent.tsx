import { useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

interface MarkdownContentProps {
  content: string;
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard failures (e.g. insecure context)
    }
  };

  if (!content) return null;

  return (
    <div className="markdown-content">
      <button
        type="button"
        className="markdown-copy-button"
        onClick={handleCopy}
        title="Copiar markdown"
        aria-label="Copiar markdown"
      >
        {copied ? "Copiado!" : "Copiar"}
      </button>
      <div className="markdown-body">
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
          {content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
