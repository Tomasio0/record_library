import type { LibraryStore } from './adapter';
import { localStore } from './local';
import { createRemoteStore, setupRemoteCatalog } from './remote';

const API_URL_KEY = 'record-library-api-url';
const TOKEN_KEY = 'record-library-api-token';
const MODE_KEY = 'record-library-store-mode';
const defaultApiUrl = import.meta.env.VITE_LIBRARY_API_URL ?? 'https://record-library-api.tomasio0.workers.dev';

export function connectionSettings() {
  return {
    apiUrl: localStorage.getItem(API_URL_KEY) ?? defaultApiUrl,
    token: localStorage.getItem(TOKEN_KEY) ?? '',
    mode: localStorage.getItem(MODE_KEY) === 'remote' ? 'remote' as const : 'local' as const,
  };
}

export async function connectRemote(apiUrl: string, token: string, migrateLocal: boolean): Promise<void> {
  const normalizedUrl = apiUrl.trim().replace(/\/$/, '');
  if (!/^https?:\/\//i.test(normalizedUrl)) throw new Error('Enter the Worker URL, including https://.');
  if (!token.trim()) throw new Error('Enter the library access secret.');
  await setupRemoteCatalog(normalizedUrl, token.trim());
  if (migrateLocal) await createRemoteStore(normalizedUrl, () => token.trim()).importBackup(await localStore.exportBackup(), 'merge');
  localStorage.setItem(API_URL_KEY, normalizedUrl);
  localStorage.setItem(TOKEN_KEY, token.trim());
  localStorage.setItem(MODE_KEY, 'remote');
}

export function useLocalStore(): void {
  localStorage.setItem(MODE_KEY, 'local');
}

function activeStore(): LibraryStore {
  const settings = connectionSettings();
  return settings.mode === 'remote' && settings.apiUrl && settings.token
    ? createRemoteStore(settings.apiUrl, () => settings.token)
    : localStore;
}

export const libraryStore = new Proxy({} as LibraryStore, {
  get(_target, property) {
    const store = activeStore();
    const value = Reflect.get(store, property, store);
    return typeof value === 'function' ? value.bind(store) : value;
  },
});
