export interface CoverArtImage {
  front: boolean;
  back: boolean;
  image: string;
  thumbnails: Record<string, string>;
}

export async function getCoverArt(releaseMbid: string, signal?: AbortSignal): Promise<CoverArtImage[]> {
  const response = await fetch(`https://coverartarchive.org/release/${releaseMbid}`, { signal, headers: { Accept: 'application/json' } });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Cover Art Archive request failed: ${response.status}`);
  const body = await response.json() as { images?: Array<{ front?: boolean; back?: boolean; image: string; thumbnails?: Record<string, string> }> };
  const https = (url: string) => url.replace(/^http:/, 'https:');
  return (body.images ?? []).map((image) => ({ front: Boolean(image.front), back: Boolean(image.back), image: https(image.image), thumbnails: Object.fromEntries(Object.entries(image.thumbnails ?? {}).map(([key, value]) => [key, https(value)])) }));
}
