export interface WikidataEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string; url?: string }>;
  claims?: Record<string, unknown[]>;
}

export async function getEnglishWikipediaTitle(wikidataId: string, signal?: AbortSignal): Promise<string | null> {
  if (!/^Q\d+$/.test(wikidataId)) return null;
  const url = new URL('https://www.wikidata.org/w/api.php');
  url.search = new URLSearchParams({ action: 'wbgetentities', ids: wikidataId, props: 'sitelinks', sitefilter: 'enwiki', format: 'json', origin: '*' }).toString();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Wikidata request failed: ${response.status}`);
  const body = await response.json() as { entities?: Record<string, WikidataEntity> };
  return body.entities?.[wikidataId]?.sitelinks?.enwiki?.title ?? null;
}
