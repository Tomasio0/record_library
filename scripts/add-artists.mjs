import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const artistsToLoad = [
  ['Metallica', '65f4f0c5-ef9e-490c-aee3-909e7ae6b2ab'], ['Megadeth', 'a9044915-8be3-4c7e-b11f-9e2d2ea0a91e'],
  ['Iron Maiden', 'ca891d65-d9b0-4258-89f7-e6ba29d83767'], ['Black Sabbath', '5182c1d9-c7d2-4dad-afa0-ccfeada921a8'],
  ['Judas Priest', '6b335658-22c8-485d-93de-0bc29a1d0349'], ['Pantera', '541f16f5-ad7a-428e-af89-9fa1b16d3c9c'],
  ['Nirvana', '5b11f4ce-a62d-471e-81fc-a69a8278c7da'], ['AC/DC', '66c662b6-6e2f-4930-8610-912e24c63ed1'],
  ['Led Zeppelin', '678d88b2-87b0-403b-b63d-5da7465aecc3'], ['Motörhead', '57961a97-3796-4bf7-9f02-a985a8979ae9'],
];
const cacheDir = resolve('data/.cache');
let last = 0;
const norm = (s = '') => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function mb(path) {
  const url = `https://musicbrainz.org/ws/2/${path}${path.includes('?') ? '&' : '?'}fmt=json`;
  const cache = resolve(cacheDir, `${createHash('sha256').update(url).digest('hex')}.json`);
  try { return JSON.parse(await readFile(cache, 'utf8')); } catch {}
  for (let attempt = 0; attempt < 10; attempt++) {
    const wait = Math.max(0, 1100 - (Date.now() - last)); if (wait) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'RecordLibrary/0.1 (personal static library)' }, signal: AbortSignal.timeout(20000) });
    if (response.ok) { const value = await response.json(); await mkdir(cacheDir, { recursive: true }); await writeFile(cache, JSON.stringify(value)); return value; }
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 9) throw new Error(`${response.status} from MusicBrainz for ${path}`);
    await new Promise(r => setTimeout(r, 5000 * (attempt + 1)));
  }
}
const old = JSON.parse(await readFile(resolve('data/seed/slayer.json'), 'utf8'));
const artists = [old.artist], albums = [...old.albums];
for (const [name, mbid] of artistsToLoad) {
  console.log(`Loading ${name}`);
  const artist = await mb(`artist/${mbid}`);
  if (artist.type !== 'Group') throw new Error(`MusicBrainz ID is not a group: ${name}`);
  const full = await mb(`artist/${artist.id}?inc=url-rels+artist-rels&`);
  const groups = await mb(`release-group?artist=${artist.id}&type=album&limit=100`);
  const artistData = { id: artist.id, type: 'artist', name: artist.name, wikidataId: null, sortName: artist['sort-name'], country: artist.country ?? '', area: artist.area?.name ?? null, begin: artist['life-span']?.begin ?? null, end: artist['life-span']?.end ?? null, relations: [], wikipedia: null, source: `https://musicbrainz.org/artist/${artist.id}` };
  artists.push(artistData);
  const selected = (groups['release-groups'] ?? []).filter(g => g['primary-type'] === 'Album' && !(g['secondary-types'] ?? []).some(t => /compilation|live|soundtrack/i.test(t)));
  for (const g of selected) albums.push({ id: g.id, type: 'album', title: g.title, artist: artist.name, artistMbid: artist.id, wikidataId: null, firstReleaseDate: g['first-release-date'] ?? null, primaryType: g['primary-type'], secondaryTypes: g['secondary-types'] ?? [], canonicalReleaseId: '', canonicalScore: { total: 0, parts: [], official: false, countryMatch: false, hasFront: false, completeness: 0, format: '' }, cover: null, tracks: [], editions: [], relations: [], wikipedia: null, sources: { musicBrainz: `https://musicbrainz.org/release-group/${g.id}`, wikipedia: null }, fetchedAt: new Date().toISOString(), metadataStatus: 'partial-wikidata-wikipedia' });
  console.log(`  ${selected.length} studio albums`);
}
const output = { ...old, artists, albums, generatedAt: new Date().toISOString(), notes: [...(old.notes ?? []), 'Additional artist release groups and first release dates are sourced from MusicBrainz. Their tracklists, editions, cover art, and articles have not yet been enriched.'] };
await writeFile(resolve('data/seed/library.json'), `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote ${artists.length} artists and ${albums.length} albums.`);
