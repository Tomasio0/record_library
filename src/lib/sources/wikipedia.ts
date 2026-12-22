import type { WikiArticle } from '../types';

const base = 'https://en.wikipedia.org/api/rest_v1/page';

export async function getWikipediaArticle(title: string, signal?: AbortSignal): Promise<WikiArticle> {
  const encoded = encodeURIComponent(title.replaceAll(' ', '_'));
  const [summaryResponse, htmlResponse] = await Promise.all([
    fetch(`${base}/summary/${encoded}`, { signal, headers: { Accept: 'application/json' } }),
    fetch(`${base}/html/${encoded}`, { signal, headers: { Accept: 'text/html' } }),
  ]);
  if (!summaryResponse.ok || !htmlResponse.ok) throw new Error(`Wikipedia article fetch failed (${summaryResponse.status}/${htmlResponse.status})`);
  const summary = await summaryResponse.json() as { title: string; extract: string; content_urls?: { desktop?: { page?: string } } };
  const html = await htmlResponse.text();
  const sections = html.split(/(?=<h[2-4]\b)/i).slice(1).flatMap((chunk) => {
    const heading = chunk.match(/<h([2-4])\b[^>]*>[\s\S]*?<\/h\1>/i)?.[0];
    if (!heading) return [];
    const titleText = plainText(heading).replace(/\[edit\]$/, '').trim();
    const body = chunk.slice(heading.length).split(/<h[2-4]\b/i)[0];
    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => plainText(match[1])).filter((value) => value.length > 35).slice(0, 8);
    return titleText && paragraphs.length ? [{ title: titleText, paragraphs }] : [];
  }).slice(0, 12);
  return { title: summary.title, extract: summary.extract, url: summary.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encoded}`, sections, attribution: 'Text adapted from Wikipedia; licensed under CC BY-SA.' };
}

function plainText(html: string): string {
  return html.replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

export function reuseInternalAlbumLinks(html: string, known: Map<string, string>): Array<{ title: string; albumId: string }> {
  const links: Array<{ title: string; albumId: string }> = [];
  for (const match of html.matchAll(/<a\b[^>]*href="\.\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = decodeURIComponent(match[1].split('#')[0].replaceAll('_', ' '));
    const id = known.get(normalizeTitle(title));
    if (id && !links.some((link) => link.albumId === id)) links.push({ title, albumId: id });
  }
  return links;
}

function normalizeTitle(title: string): string {
  return title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
