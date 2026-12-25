import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { canonicalPins } from './canonical-pins.mjs';
import { chooseRepresentativeArtwork } from './artwork-selection.mjs';

const USER_AGENT = 'RecordLibrary/0.1 (personal static library; local seed builder)';
const MB = 'https://musicbrainz.org/ws/2';
const ALBUMS = [
  'Show No Mercy', 'Hell Awaits', 'Reign in Blood', 'South of Heaven',
  'Seasons in the Abyss', 'Divine Intervention', 'Undisputed Attitude',
  'Diabolus in Musica', 'God Hates Us All', 'Christ Illusion',
  'World Painted Blood', 'Repentless',
];
const CACHE_DIR = resolve('data/.cache');
const FORCE_REFRESH = process.argv.includes('--refresh');
let lastMusicBrainzRequest = 0;
let lastWikipediaRequest = 0;

const delay = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
const cachePath = (url) => resolve(CACHE_DIR, `${createHash('sha256').update(url).digest('hex')}.json`);

async function cached(url, loader) {
  const path = cachePath(url);
  if (!FORCE_REFRESH) {
    try { return JSON.parse(await readFile(path, 'utf8')); } catch {}
  }
  const value = await loader();
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(path, JSON.stringify(value), 'utf8');
  return value;
}

async function getJson(url, { musicBrainz = false, headers = {} } = {}) {
  return cached(url, async () => {
  if (musicBrainz) {
    const wait = Math.max(0, 1050 - (Date.now() - lastMusicBrainzRequest));
    if (wait) await delay(wait);
    lastMusicBrainzRequest = Date.now();
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (url.includes('wikipedia.org')) {
      const wait = Math.max(0, 650 - (Date.now() - lastWikipediaRequest));
      if (wait) await delay(wait);
      lastWikipediaRequest = Date.now();
    }
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers } });
    if (response.ok) return response.json();
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(`${response.status} ${response.statusText}: ${url}`);
    const retryAfter = Number(response.headers.get('retry-after')) * 1000;
    await delay(Math.max(retryAfter || 0, 1200 * 2 ** attempt));
  }
  throw new Error(`Failed after retries: ${url}`);
  });
}

async function getText(url, headers = {}) {
  return cached(url, async () => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (url.includes('wikipedia.org')) {
      const wait = Math.max(0, 650 - (Date.now() - lastWikipediaRequest));
      if (wait) await delay(wait);
      lastWikipediaRequest = Date.now();
    }
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers } });
    if (response.ok) return response.text();
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(`${response.status} ${response.statusText}: ${url}`);
    const retryAfter = Number(response.headers.get('retry-after')) * 1000;
    await delay(Math.max(retryAfter || 0, 1500 * 2 ** attempt));
  }
  throw new Error(`Failed after retries: ${url}`);
  });
}

const mb = (path) => getJson(`${MB}/${path}${path.includes('?') ? '&' : '?'}fmt=json`, { musicBrainz: true });
const dateYear = (value = '') => Number.parseInt(value.slice(0, 4), 10) || null;
const norm = (value = '') => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function yearFormat(format, year) {
  const value = (format ?? '').toLowerCase();
  if (!value) return 0;
  if (year && year < 1988) return value.includes('vinyl') ? 4 : value.includes('cd') ? 2 : 1;
  if (year && year <= 2008) return value.includes('cd') ? 4 : value.includes('vinyl') ? 3 : 2;
  return value.includes('digital') ? 4 : value.includes('cd') ? 3 : 2;
}

function scoreRelease(release, hasFront, artistCountry = 'US') {
  const official = release.status === 'Official';
  const dateParts = release.date?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  const precision = dateParts?.[3] ? 3 : dateParts?.[2] ? 2 : dateParts?.[1] ? 1 : 0;
  const earliestDate = dateParts
    ? 1_000_000_000_000 - Number(dateParts[1]) * 100_000_000 - Number(dateParts[2] ?? 12) * 1_000_000 - Number(dateParts[3] ?? 31) * 10_000 + precision * 100
    : 0;
  const country = release.country === artistCountry;
  const media = release.media ?? [];
  const format = media.map((item) => item.format).filter(Boolean).join(', ');
  const completeness = [Boolean(media.some((item) => item.tracks?.length)), Boolean(release['label-info']?.length), Boolean(media.some((item) => item.tracks?.some((track) => track.length)))].filter(Boolean).length;
  const parts = [official ? 1_000_000_000_000_000 : 0, earliestDate, country ? 1_000 : 0, yearFormat(format, dateYear(release.date)) * 100, hasFront ? 10 : 0, completeness];
  return { total: parts.reduce((sum, value) => sum + value, 0), parts, official, countryMatch: country, hasFront, completeness, format };
}

function textFromHtml(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/\s+/g, ' ').trim();
}

function extractWikiSections(html) {
  const sections = [];
  const chunks = html.split(/(?=<h[2-4]\b)/i).slice(1);
  for (const chunk of chunks) {
    const heading = chunk.match(/<h([2-4])\b[^>]*>[\s\S]*?<\/h\1>/i)?.[0];
    if (!heading) continue;
    const title = textFromHtml(heading).replace(/\[edit\]$/, '').trim();
    const body = chunk.slice(heading.length).split(/<h[2-4]\b/i)[0];
    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => textFromHtml(match[1])).filter((text) => text.length > 35);
    if (title && paragraphs.length) sections.push({ title, paragraphs: paragraphs.slice(0, 8) });
    if (sections.length >= 12) break;
  }
  return sections;
}

async function wikipediaArticle(title) {
  const encoded = encodeURIComponent(title.replaceAll(' ', '_'));
  const base = `https://en.wikipedia.org/api/rest_v1/page`;
  const [summary, html] = await Promise.all([
    getJson(`${base}/summary/${encoded}`, { headers: { Accept: 'application/json' } }),
    getText(`${base}/html/${encoded}`, { Accept: 'text/html' }),
  ]);
  return { title: summary.title, extract: summary.extract, url: summary.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encoded}`, sections: extractWikiSections(html), attribution: 'Text adapted from Wikipedia; licensed under CC BY-SA.' };
}

async function wikipediaTitleFromWikidata(wikidataUrl) {
  const id = wikidataUrl?.match(/\bQ\d+\b/)?.[0];
  if (!id) return null;
  const url = new URL('https://www.wikidata.org/w/api.php');
  url.search = new URLSearchParams({ action: 'wbgetentities', ids: id, props: 'sitelinks', sitefilter: 'enwiki', format: 'json' }).toString();
  try {
    const body = await getJson(url.toString());
    return body.entities?.[id]?.sitelinks?.enwiki?.title ?? null;
  } catch { return null; }
}

function relationshipsOf(item) {
  return (item?.relations ?? []).map((relation) => ({
    type: relation.type,
    direction: relation.direction,
    begin: relation.begin ?? null,
    end: relation.end ?? null,
    target: relation.artist?.name ?? relation.label?.name ?? relation.work?.title ?? relation.url?.resource ?? null,
    mbid: relation.artist?.id ?? relation.label?.id ?? relation.work?.id ?? null,
    url: relation.url?.resource ?? null,
  }));
}

async function wikidataForWikipediaTitle(title, musicBrainzProperty = 'P436') {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({ action: 'query', titles: title, prop: 'pageprops', format: 'json' }).toString();
  const body = await getJson(url.toString());
  const page = Object.values(body.query?.pages ?? {})[0];
  const qid = page?.pageprops?.wikibase_item;
  if (!qid) return { qid: null, mbid: null };
  const entities = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims%7Clabels&languages=en&format=json`);
  const entity = entities.entities?.[qid];
  const mbid = entity?.claims?.[musicBrainzProperty]?.[0]?.mainsnak?.datavalue?.value ?? null;
  const dateClaim = entity?.claims?.P577?.[0]?.mainsnak?.datavalue?.value?.time ?? null;
  const firstReleaseDate = dateClaim?.match(/[+\-](\d{4})-(\d{2})-(\d{2})/)?.slice(1).join('-') ?? null;
  return { qid, mbid, firstReleaseDate };
}

function wikipediaTrackRows(html) {
  const sections = html.split(/<h[2-4]\b/i);
  const trackSection = sections.find((section) => /track\s*(listing|list)/i.test(textFromHtml(section.slice(0, 600))));
  const searchArea = trackSection ?? html;
  const table = searchArea.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0] ?? '';
  const tracks = [];
  for (const row of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => textFromHtml(cell[1]));
    if (!cells.length || !/^\d{1,2}$/.test(cells[0])) continue;
    const title = cells[1]?.replace(/^"|"$/g, '').trim();
    if (!title || /^total length$/i.test(title)) continue;
    const time = cells.find((value, index) => index > 1 && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(value));
    const parts = time?.split(':').map(Number);
    const length = parts ? parts.reduce((total, part) => total * 60 + part, 0) * 1000 : null;
    tracks.push({ position: Number(cells[0]), medium: 1, title, length, recordingMbid: null, artists: [] });
  }
  return tracks;
}

async function writeWikipediaFallback(reason) {
  try {
    const existing = JSON.parse(await readFile(resolve('data/seed/slayer.json'), 'utf8'));
    if (existing.albums?.some((album) => album.editions?.length && album.tracks?.length)) {
      console.warn('Keeping the existing full MusicBrainz seed; partial fallback will not replace it.');
      return;
    }
  } catch {}
  console.warn(`MusicBrainz API unavailable; writing a Wikipedia/Wikidata-backed partial seed. ${reason}`);
  const artistPage = await wikipediaArticle('Slayer');
  const artistIds = await wikidataForWikipediaTitle('Slayer', 'P434');
  const albums = await Promise.all(ALBUMS.map(async (title) => {
    const [wiki, ids, html] = await Promise.all([
      wikipediaArticle(title),
      wikidataForWikipediaTitle(title),
      getText(`https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title.replaceAll(' ', '_'))}`, { Accept: 'text/html' }),
    ]);
    const releaseGroupId = ids.mbid ?? `wikidata-${ids.qid ?? norm(title).replaceAll(' ', '-')}`;
    const tracks = wikipediaTrackRows(html);
    return {
      id: releaseGroupId,
      type: 'album',
      title,
      artist: 'Slayer',
      artistMbid: 'bdacc37b-8633-4bf8-9dd5-4662ee651aec',
      wikidataId: ids.qid,
      firstReleaseDate: ids.firstReleaseDate,
      primaryType: 'Album',
      secondaryTypes: [],
      canonicalReleaseId: '',
      canonicalScore: { total: 0, parts: [], official: false, countryMatch: false, hasFront: false, completeness: 0, format: '' },
      cover: null,
      tracks,
      editions: [],
      relations: [],
      wikipedia: wiki,
      sources: { musicBrainz: ids.mbid ? `https://musicbrainz.org/release-group/${ids.mbid}` : null, wikipedia: wiki.url },
      fetchedAt: new Date().toISOString(),
      metadataStatus: 'partial-wikidata-wikipedia',
    };
  }));
  const known = new Map(albums.map((album) => [norm(album.title), album.id]));
  const artistHtml = await getText('https://en.wikipedia.org/api/rest_v1/page/html/Slayer', { Accept: 'text/html' });
  const wikiLinks = [];
  for (const match of artistHtml.matchAll(/<a\b[^>]*href="\.\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = decodeURIComponent(match[1].split('#')[0].replaceAll('_', ' '));
    const albumId = known.get(norm(title));
    if (albumId && !wikiLinks.some((link) => link.albumId === albumId)) wikiLinks.push({ title, albumId, source: 'Wikipedia article link' });
  }
  const output = {
    schemaVersion: 1,
    artist: { id: artistIds.mbid ?? 'bdacc37b-8633-4bf8-9dd5-4662ee651aec', type: 'artist', name: 'Slayer', sortName: 'Slayer', wikidataId: artistIds.qid, country: 'US', area: 'Huntington Park, California, United States', begin: '1981', end: null, relations: [], wikipedia: artistPage, source: 'https://musicbrainz.org/artist/bdacc37b-8633-4bf8-9dd5-4662ee651aec' },
    albums,
    wikiLinks,
    generatedAt: new Date().toISOString(),
    musicBrainzUnavailable: true,
    notes: ['Partial Wikipedia/Wikidata fallback created while MusicBrainz API is returning 503. Run npm run seed:slayer again to replace this with release-group, edition, canonical release, cover, and credit data.', 'Wikipedia sections link to their source article and are CC BY-SA.', 'Cover images are not copied into this repository.'],
  };
  await mkdir('data/seed', { recursive: true });
  await writeFile(resolve('data/seed/slayer.json'), `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Wrote partial Wikipedia/Wikidata seed for ${albums.length} albums.`);
}

async function main() {
  console.log('Finding Slayer in MusicBrainz…');
  let search;
  try { search = await mb(`artist/?query=${encodeURIComponent('artist:Slayer')}&limit=10`); }
  catch (error) { await writeWikipediaFallback(error.message); return; }
  const artist = search.artists?.find((entry) => entry.name.toLowerCase() === 'slayer' && entry.type === 'Group') ?? search.artists?.[0];
  if (!artist) throw new Error('MusicBrainz did not return Slayer.');
  const artistFull = await mb(`artist/${artist.id}?inc=url-rels+artist-rels+aliases`);
  let groupsResult;
  try { groupsResult = await mb(`release-group?artist=${artist.id}&limit=100`); }
  catch (error) { await writeWikipediaFallback(error.message); return; }
  const groups = groupsResult['release-groups'] ?? [];
  const selected = ALBUMS.map((title) => {
    const matches = groups.filter((group) => norm(group.title) === norm(title));
    const group = matches.sort((a, b) => (a['primary-type'] === 'Album' ? -1 : 0) - (b['primary-type'] === 'Album' ? -1 : 0))[0];
    if (!group) throw new Error(`MusicBrainz release group missing: ${title}`);
    return group;
  });

  const albums = [];
  for (const [index, group] of selected.entries()) {
    console.log(`Loading ${index + 1}/${selected.length}: ${group.title}`);
    const detail = await mb(`release-group/${group.id}?inc=releases+url-rels`);
    const releases = detail.releases ?? [];
    const ranked = releases.map((release) => ({
      id: release.id,
      title: release.title,
      date: release.date ?? null,
      country: release.country ?? null,
      status: release.status ?? null,
      score: scoreRelease(release, false, artist.country ?? 'US'),
    })).sort((a, b) => b.score.total - a.score.total || (a.date ?? '').localeCompare(b.date ?? ''));
    // Check artwork only for the top five plausible originals, then fetch full detail for the winner.
    const artCandidates = ranked.slice(0, 5);
    await Promise.all(artCandidates.map(async (release) => {
      try {
        const art = await getJson(`https://coverartarchive.org/release/${release.id}`, { headers: { Accept: 'application/json' } });
        release.images = (art.images ?? []).map((image) => ({ id: image.id, types: image.types ?? [], front: Boolean(image.front), back: Boolean(image.back), comment: image.comment ?? '', approved: image.approved ?? null, original: image.image, thumbnails: image.thumbnails ?? {} }));
        release.score = scoreRelease(release, release.images.some((image) => image.front), artist.country ?? 'US');
      } catch { release.images = []; }
    }));
    const scored = ranked.sort((a, b) => b.score.total - a.score.total || (a.date ?? '').localeCompare(b.date ?? ''));
    const pin = canonicalPins[group.title];
    const chosen = pin ? scored.find((release) => release.id === pin.releaseId) : scored[0];
    if (pin && !chosen) throw new Error(`Pinned canonical release ${pin.releaseId} was not found for ${group.title}`);
    if (chosen && pin) chosen.pinReason = pin.reason;
    const full = await mb(`release/${chosen.id}?inc=recordings+artist-credits+labels+artist-rels+url-rels`);
    chosen.barcode = full.barcode ?? null;
    chosen.formats = (full.media ?? []).map((medium) => medium.format).filter(Boolean);
    chosen.labels = (full['label-info'] ?? []).map((entry) => ({ label: entry.label?.name ?? null, catalogNumber: entry['catalog-number'] ?? null }));
    chosen.tracks = (full.media ?? []).flatMap((medium, mediumIndex) => (medium.tracks ?? []).map((track) => ({
      position: Number(track.position) || 0,
      medium: mediumIndex + 1,
      title: track.title,
      length: track.length ?? track.recording?.length ?? null,
      recordingMbid: track.recording?.id ?? null,
      artists: track['artist-credit']?.map((credit) => ({ name: typeof credit === 'string' ? credit : credit.name ?? credit.artist?.name, mbid: credit.artist?.id ?? null })) ?? [],
    })));
    chosen.relations = relationshipsOf(full);
    chosen.source = `https://musicbrainz.org/release/${full.id}`;
    chosen.score = scoreRelease({ ...chosen, media: full.media, format: chosen.formats.join(', ') }, chosen.images?.some((image) => image.front) ?? false, artist.country ?? 'US');
    // Fetch candidate formats only after canonical selection so this separate artwork preference cannot affect it.
    for (const release of artCandidates) {
      if (release.id === chosen.id) release.formats = chosen.formats;
      else {
        const mediaDetail = await mb(`release/${release.id}?inc=media`);
        release.formats = (mediaDetail.media ?? []).map((medium) => medium.format).filter(Boolean);
      }
    }
    const canonical = chosen;
    if (!canonical) throw new Error(`No editions returned for ${group.title}`);
    const wdRel = (detail.relations ?? []).find((relation) => relation.type === 'wikidata');
    const wikiRel = (detail.relations ?? []).find((relation) => relation.type === 'wikipedia' && relation.url?.resource?.includes('en.wikipedia.org'));
    const wikiTitle = await wikipediaTitleFromWikidata(wdRel?.url?.resource) ?? wikiRel?.url.resource.split('/').pop()?.replaceAll('_', ' ') ?? null;
    let wiki = null;
    if (wikiTitle) { try { wiki = await wikipediaArticle(decodeURIComponent(wikiTitle)); } catch (error) { console.warn(`Wikipedia unavailable for ${group.title}: ${error.message}`); } }
    const editions = scored.map((release) => ({ id: release.id, title: release.title, date: release.date, country: release.country, status: release.status, format: release.formats?.join(', ') ?? null, labels: release.labels ?? [], images: release.images ?? [], score: release.score, source: `https://musicbrainz.org/release/${release.id}`, isCanonical: release.id === canonical.id }));
    const representativeCover = chooseRepresentativeArtwork(editions, group['first-release-date'] ?? null, canonical.id);
    albums.push({
      id: group.id,
      type: 'album',
      title: group.title,
      artist: artist.name,
      artistMbid: artist.id,
      wikidataId: wdRel?.url?.resource?.match(/\bQ\d+\b/)?.[0] ?? null,
      firstReleaseDate: group['first-release-date'] ?? null,
      primaryType: group['primary-type'] ?? null,
      secondaryTypes: group['secondary-types'] ?? [],
      canonicalReleaseId: canonical.id,
      canonicalScore: canonical.score,
      pinnedReleaseId: pin?.releaseId ?? null,
      canonicalPinReason: pin?.reason ?? null,
      cover: representativeCover,
      tracks: canonical.tracks,
      editions,
      relations: relationshipsOf(detail),
      wikipedia: wiki,
      sources: { musicBrainz: `https://musicbrainz.org/release-group/${group.id}`, wikipedia: wiki?.url ?? null },
      fetchedAt: new Date().toISOString(),
    });
  }

  const artistWikidataRel = (artistFull.relations ?? []).find((relation) => relation.type === 'wikidata');
  let artistWikiTitle = await wikipediaTitleFromWikidata(artistWikidataRel?.url?.resource) ?? (artistFull.relations ?? []).find((relation) => relation.type === 'wikipedia' && relation.url?.resource?.includes('en.wikipedia.org'))?.url.resource.split('/').pop()?.replaceAll('_', ' ') ?? 'Slayer';
  let artistWiki = null;
  try { artistWiki = await wikipediaArticle(decodeURIComponent(artistWikiTitle)); } catch (error) { console.warn(`Wikipedia unavailable for Slayer: ${error.message}`); }
  const albumTitles = new Map(albums.map((album) => [norm(album.title), album.id]));
  const wikiLinks = [];
  if (artistWikiTitle) {
    try {
      const html = await getText(`https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(artistWikiTitle.replaceAll(' ', '_'))}`, { Accept: 'text/html' });
      for (const match of html.matchAll(/<a\b[^>]*href="\.\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const title = decodeURIComponent(match[1].split('#')[0].replaceAll('_', ' '));
        const albumId = albumTitles.get(norm(title));
        if (albumId) wikiLinks.push({ title, albumId, source: 'Wikipedia article link' });
      }
    } catch {}
  }
  const output = {
    schemaVersion: 1,
    artist: {
      id: artist.id,
      type: 'artist',
      name: artist.name,
      wikidataId: artistWikidataRel?.url?.resource?.match(/\bQ\d+\b/)?.[0] ?? null,
      sortName: artist['sort-name'],
      country: artist.country ?? 'US',
      area: artist.area?.name ?? null,
      begin: artist['life-span']?.begin ?? null,
      end: artist['life-span']?.end ?? null,
      relations: relationshipsOf(artistFull),
      wikipedia: artistWiki,
      source: `https://musicbrainz.org/artist/${artist.id}`,
    },
    albums,
    wikiLinks: [...new Map(wikiLinks.map((link) => [link.albumId, link])).values()],
    generatedAt: new Date().toISOString(),
    notes: ['Seed data is cached in this file. Refreshing it sends MusicBrainz requests at no more than one per second.', 'Artwork is represented by Cover Art Archive URLs and is not stored in this repository.'],
  };
  const target = resolve('data/seed/slayer.json');
  await mkdir('data/seed', { recursive: true });
  await writeFile(target, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${albums.length} albums and ${albums.reduce((sum, album) => sum + album.editions.length, 0)} editions to ${target}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
