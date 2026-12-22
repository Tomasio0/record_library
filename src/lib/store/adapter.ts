import type { Album, AlbumStatus, LibraryList, ListItem, ListeningLog, PersonalBackup, SeedData } from '../types';

export interface LibraryCatalog {
  getArtists(): SeedData['artist'][];
  getArtist(): SeedData['artist'];
  getAlbums(): Album[];
  getAlbum(id: string): Album | undefined;
  search(query: string): Album[];
  getWikiLinks(): SeedData['wikiLinks'];
}

export interface LibraryStore extends LibraryCatalog {
  getLogs(): Promise<ListeningLog[]>;
  saveLog(log: Omit<ListeningLog, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<ListeningLog, 'id' | 'createdAt'>>): Promise<ListeningLog>;
  deleteLog(id: string): Promise<void>;
  getStatuses(): Promise<Array<{ albumId: string; status: AlbumStatus; updatedAt: string }>>;
  setStatus(albumId: string, status: AlbumStatus | null): Promise<void>;
  getLists(): Promise<LibraryList[]>;
  createList(input: Pick<LibraryList, 'name' | 'description' | 'isRanked'>): Promise<LibraryList>;
  updateList(id: string, updates: Partial<Pick<LibraryList, 'name' | 'description' | 'isRanked'>>): Promise<LibraryList>;
  deleteList(id: string): Promise<void>;
  getListItems(listId: string): Promise<ListItem[]>;
  saveListItem(listId: string, albumId: string, note?: string): Promise<void>;
  updateListItem(id: string, updates: Partial<Pick<ListItem, 'note' | 'position'>>): Promise<void>;
  removeListItem(id: string): Promise<void>;
  reorderList(listId: string, albumIds: string[]): Promise<void>;
  exportBackup(): Promise<PersonalBackup>;
  importBackup(backup: unknown, mode: 'replace' | 'merge'): Promise<void>;
}
