import { readFile, writeFile } from 'node:fs/promises';
import { canonicalPins } from './canonical-pins.mjs';

const path = 'data/seed/slayer.json';
const userAgent = 'RecordLibrary/0.1 (personal static library seed builder)';
let lastMusicBrainzRequest = 0;
const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
const secureUrl = (url) => typeof url === 'string' ? url.replace(/^http:/, 'https:') : url;

async function getJson(url, musicBrainz = false) {
  if (musicBrainz) {
    const wait = Math.max(0, 1050 - (Date.now() - lastMusicBrainzRequest));
    if (wait) await delay(wait);
    lastMusicBrainzRequest = Date.now();
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' } });
    if (response.ok) return response.json();
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(`${response.status} for ${url}`);
    await delay(Math.max(Number(response.headers.get('retry-after')) * 1000 || 0, 1500 * 2 ** attempt));
  }
  throw new Error(`Retries exceeded for ${url}`);
}

function makeScore(release, images, country) {
  const date = release.date ?? '';
  const parts = date.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  const precision = parts?.[3] ? 3 : parts?.[2] ? 2 : parts?.[1] ? 1 : 0;
  const earliestDate = parts ? 1_000_000_000_000 - Number(parts[1]) * 100_000_000 - Number(parts[2] ?? 12) * 1_000_000 - Number(parts[3] ?? 31) * 10_000 + precision * 100 : 0;
  const format = (release.media ?? []).map((medium) => medium.format).filter(Boolean).join(', ');
  const year = Number.parseInt(date.slice(0, 4), 10);
  let eraFormat = 0;
  if (format && year < 1988) eraFormat = format.toLowerCase().includes('vinyl') ? 4 : format.toLowerCase().includes('cd') ? 2 : 1;
  else if (format && year <= 2008) eraFormat = format.toLowerCase().includes('cd') ? 4 : format.toLowerCase().includes('vinyl') ? 3 : 2;
  else if (format) eraFormat = format.toLowerCase().includes('digital') ? 4 : format.toLowerCase().includes('cd') ? 3 : 2;
  const components = {
    official: release.status === 'Official' ? 1_000_000_000_000_000 : 0,
    earliestDate,
    homeCountry: release.country === country ? 1_000 : 0,
    eraFormat: eraFormat * 100,
    frontCover: images.some((image) => image.front) ? 10 : 0,
    completeness: Number(Boolean(release.media?.some((medium) => medium.tracks?.length))) + Number(Boolean(release.media?.some((medium) => medium.tracks?.some((track) => track.length)))) + Number(Boolean(release['label-info']?.length)) + Number(Boolean(release['label-info']?.some((info) => info['catalog-number']))) + Number(Boolean(release.barcode)),
  };
  return { total: Object.values(components).reduce((sum, value) => sum + value, 0), parts: Object.values(components), components, official: release.status === 'Official', countryMatch: release.country === country, hasFront: images.some((image) => image.front), completeness: components.completeness, format };
}

const relationshipList = (item) => (item.relations ?? []).map((relation) => ({
  type: relation.type,
  direction: relation.direction,
  begin: relation.begin ?? null,
  end: relation.end ?? null,
  target: relation.artist?.name ?? relation.label?.name ?? relation.work?.title ?? relation.url?.resource ?? null,
  mbid: relation.artist?.id ?? relation.label?.id ?? relation.work?.id ?? null,
  url: relation.url?.resource ?? null,
}));

const seed = JSON.parse(await readFile(path, 'utf8'));
for (const album of seed.albums) {
  const pin = canonicalPins[album.title];
  if (!pin) continue;
  console.log(`Refreshing pinned release: ${album.title}`);
  const release = await getJson(`https://musicbrainz.org/ws/2/release/${pin.releaseId}?inc=recordings+artist-credits+labels+artist-rels+url-rels&fmt=json`, true);
  let artwork = { images: [] };
  try { artwork = await getJson(`https://coverartarchive.org/release/${pin.releaseId}`); } catch {}
  const images = (artwork.images ?? []).map((image) => ({ types: image.types ?? [], front: Boolean(image.front), back: Boolean(image.back), original: secureUrl(image.image), thumbnails: Object.fromEntries(Object.entries(image.thumbnails ?? {}).map(([key, value]) => [key, secureUrl(value)])) }));
  const tracks = (release.media ?? []).flatMap((medium, mediumIndex) => (medium.tracks ?? []).map((track) => ({
    position: Number(track.position) || 0,
    medium: mediumIndex + 1,
    title: track.title,
    length: track.length ?? track.recording?.length ?? null,
    recordingMbid: track.recording?.id ?? null,
    artists: track['artist-credit']?.map((credit) => ({ name: typeof credit === 'string' ? credit : credit.name ?? credit.artist?.name, mbid: credit.artist?.id ?? null })) ?? [],
  })));
  const labels = (release['label-info'] ?? []).map((entry) => ({ label: entry.label?.name ?? null, catalogNumber: entry['catalog-number'] ?? null }));
  const format = (release.media ?? []).map((medium) => medium.format).filter(Boolean).join(', ');
  const edition = album.editions.find((item) => item.id === pin.releaseId);
  if (!edition) throw new Error(`Pinned release missing from edition list: ${pin.releaseId}`);
  Object.assign(edition, { title: release.title, date: release.date ?? edition.date, country: release.country ?? edition.country, status: release.status ?? edition.status, format, labels, barcode: release.barcode ?? null, images, score: makeScore(release, images, seed.artist.country || 'US'), source: `https://musicbrainz.org/release/${release.id}`, isCanonical: true });
  for (const other of album.editions) other.isCanonical = other.id === edition.id;
  album.canonicalReleaseId = edition.id;
  album.canonicalScore = edition.score;
  album.canonicalPinReason = pin.reason;
  album.pinnedReleaseId = edition.id;
  album.tracks = tracks;
  album.relations = relationshipList(release);
  const front = images.find((image) => image.front);
  album.cover = front ? { original: front.original, thumbnails: front.thumbnails, source: `https://coverartarchive.org/release/${release.id}` } : null;
}
seed.generatedAt = new Date().toISOString();
seed.notes = ['Canonical release scores are stored for explanation and debugging. Each pilot album is pinned to an official US release with its reason recorded.', 'The generated seed retains metadata and source URLs. Copyrighted images are loaded from Cover Art Archive and are not in the repository.'];
delete seed.musicBrainzUnavailable;
await writeFile(path, `${JSON.stringify(seed, null, 2)}\n`, 'utf8');
console.log(`Refreshed ${seed.albums.length} pinned releases and their tracklists.`);
