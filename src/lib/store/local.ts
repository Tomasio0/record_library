import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { seedStore } from './seed';
import type { LibraryStore } from './adapter';
import type { AlbumStatus, LibraryList, ListItem, ListeningLog, PersonalBackup } from '../types';

interface StoredStatus { albumId: string; status: AlbumStatus; updatedAt: string }
interface RecordLibraryDb extends DBSchema {
  logs: { key: string; value: ListeningLog; indexes: { 'by-album': string; 'by-date': string } };
  statuses: { key: string; value: StoredStatus };
  lists: { key: string; value: LibraryList; indexes: { 'by-updated': string } };
  listItems: { key: string; value: ListItem; indexes: { 'by-list': string; 'by-album': string } };
}

const DATABASE_NAME = 'record-library-local';
const DATABASE_VERSION = 1;
let databasePromise: Promise<IDBPDatabase<RecordLibraryDb>> | undefined;
const now = () => new Date().toISOString();
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function db(): Promise<IDBPDatabase<RecordLibraryDb>> {
  databasePromise ??= openDB<RecordLibraryDb>(DATABASE_NAME, DATABASE_VERSION, {
    upgrade(database) {
      const logs = database.createObjectStore('logs', { keyPath: 'id' });
      logs.createIndex('by-album', 'albumId');
      logs.createIndex('by-date', 'listenedOn');
      database.createObjectStore('statuses', { keyPath: 'albumId' });
      const lists = database.createObjectStore('lists', { keyPath: 'id' });
      lists.createIndex('by-updated', 'updatedAt');
      const items = database.createObjectStore('listItems', { keyPath: 'id' });
      items.createIndex('by-list', 'listId');
      items.createIndex('by-album', 'albumId');
    },
  });
  return databasePromise;
}

function validateRating(value: number | null): void {
  if (value !== null && (!Number.isFinite(value) || value < 0.5 || value > 5 || value * 2 !== Math.round(value * 2))) {
    throw new Error('Rating must be blank or between 0.5 and 5 in half-star steps.');
  }
}

export const localStore: LibraryStore = {
  getArtists: () => seedStore.getArtists(),
  getArtist: () => seedStore.getArtist(),
  getAlbums: () => seedStore.getAlbums(),
  getAlbum: (id) => seedStore.getAlbum(id),
  search: (query) => seedStore.search(query),
  getWikiLinks: () => seedStore.getWikiLinks(),

  async getLogs() {
    const database = await db();
    return (await database.getAll('logs')).sort((a, b) => b.listenedOn.localeCompare(a.listenedOn) || b.createdAt.localeCompare(a.createdAt));
  },
  async saveLog(input) {
    validateRating(input.rating);
    if (!this.getAlbum(input.albumId)) throw new Error('This album is not in the library.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.listenedOn) || Number.isNaN(Date.parse(`${input.listenedOn}T00:00:00`))) throw new Error('Choose a valid listening date.');
    const database = await db();
    const existing = input.id ? await database.get('logs', input.id) : undefined;
    const entry: ListeningLog = {
      ...input,
      id: input.id ?? makeId(),
      createdAt: input.createdAt ?? existing?.createdAt ?? now(),
      updatedAt: now(),
      tags: [...new Set(input.tags.map((tag) => tag.trim()).filter(Boolean))],
      review: input.review.trim(),
    };
    await database.put('logs', entry);
    return entry;
  },
  async deleteLog(id) { await (await db()).delete('logs', id); },

  async getStatuses() {
    const database = await db();
    return database.getAll('statuses');
  },
  async setStatus(albumId, status) {
    if (!this.getAlbum(albumId)) throw new Error('This album is not in the library.');
    const database = await db();
    if (status === null) await database.delete('statuses', albumId);
    else await database.put('statuses', { albumId, status, updatedAt: now() });
  },

  async getLists() {
    const database = await db();
    return (await database.getAll('lists')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async createList(input) {
    const name = input.name.trim();
    if (!name) throw new Error('Give the list a name.');
    const timestamp = now();
    const list: LibraryList = { ...input, name, description: input.description.trim(), id: makeId(), createdAt: timestamp, updatedAt: timestamp };
    await (await db()).add('lists', list);
    return list;
  },
  async updateList(id, updates) {
    const database = await db();
    const existing = await database.get('lists', id);
    if (!existing) throw new Error('List not found.');
    const name = updates.name === undefined ? existing.name : updates.name.trim();
    if (!name) throw new Error('Give the list a name.');
    const list = { ...existing, ...updates, name, description: updates.description?.trim() ?? existing.description, updatedAt: now() };
    await database.put('lists', list);
    return list;
  },
  async deleteList(id) {
    const database = await db();
    const transaction = database.transaction(['lists', 'listItems'], 'readwrite');
    const keys = await transaction.objectStore('listItems').index('by-list').getAllKeys(id);
    for (const key of keys) await transaction.objectStore('listItems').delete(key);
    await transaction.objectStore('lists').delete(id);
    await transaction.done;
  },
  async getListItems(listId) {
    const database = await db();
    return (await database.getAllFromIndex('listItems', 'by-list', listId)).sort((a, b) => a.position - b.position);
  },
  async saveListItem(listId, albumId, note = '') {
    const database = await db();
    if (!await database.get('lists', listId)) throw new Error('List not found.');
    if (!this.getAlbum(albumId)) throw new Error('This album is not in the library.');
    const transaction = database.transaction(['listItems', 'lists'], 'readwrite');
    const items = await transaction.objectStore('listItems').index('by-list').getAll(listId);
    const existing = items.find((item) => item.albumId === albumId);
    await transaction.objectStore('listItems').put(existing
      ? { ...existing, note: note.trim() }
      : { id: makeId(), listId, albumId, position: items.length, note: note.trim() });
    const list = await transaction.objectStore('lists').get(listId);
    if (list) await transaction.objectStore('lists').put({ ...list, updatedAt: now() });
    await transaction.done;
  },
  async updateListItem(id, updates) {
    const database = await db();
    const item = await database.get('listItems', id);
    if (!item) throw new Error('List item not found.');
    await database.put('listItems', { ...item, ...updates, note: updates.note?.trim() ?? item.note });
  },
  async removeListItem(id) {
    const database = await db();
    await database.delete('listItems', id);
  },
  async reorderList(listId, albumIds) {
    const database = await db();
    const transaction = database.transaction(['listItems', 'lists'], 'readwrite');
    const items = await transaction.objectStore('listItems').index('by-list').getAll(listId);
    const itemByAlbum = new Map(items.map((item) => [item.albumId, item]));
    for (const [position, albumId] of albumIds.entries()) {
      const item = itemByAlbum.get(albumId);
      if (item) await transaction.objectStore('listItems').put({ ...item, position });
    }
    const list = await transaction.objectStore('lists').get(listId);
    if (list) await transaction.objectStore('lists').put({ ...list, updatedAt: now() });
    await transaction.done;
  },

  async exportBackup(): Promise<PersonalBackup> {
    const database = await db();
    const [logs, statuses, lists, listItems] = await Promise.all([
      database.getAll('logs'), database.getAll('statuses'), database.getAll('lists'), database.getAll('listItems'),
    ]);
    return { schemaVersion: 1, exportedAt: now(), logs, statuses, lists, listItems };
  },
  async importBackup(input, mode) {
    const backup = validateBackup(input);
    const database = await db();
    const transaction = database.transaction(['logs', 'statuses', 'lists', 'listItems'], 'readwrite');
    if (mode === 'replace') {
      await Promise.all(['logs', 'statuses', 'lists', 'listItems'].map((store) => transaction.objectStore(store as keyof RecordLibraryDb).clear()));
    }
    for (const record of backup.logs) await transaction.objectStore('logs').put(record);
    for (const record of backup.statuses) await transaction.objectStore('statuses').put(record);
    for (const record of backup.lists) await transaction.objectStore('lists').put(record);
    for (const record of backup.listItems) await transaction.objectStore('listItems').put(record);
    await transaction.done;
  },
};

export function validateBackup(input: unknown): PersonalBackup {
  if (!input || typeof input !== 'object') throw new Error('This file is not a Record Library backup.');
  const value = input as Partial<PersonalBackup>;
  if (value.schemaVersion !== 1 || !Array.isArray(value.logs) || !Array.isArray(value.statuses) || !Array.isArray(value.lists) || !Array.isArray(value.listItems)) {
    throw new Error('Unsupported backup format. Expected a version 1 Record Library backup.');
  }
  for (const log of value.logs) {
    if (!log || typeof log.id !== 'string' || typeof log.albumId !== 'string' || typeof log.listenedOn !== 'string' || !Array.isArray(log.tags) || typeof log.review !== 'string') throw new Error('The backup contains an invalid listening log.');
    validateRating(log.rating);
  }
  for (const status of value.statuses) if (!status || typeof status.albumId !== 'string' || !['want_to_listen', 'listened', 'owned'].includes(status.status)) throw new Error('The backup contains an invalid album status.');
  for (const list of value.lists) if (!list || typeof list.id !== 'string' || typeof list.name !== 'string') throw new Error('The backup contains an invalid list.');
  for (const item of value.listItems) if (!item || typeof item.id !== 'string' || typeof item.listId !== 'string' || typeof item.albumId !== 'string' || !Number.isFinite(item.position)) throw new Error('The backup contains an invalid list item.');
  return value as PersonalBackup;
}
