import Fuse from 'fuse.js';
import seed from '../../../data/seed/library.json';
import type { Album, SeedData } from '../types';
import type { LibraryCatalog } from './adapter';

const data = seed as SeedData;
const fuse = new Fuse(data.albums, { keys: ['title', 'artist'], threshold: 0.34, ignoreLocation: true });

export const seedStore: LibraryCatalog = {
  getArtists: () => data.artists ?? [data.artist],
  getArtist: () => data.artist,
  getAlbums: () => data.albums,
  getAlbum: (id): Album | undefined => data.albums.find((album) => album.id === id),
  search: (query) => query.trim() ? fuse.search(query).map((result) => result.item) : data.albums,
  getWikiLinks: () => data.wikiLinks,
};
