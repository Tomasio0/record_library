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
    const url = `${endpoint}/${path.replace(/^\//, '')}${path.includes('?') ? '&' : '?'}fmt=json`;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await waitForSlot();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5_000);
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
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
