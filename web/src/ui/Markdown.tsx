import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';
import { cn } from './cn.ts';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  // A remote image could load by itself and leak data: only same-origin relative or data: URLs are kept.
  const src = node.getAttribute('src');
  if (src !== null && !/^(data:image\/|\/(?![\/\\])|\.{1,2}\/|[\w-]+(\/|\.\w+$))/.test(src)) node.removeAttribute('src');
  node.removeAttribute('srcset');
  if (node.tagName === 'A' && node.getAttribute('href')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/** Converts Markdown to safe HTML: marked first, then DOMPurify (scripts, styles and event attributes are dropped). */
export function renderMarkdown(text: string): string {
  const html = marked.parse(text, { async: false, gfm: true });
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'svg', 'video', 'audio', 'source', 'picture', 'button', 'select', 'textarea'], FORBID_ATTR: ['style', 'class', 'id', 'background', 'poster'] });
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  // The content has been through DOMPurify.
  return <div className={cn('md text-base', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
