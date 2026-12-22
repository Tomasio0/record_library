import { connectionSettings } from '../store/index';

const endpoint = 'https://musicbrainz.org/ws/2';
let requestQueue: Promise<void> = Promise.resolve();
let nextAllowedAt = 0;

async function waitForSlot(): Promise<void> {
  const wait = Math.max(0, nextAllowedAt - Date.now());
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  nextAllowedAt = Date.now() + 1_050;
}

export async function musicBrainzJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const task = requestQueue.then(async () => {
    const settings = typeof window === 'undefined' ? null : connectionSettings();
    const cleanPath = path.replace(/^\//, '');
    let url: string;
    let headers: HeadersInit = { Accept: 'application/json' };
    if (settings?.mode === 'remote' && settings.apiUrl && settings.token) {
      const [resource, query = ''] = cleanPath.split('?', 2);
      const encodedResource = resource.split('/').map(encodeURIComponent).join('/');
      const target = new URL(`${settings.apiUrl.replace(/\/$/, '')}/api/sources/musicbrainz/${encodedResource}`);
      new URLSearchParams(query).forEach((value, key) => target.searchParams.append(key, value));
      target.searchParams.set('fmt', 'json');
      url = target.toString();
      headers = { Accept: 'application/json', Authorization: `Bearer ${settings.token}` };
    } else {
      url = `${endpoint}/${cleanPath}${path.includes('?') ? '&' : '?'}fmt=json`;
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await waitForSlot();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5_000);
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const response = await fetch(url, { signal: controller.signal, headers });
        if (response.ok) return await response.json() as T;
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(`MusicBrainz request failed: ${response.status}`);
        const retryAfter = Number(response.headers.get('retry-after')) * 1_000;
        await new Promise((resolve) => setTimeout(resolve, Math.max(retryAfter || 0, 1_000 * 2 ** attempt)));
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', abort);
      }
    }
    throw new Error('MusicBrainz retries exceeded.');
  });
  requestQueue = task.then(() => undefined, () => undefined);
  return task;
}
