import { readFile, writeFile } from 'node:fs/promises';
import { canonicalPins } from './canonical-pins.mjs';

const path = 'data/seed/slayer.json';
const dateScore = (date) => {
  const parts = date?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!parts) return 0;
  const precision = parts[3] ? 3 : parts[2] ? 2 : 1;
  return 1_000_000_000_000 - Number(parts[1]) * 100_000_000 - Number(parts[2] ?? 12) * 1_000_000 - Number(parts[3] ?? 31) * 10_000 + precision * 100;
};

function score(release, homeCountry) {
  const year = Number.parseInt(release.date?.slice(0, 4) ?? '', 10);
  const format = (release.format ?? '').toLowerCase();
  let eraFormat = 0;
  if (format && year < 1988) eraFormat = format.includes('vinyl') ? 4 : format.includes('cd') ? 2 : 1;
  else if (format && year <= 2008) eraFormat = format.includes('cd') ? 4 : format.includes('vinyl') ? 3 : 2;
  else if (format) eraFormat = format.includes('digital') ? 4 : format.includes('cd') ? 3 : 2;
  const components = {
    official: release.status === 'Official' ? 1_000_000_000_000_000 : 0,
    earliestDate: dateScore(release.date),
    homeCountry: release.country === homeCountry ? 1_000 : 0,
    eraFormat: eraFormat * 100,
    frontCover: release.images?.some((image) => image.front) ? 10 : 0,
    completeness: Number(Boolean(release.tracks?.length)) + Number(Boolean(release.labels?.length)) + Number(Boolean(release.labels?.some((label) => label.catalogNumber))) + Number(Boolean(release.barcode)),
  };
  return { total: Object.values(components).reduce((sum, value) => sum + value, 0), parts: Object.values(components), components, official: release.status === 'Official', countryMatch: release.country === homeCountry, hasFront: Boolean(release.images?.some((image) => image.front)), completeness: components.completeness, format: release.format ?? '' };
}

const data = JSON.parse(await readFile(path, 'utf8'));
for (const album of data.albums) {
  for (const edition of album.editions) edition.score = score(edition, data.artist.country || 'US');
  album.editions.sort((a, b) => b.score.total - a.score.total || (a.date ?? '').localeCompare(b.date ?? ''));
  const pin = canonicalPins[album.title];
  const canonical = pin ? album.editions.find((edition) => edition.id === pin.releaseId) : album.editions[0];
  if (pin && !canonical) throw new Error(`Pinned release ${pin.releaseId} was not found for ${album.title}`);
  if (!canonical) continue;
  album.editions.forEach((edition) => (edition.isCanonical = edition.id === canonical.id));
  album.canonicalReleaseId = canonical.id;
  album.canonicalScore = canonical.score;
  album.pinnedReleaseId = pin?.releaseId ?? null;
  album.canonicalPinReason = pin?.reason ?? null;
  const front = canonical.images.find((image) => image.front);
  album.cover = front ? { original: front.original, thumbnails: front.thumbnails, source: `https://coverartarchive.org/release/${canonical.id}` } : null;
}
data.generatedAt = new Date().toISOString();
data.notes = ['Canonical scores were refreshed from stored MusicBrainz data. Pilot pins select original official US releases and record the reason per album.', 'Tracklists were retained from the last full source import; refresh the seed when MusicBrainz is available to load tracklists for newly pinned releases.'];
await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(`Re-scored canonical releases for ${data.albums.length} albums using stored source data.`);
