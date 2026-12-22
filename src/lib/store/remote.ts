import { seedStore } from './seed';
import type { LibraryStore } from './adapter';
import type { AlbumStatus, LibraryList, ListItem, ListeningLog, PersonalBackup } from '../types';

export class RemoteStoreUnavailable extends Error {}

export function createRemoteStore(apiUrl: string, getToken: () => string | null): LibraryStore {
  const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const token = getToken();
    if (!token) throw new RemoteStoreUnavailable('Enter your library access secret to connect.');
    let response: Response;
    try {
      response = await fetch(`${apiUrl.replace(/\/$/, '')}/api/${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init.headers },
      });
    } catch {
      throw new RemoteStoreUnavailable('The library service could not be reached.');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${response.status}).`);
    return body as T;
  };
  const now = () => new Date().toISOString();
  const id = () => crypto.randomUUID();
  return {
    getArtists: () => seedStore.getArtists(), getArtist: () => seedStore.getArtist(), getAlbums: () => seedStore.getAlbums(), getAlbum: (albumId) => seedStore.getAlbum(albumId),
    search: (query) => seedStore.search(query), getWikiLinks: () => seedStore.getWikiLinks(),
    getLogs: () => request<ListeningLog[]>('logs'),
    saveLog: async (input) => request<ListeningLog>('logs', { method: 'POST', body: JSON.stringify({ ...input, id: input.id ?? id(), createdAt: input.createdAt ?? now() }) }),
    deleteLog: async (logId) => { await request('logs/' + encodeURIComponent(logId), { method: 'DELETE' }); },
    getStatuses: () => request('statuses'),
    setStatus: async (albumId, status) => { await request(`statuses/${encodeURIComponent(albumId)}`, { method: 'PUT', body: JSON.stringify({ status }) }); },
    getLists: () => request<LibraryList[]>('lists'),
    createList: (input) => request<LibraryList>('lists', { method: 'POST', body: JSON.stringify(input) }),
    updateList: (listId, updates) => request<LibraryList>(`lists/${encodeURIComponent(listId)}`, { method: 'PATCH', body: JSON.stringify(updates) }),
    deleteList: async (listId) => { await request(`lists/${encodeURIComponent(listId)}`, { method: 'DELETE' }); },
    getListItems: (listId) => request<ListItem[]>(`lists/${encodeURIComponent(listId)}/items`),
    saveListItem: async (listId, albumId, note = '') => { await request(`lists/${encodeURIComponent(listId)}/items`, { method: 'POST', body: JSON.stringify({ albumId, note }) }); },
    updateListItem: async (itemId, updates) => { await request(`items/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: JSON.stringify(updates) }); },
    removeListItem: async (itemId) => { await request(`items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }); },
    reorderList: async (listId, albumIds) => { await request(`lists/${encodeURIComponent(listId)}/reorder`, { method: 'PUT', body: JSON.stringify({ albumIds }) }); },
    exportBackup: () => request<PersonalBackup>('backup/export'),
    importBackup: async (backup, mode) => { await request('backup/import', { method: 'POST', body: JSON.stringify({ backup, mode }) }); },
  };
}

export async function setupRemoteCatalog(apiUrl: string, token: string): Promise<void> {
  const response = await fetch(`${apiUrl.replace(/\/$/, '')}/api/catalog/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ entities: [
      ...seedStore.getArtists().map((artist) => ({ id: artist.id, type: 'artist', mbid: artist.id, name: artist.name, data: artist })),
      ...seedStore.getAlbums().map((album) => ({ id: album.id, type: 'album', mbid: album.id, name: album.title, data: album })),
    ] }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((body as { error?: string }).error ?? `Catalog setup failed (${response.status}).`);
}

export const isAlbumStatus = (value: unknown): value is AlbumStatus => value === 'want_to_listen' || value === 'listened' || value === 'owned';
