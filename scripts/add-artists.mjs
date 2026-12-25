import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { chooseRepresentativeArtwork } from './artwork-selection.mjs';

const artistIds = [
  ['Metallica', '65f4f0c5-ef9e-490c-aee3-909e7ae6b2ab'], ['Megadeth', 'a9044915-8be3-4c7e-b11f-9e2d2ea0a91e'],
  ['Iron Maiden', 'ca891d65-d9b0-4258-89f7-e6ba29d83767'], ['Black Sabbath', '5182c1d9-c7d2-4dad-afa0-ccfeada921a8'],
  ['Judas Priest', '6b335658-22c8-485d-93de-0bc29a1d0349'], ['Pantera', '541f16f5-ad7a-428e-af89-9fa1b16d3c9c'],
  ['Nirvana', '5b11f4ce-a62d-471e-81fc-a69a8278c7da'], ['AC/DC', '66c662b6-6e2f-4930-8610-912e24c63ed1'],
  ['Led Zeppelin', '678d88b2-87b0-403b-b63d-5da7465aecc3'], ['Motörhead', '57961a97-3796-4bf7-9f02-a985a8979ae9'],
];
const cacheDir = resolve('data/.cache');
const target = resolve('data/seed/library.json');
const force = process.argv.includes('--refresh');
const refreshArtworkOnly = process.argv.includes('--refresh-artwork');
const artistFilter = process.argv.find(arg => arg.startsWith('--artist='))?.slice('--artist='.length);
const albumLimit = Number(process.argv.find(arg => arg.startsWith('--limit='))?.slice('--limit='.length)) || Infinity;
const excludedTitles = new Set([
  'A Quiet Night In', 'The Beat Sessions', 'Dance of Death Interview CD', 'Interview CD',
  'The Lost 1970 Avro Sessions', 'Come To The Sabbath', 'Studio Outtakes 1969',
  'Ultimate Rare Tracks… But Who’s Listening?', 'Trust No One', '“Bonfire” World Premiere',
  'Power Metal / Only Time Will Tell', 'Four Cow-Boys From Hell', 'Metal Magic / Go for the Throat',
  'A Not So Vulgar Display of Power', 'Sure You\'re Right!', 'Texas 1993', 'Showdown',
  'The Lost Sessions, Vol. 4', 'The Lost Sessions, Vol. 5', 'The Lost Sessions, Vol. 8',
  'The Lost Sessions, Vol. 10: All Roads Lead to Headley Grange II',
  'The Lost Sessions, Vol. 12: All Roads Lead to Headley Grange III',
  'Rock Report Led Zeppelin Stairway to Heaven', 'Interview Disc 2003',
  'Led Zeppelin II Multi Track Mixdowns', 'Totally Tangible',
]);
const delays = { musicbrainz: 1100, wikipedia: 700, wikidata: 700, other: 0 };
const lastRequest = new Map();
const delay = ms => new Promise(done => setTimeout(done, ms));
const norm = (value = '') => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cachedPath = url => resolve(cacheDir, `${createHash('sha256').update(url).digest('hex')}.json`);

async function requestJson(url, kind = 'other') {
  const cache = cachedPath(url);
  if (!force) { try { return JSON.parse(await readFile(cache, 'utf8')); } catch {} }
  const headers = { Accept: 'application/json', 'User-Agent': 'RecordLibrary/0.1 (personal static library; contact via GitHub repository)' };
  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = lastRequest.get(kind) ?? 0;
    await delay(Math.max(0, (delays[kind] ?? 0) - (Date.now() - previous)));
    lastRequest.set(kind, Date.now());
    let response;
    try { response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); }
    catch (error) {
      if (attempt === 5) throw new Error(`Network request failed after retries: ${url}: ${error.message}`);
      await delay(2500 * (attempt + 1));
      continue;
    }
    if (response.ok) {
      const value = await response.json();
      await mkdir(cacheDir, { recursive: true });
      await writeFile(cache, JSON.stringify(value));
      return value;
    }
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 5) throw new Error(`${response.status} ${response.statusText}: ${url}`);
    const retryAfter = Number(response.headers.get('retry-after')) * 1000;
    await delay(Math.max(retryAfter || 0, 2500 * (attempt + 1)));
  }
  throw new Error(`Request failed: ${url}`);
}

async function requestText(url, kind = 'wikipedia') {
  const cache = cachedPath(`${url}#text`);
  if (!force) { try { return await readFile(cache, 'utf8'); } catch {} }
  for (let attempt = 0; attempt < 6; attempt++) {
    const previous = lastRequest.get(kind) ?? 0;
    await delay(Math.max(0, (delays[kind] ?? 0) - (Date.now() - previous)));
    lastRequest.set(kind, Date.now());
    let response;
    try { response = await fetch(url, { headers: { Accept: 'text/html', 'User-Agent': 'RecordLibrary/0.1 (personal static library)' }, signal: AbortSignal.timeout(20000) }); }
    catch (error) {
      if (attempt === 5) throw new Error(`Network request failed after retries: ${url}: ${error.message}`);
      await delay(2500 * (attempt + 1));
      continue;
    }
    if (response.ok) {
      const value = await response.text();
      await mkdir(cacheDir, { recursive: true });
      await writeFile(cache, value, 'utf8');
      return value;
    }
    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 5) throw new Error(`${response.status} ${response.statusText}: ${url}`);
    const retryAfter = Number(response.headers.get('retry-after')) * 1000;
    await delay(Math.max(retryAfter || 0, 2500 * (attempt + 1)));
  }
  throw new Error(`Request failed: ${url}`);
}

const mb = path => requestJson(`https://musicbrainz.org/ws/2/${path}${path.includes('?') ? '&' : '?'}fmt=json`, 'musicbrainz');
const textFromHtml = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16))).replace(/\s+/g, ' ').trim();

function sectionsFromHtml(html) {
  const sections = [];
  const chunks = html.split(/(?=<h[2-4]\b)/i).slice(1);
  for (const chunk of chunks) {
    const heading = chunk.match(/<h([2-4])\b[^>]*>[\s\S]*?<\/h\1>/i)?.[0];
    if (!heading) continue;
    const title = textFromHtml(heading).replace(/\[edit\]$/, '').trim();
    const body = chunk.slice(heading.length).split(/<h[2-4]\b/i)[0];
    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(match => textFromHtml(match[1])).filter(text => text.length > 35).slice(0, 8);
    if (title && paragraphs.length) sections.push({ title, paragraphs });
    if (sections.length >= 12) break;
  }
  return sections;
}

function relationsOf(item) {
  return (item?.relations ?? []).map(relation => ({
    type: relation.type, direction: relation.direction, begin: relation.begin ?? null, end: relation.end ?? null,
    target: relation.artist?.name ?? relation.label?.name ?? relation.work?.title ?? relation.url?.resource ?? null,
    mbid: relation.artist?.id ?? relation.label?.id ?? relation.work?.id ?? null, url: relation.url?.resource ?? null,
  }));
}

function relationUrl(relations, type) { return relations.find(relation => relation.type === type)?.url?.resource ?? null; }
function wikiTitleFromUrl(url) { return url?.includes('en.wikipedia.org/wiki/') ? decodeURIComponent(url.split('/wiki/')[1].split('#')[0]).replaceAll('_', ' ') : null; }
function wikidataId(url) { return url?.match(/\bQ\d+\b/)?.[0] ?? null; }

async function wikiTitleFromWikidata(url) {
  const id = wikidataId(url);
  if (!id) return null;
  const params = new URLSearchParams({ action: 'wbgetentities', ids: id, props: 'sitelinks', sitefilter: 'enwiki', format: 'json' });
  try { return (await requestJson(`https://www.wikidata.org/w/api.php?${params}`, 'wikidata')).entities?.[id]?.sitelinks?.enwiki?.title ?? null; }
  catch (error) { console.warn(`Wikidata lookup failed for ${id}: ${error.message}`); return null; }
}

async function findWikipediaTitle(title, artist) {
  const params = new URLSearchParams({ action: 'query', list: 'search', srnamespace: '0', srlimit: '10', srsearch: `${title} ${artist} album`, format: 'json' });
  const result = await requestJson(`https://en.wikipedia.org/w/api.php?${params}`, 'wikipedia');
  const pages = result.query?.search ?? [];
  const wanted = new Set([norm(title), norm(`${title} (album)`)]);
  return pages.find(page => wanted.has(norm(page.title)))?.title ?? null;
}

async function wikipediaArticle(title) {
  const encoded = encodeURIComponent(title.replaceAll(' ', '_'));
  const summary = await requestJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`, 'wikipedia');
  const html = await requestText(`https://en.wikipedia.org/api/rest_v1/page/html/${encoded}`);
  return {
    article: { title: summary.title, extract: summary.extract ?? '', url: summary.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encoded}`, sections: sectionsFromHtml(html), attribution: 'Text adapted from Wikipedia; licensed under CC BY-SA.' },
    html,
  };
}

async function resolveWikipediaTitle(relations, title, artist, kind = 'album') {
  const qid = relationUrl(relations, 'wikidata');
  const wikidataTitle = await wikiTitleFromWikidata(qid);
  const directTitle = wikiTitleFromUrl(relationUrl(relations, 'wikipedia'));
  if (wikidataTitle) return { title: wikidataTitle, wikidataId: wikidataId(qid) };
  if (directTitle) return { title: directTitle, wikidataId: wikidataId(qid) };
  if (kind === 'artist') {
    const title = await findWikipediaTitle(title, title);
    return { title, wikidataId: wikidataId(qid) };
  }
  return { title: await findWikipediaTitle(title, artist), wikidataId: wikidataId(qid) };
}

function scoreRelease(release, hasFront, artistCountry) {
  const official = release.status === 'Official';
  const year = Number.parseInt(release.date?.slice(0, 4) ?? '', 10) || 9999;
  const home = release.country === artistCountry;
  const format = (release.media ?? []).map(medium => medium.format).filter(Boolean).join(', ');
  const completeness = [Boolean(release.media?.some(medium => medium.tracks?.length)), Boolean(release['label-info']?.length), Boolean(release.media?.some(medium => medium.tracks?.some(track => track.length)))].filter(Boolean).length;
  const parts = [official ? 1_000_000_000_000 : 0, year < 9999 ? 1_000_000_000 - year * 100_000 : 0, home ? 1000 : 0, hasFront ? 10 : 0, completeness];
  return { total: parts.reduce((sum, value) => sum + value, 0), parts, official, countryMatch: home, hasFront, completeness, format };
}

function tracksFromRelease(full) {
  return (full.media ?? []).flatMap((medium, mediumIndex) => (medium.tracks ?? []).map(track => ({
    position: Number(track.position) || 0, medium: mediumIndex + 1, title: track.title,
    length: track.length ?? track.recording?.length ?? null, recordingMbid: track.recording?.id ?? null,
    artists: track['artist-credit']?.map(credit => ({ name: typeof credit === 'string' ? credit : credit.name ?? credit.artist?.name, mbid: credit.artist?.id ?? null })) ?? [],
  })));
}

async function artworkFor(releaseId) {
  try {
    const art = await requestJson(`https://coverartarchive.org/release/${releaseId}`, 'other');
    return (art.images ?? []).map(image => ({ id: image.id, types: image.types ?? [], front: Boolean(image.front), back: Boolean(image.back), comment: image.comment ?? '', approved: image.approved ?? null, original: image.image, thumbnails: image.thumbnails ?? {} }));
  } catch { return []; }
}

function persist(data) { return writeFile(target, `${JSON.stringify(data, null, 2)}\n`, 'utf8'); }

async function updateRepresentativeArtwork(album) {
  const editions = album.editions.map(edition => ({ ...edition, images: [...(edition.images ?? [])] }));
  for (const edition of editions) {
    if (edition.images.some(image => image.front)) {
      const currentCaa = await artworkFor(edition.id);
      if (currentCaa.length) {
        const preserved = new Map(edition.images.map(image => [image.original, image]));
        for (const image of currentCaa) preserved.set(image.original, { ...preserved.get(image.original), ...image });
        edition.images = [...preserved.values()];
      }
    }
    if (edition.images.some(image => image.front) && !edition.format) {
      const media = await mb(`release/${edition.id}?inc=media`);
      edition.format = (media.media ?? []).map(item => item.format).filter(Boolean).join(', ') || null;
    }
  }
  const cover = chooseRepresentativeArtwork(editions, album.firstReleaseDate, album.canonicalReleaseId);
  return { ...album, editions, cover: cover ?? album.cover };
}

const data = JSON.parse(await readFile(target, 'utf8'));
data.artists ??= [data.artist];
data.wikiLinks ??= [];
const originalCount = data.albums.length;
data.albums = data.albums.filter(album =>
  !excludedTitles.has(album.title) &&
  !album.secondaryTypes.some(type => /compilation|live|soundtrack|demo|interview|bootleg/i.test(type))
);
if (data.albums.length !== originalCount) {
  console.log(`Removed ${originalCount - data.albums.length} non-studio, demo, interview, or bootleg entries from the browser catalog.`);
  await persist(data);
}
if (refreshArtworkOnly) {
  const matches = data.albums.filter(album => (!artistFilter || norm(album.artist) === norm(artistFilter)) && album.editions?.some(edition => edition.images?.some(image => image.front)));
  for (const [index, album] of matches.entries()) {
    console.log(`Representative artwork ${index + 1}/${matches.length}: ${album.artist} — ${album.title}`);
    const updated = await updateRepresentativeArtwork(album);
    data.albums = data.albums.map(item => item.id === album.id ? updated : item);
    await persist(data);
    console.log(`  cover source: ${updated.cover?.releaseId ?? 'none'}; ${updated.cover ? 'selected' : 'unchanged fallback'}`);
  }
  console.log('Representative artwork refresh complete; canonical release IDs were not changed.');
  process.exit(0);
}
for (const [name, artistId] of artistIds) {
  if (artistFilter && norm(name) !== norm(artistFilter)) continue;
  let artist = data.artists.find(item => item.id === artistId);
  console.log(`\nArtist: ${name}`);
  const artistFull = await mb(`artist/${artistId}?inc=url-rels+artist-rels+aliases`);
  const artistRelations = artistFull.relations ?? [];
  const artistWikiInfo = await resolveWikipediaTitle(artistRelations, artistFull.name ?? name, name, 'artist');
  let artistWiki = null;
  let artistWikiHtml = '';
  if (artistWikiInfo.title) {
    try { const result = await wikipediaArticle(artistWikiInfo.title); artistWiki = result.article; artistWikiHtml = result.html; }
    catch (error) { console.warn(`  Artist Wikipedia unavailable: ${error.message}`); }
  }
  artist = {
    id: artistId, type: 'artist', name: artistFull.name ?? name, wikidataId: artistWikiInfo.wikidataId,
    sortName: artistFull['sort-name'] ?? name, country: artistFull.country ?? '', area: artistFull.area?.name ?? null,
    begin: artistFull['life-span']?.begin ?? null, end: artistFull['life-span']?.end ?? null,
    relations: relationsOf(artistFull), wikipedia: artistWiki, source: `https://musicbrainz.org/artist/${artistId}`,
  };
  data.artists = [...data.artists.filter(item => item.id !== artistId), artist];
  await persist(data);

  const albums = data.albums.filter(item => item.artistMbid === artistId);
  let processed = 0;
  for (let index = 0; index < albums.length; index++) {
    if (processed >= albumLimit) break;
    const album = albums[index];
    if (album.metadataStatus === 'complete' && !force) { console.log(`  ${index + 1}/${albums.length} ${album.title} already enriched`); continue; }
    processed += 1;
    console.log(`  ${index + 1}/${albums.length} ${album.title}`);
    const detail = await mb(`release-group/${album.id}?inc=releases+url-rels`);
    const releaseRows = (detail.releases ?? []).map(release => ({
      id: release.id, title: release.title, date: release.date ?? null, country: release.country ?? null,
      status: release.status ?? null, formats: (release.media ?? []).map(medium => medium.format).filter(Boolean),
      labels: (release['label-info'] ?? []).map(row => ({ label: row.label?.name ?? null, catalogNumber: row['catalog-number'] ?? null })),
      media: release.media ?? [], images: [],
    }));
    const preliminary = releaseRows.map(release => ({ release, score: scoreRelease(release, false, artist.country) }))
      .sort((a, b) => Number(b.score.official) - Number(a.score.official) || (a.release.date ?? '9999').localeCompare(b.release.date ?? '9999') || Number(b.score.countryMatch) - Number(a.score.countryMatch));
    for (const candidate of preliminary.slice(0, 5)) {
      candidate.release.images = await artworkFor(candidate.release.id);
      candidate.score = scoreRelease(candidate.release, candidate.release.images.some(image => image.front), artist.country);
    }
    const scored = preliminary.sort((a, b) => b.score.total - a.score.total || (a.release.date ?? '9999').localeCompare(b.release.date ?? '9999'));
    const chosen = scored[0]?.release;
    if (!chosen) throw new Error(`MusicBrainz returned no releases for ${album.title} (${album.id}).`);
    const full = await mb(`release/${chosen.id}?inc=recordings+artist-credits+labels+artist-rels+url-rels`);
    const finalScore = scoreRelease({ ...chosen, media: full.media, 'label-info': full['label-info'] }, chosen.images.some(image => image.front), artist.country);
    // Candidate media formats are fetched after the canonical release is fixed.
    for (const candidate of scored) {
      const release = candidate.release;
      if (!release.images.some(image => image.front)) continue;
      const media = release.id === chosen.id ? full : await mb(`release/${release.id}?inc=media`);
      release.formats = (media.media ?? []).map(item => item.format).filter(Boolean);
    }
    const albumRelations = detail.relations ?? [];
    const wikiInfo = await resolveWikipediaTitle(albumRelations, album.title, artist.name);
    let wiki = null;
    if (wikiInfo.title) {
      try { wiki = (await wikipediaArticle(wikiInfo.title)).article; }
      catch (error) { console.warn(`    Wikipedia unavailable for ${album.title}: ${error.message}`); }
    }
    const editionData = scored.map(({ release, score }) => ({
      id: release.id, title: release.title, date: release.date, country: release.country, status: release.status,
      format: release.formats.join(', ') || null, labels: release.labels, images: release.images, score,
      source: `https://musicbrainz.org/release/${release.id}`, isCanonical: release.id === chosen.id,
    }));
    const representativeCover = chooseRepresentativeArtwork(editionData, album.firstReleaseDate ?? detail['first-release-date'], chosen.id);
    const updated = {
      ...album,
      wikidataId: wikiInfo.wikidataId,
      firstReleaseDate: album.firstReleaseDate ?? detail['first-release-date'] ?? chosen.date ?? null,
      primaryType: detail['primary-type'] ?? album.primaryType,
      secondaryTypes: detail['secondary-types'] ?? album.secondaryTypes,
      canonicalReleaseId: chosen.id, canonicalScore: finalScore, pinnedReleaseId: null, canonicalPinReason: null,
      cover: representativeCover,
      tracks: tracksFromRelease(full),
      editions: editionData,
      relations: relationsOf(detail), wikipedia: wiki,
      sources: { musicBrainz: `https://musicbrainz.org/release-group/${album.id}`, wikipedia: wiki?.url ?? null },
      fetchedAt: new Date().toISOString(), metadataStatus: 'complete',
    };
    data.albums = data.albums.map(item => item.id === updated.id ? updated : item);
    if (artistWikiHtml) {
      const byTitle = norm(updated.title);
      const linked = [...artistWikiHtml.matchAll(/<a\b[^>]*href="\.\/([^"#]+)(?:#[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi)]
        .map(match => ({ title: decodeURIComponent(match[1].replaceAll('_', ' ')), text: norm(textFromHtml(match[2])) }))
        .find(link => norm(link.title) === byTitle || link.text === byTitle);
      if (linked && !data.wikiLinks.some(item => item.albumId === updated.id)) data.wikiLinks.push({ title: linked.title, albumId: updated.id, source: 'Wikipedia artist article link' });
    }
    data.generatedAt = new Date().toISOString();
    await persist(data);
    console.log(`    releases ${releaseRows.length}; tracks ${updated.tracks.length}; cover ${updated.cover ? 'yes' : 'no'}; Wikipedia ${updated.wikipedia ? 'yes' : 'no'}`);
  }
}

if (!process.argv.includes('--skip-artwork-fallback')) {
  const noCover = data.albums.filter(album => album.metadataStatus === 'complete' && !album.cover);
  for (const [index, album] of noCover.entries()) {
    console.log(`\nAlternate cover search ${index + 1}/${noCover.length}: ${album.artist} — ${album.title}`);
    const editions = [...album.editions].sort((a, b) => Number(b.status === 'Official') - Number(a.status === 'Official') || (a.date ?? '9999').localeCompare(b.date ?? '9999'));
    const refreshedEditions = [...album.editions];
    for (const edition of editions.slice(0, 30)) {
      let images = edition.images ?? [];
      if (!images.some(image => image.front)) images = await artworkFor(edition.id);
      if (images.length) {
        const at = refreshedEditions.findIndex(item => item.id === edition.id);
        const updatedEdition = at >= 0 ? { ...refreshedEditions[at], images } : { ...edition, images };
        if (images.some(image => image.front) && !updatedEdition.format) {
          const media = await mb(`release/${edition.id}?inc=media`);
          updatedEdition.format = (media.media ?? []).map(item => item.format).filter(Boolean).join(', ') || null;
        }
        if (at >= 0) refreshedEditions[at] = updatedEdition;
      }
    }
    const replacement = chooseRepresentativeArtwork(refreshedEditions, album.firstReleaseDate, album.canonicalReleaseId);
    if (replacement) {
      const updated = { ...album, cover: replacement, editions: refreshedEditions };
      data.albums = data.albums.map(item => item.id === album.id ? updated : item);
      await persist(data);
      console.log('  Found artwork on another edition.');
    } else console.log('  No Cover Art Archive image found in the first 30 editions.');
  }
}

data.notes = [
  'MusicBrainz supplies release groups, editions, canonical release metadata, tracks, labels, and relationships.',
  'Cover Art Archive supplies release images. Wikipedia text is adapted under CC BY-SA and linked to its article.',
  'Albums with no matching English Wikipedia page retain an empty article field; the MusicBrainz record remains the source of truth.',
];
data.generatedAt = new Date().toISOString();
await persist(data);
console.log(`Finished. ${data.artists.length} artists; ${data.albums.length} albums.`);
