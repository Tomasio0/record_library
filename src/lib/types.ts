export type EntityType = 'artist' | 'album' | 'release' | 'song' | 'recording' | 'person' | 'label';

export interface Track {
  position: number;
  medium: number;
  title: string;
  length: number | null;
  recordingMbid: string | null;
  artists: Array<{ name: string; mbid: string | null }>;
}

export interface Edition {
  id: string;
  title: string;
  date: string | null;
  country: string | null;
  status: string | null;
  format: string | null;
  labels: Array<{ label: string | null; catalogNumber: string | null }>;
  images: ArtworkImage[];
  score: { total: number; parts: number[]; official: boolean; countryMatch: boolean; hasFront: boolean; completeness: number; format: string };
  source: string;
  isCanonical: boolean;
}

export interface WikiSection { title: string; paragraphs: string[] }
export interface WikiArticle {
  title: string;
  extract: string;
  url: string;
  sections: WikiSection[];
  attribution: string;
}

export interface ArtworkImage {
  id?: number | string;
  types?: string[];
  front?: boolean;
  back?: boolean;
  comment?: string;
  approved?: boolean | null;
  original: string;
  thumbnails: Record<string, string>;
  source?: string;
  releaseId?: string;
}

export interface Album {
  id: string;
  type: 'album';
  title: string;
  artist: string;
  artistMbid: string;
  wikidataId: string | null;
  firstReleaseDate: string | null;
  primaryType: string | null;
  secondaryTypes: string[];
  canonicalReleaseId: string;
  canonicalScore: Edition['score'];
  pinnedReleaseId?: string | null;
  canonicalPinReason?: string | null;
  cover: (ArtworkImage & { source: string }) | null;
  tracks: Track[];
  editions: Edition[];
  relations: Array<{ type: string; direction: string; begin: string | null; end: string | null; target: string | null; mbid: string | null; url: string | null }>;
  wikipedia: WikiArticle | null;
  sources: { musicBrainz: string | null; wikipedia: string | null };
  fetchedAt: string;
  metadataStatus?: 'partial-wikidata-wikipedia' | 'complete';
}

export interface SeedData {
  schemaVersion: number;
  artist: {
    id: string;
    type: 'artist';
    name: string;
    wikidataId: string | null;
    sortName: string;
    country: string;
    area: string | null;
    begin: string | null;
    end: string | null;
    relations: Album['relations'];
    wikipedia: WikiArticle | null;
    source: string;
  };
  artists?: SeedData['artist'][];
  albums: Album[];
  wikiLinks: Array<{ title: string; albumId: string; source: string }>;
  generatedAt: string;
  notes: string[];
  musicBrainzUnavailable?: boolean;
}

export type AlbumStatus = 'want_to_listen' | 'listened' | 'owned';

export interface ListeningLog {
  id: string;
  albumId: string;
  listenedOn: string;
  rating: number | null;
  review: string;
  tags: string[];
  isRelisten: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryList {
  id: string;
  name: string;
  description: string;
  isRanked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListItem {
  id: string;
  listId: string;
  albumId: string;
  position: number;
  note: string;
}

export interface PersonalBackup {
  schemaVersion: 1;
  exportedAt: string;
  logs: ListeningLog[];
  statuses: Array<{ albumId: string; status: AlbumStatus; updatedAt: string }>;
  lists: LibraryList[];
  listItems: ListItem[];
}
