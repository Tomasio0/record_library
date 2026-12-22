import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: true });

export function safeMarkdown(source: string): string {
  return DOMPurify.sanitize(marked.parse(source) as string, { USE_PROFILES: { html: true } });
}
