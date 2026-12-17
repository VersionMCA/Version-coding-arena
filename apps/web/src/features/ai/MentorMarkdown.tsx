import { useState } from 'react';
import Markdown from 'react-markdown';
import hljs from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import javascript from 'highlight.js/lib/languages/javascript';
import cpp from 'highlight.js/lib/languages/cpp';
import type { AIMessage } from '@arena/shared';
export function safeReference(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['docs.python.org', 'en.cppreference.com', 'cppreference.com', 'developer.mozilla.org', 'nodejs.org'].includes(url.hostname);
  } catch { return false; }
}
hljs.registerLanguage('python', python); hljs.registerLanguage('javascript', javascript); hljs.registerLanguage('cpp', cpp);
function CodeBlock({ text, language, allowCopy }: { text: string; language: string; allowCopy: boolean }) {
  const [copied, setCopied] = useState(false);
  const lang = ({ js: 'javascript', py: 'python', 'c++': 'cpp' } as Record<string,string>)[language] ?? language;
  // highlight.js escapes source before adding its own markup; raw model HTML is never rendered.
  const html = hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang }).value :
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return <div className="my-2 overflow-hidden rounded border border-line bg-bg">
    <div className="flex justify-between border-b border-line px-2 py-1 text-[10px] text-faint"><span>{language || 'Example'}</span>
      {allowCopy && <button onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => setCopied(false))}>{copied ? 'Copied' : 'Copy example'}</button>}</div>
    <pre className="overflow-auto p-2 text-[11px]"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
  </div>;
}
export function MentorMarkdown({ message, allowCopy }: { message: AIMessage; allowCopy: boolean }) {
  const urls = new Set(message.references?.filter(ref => safeReference(ref.url)).map(ref => ref.url));
  return <div className="mentor-markdown break-words text-xs leading-5"><Markdown skipHtml components={{
    img: () => null,
    a: ({ href, children }) => href && urls.has(href) && href.startsWith('https://') ? <a className="text-accent underline" href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
    pre: ({ children }) => <>{children}</>,
    code: ({ children, className }) => {
      const text = String(children);
      if (className || text.includes('\n')) return <CodeBlock text={text.replace(/\n$/, '')} language={className?.replace('language-', '') ?? ''} allowCopy={allowCopy} />;
      return <code className="rounded bg-bg px-1 font-mono text-accent">{children}</code>;
    },
    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
    ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-4">{children}</ul>,
    ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-4">{children}</ol>,
  }}>{message.content}</Markdown></div>;
}
