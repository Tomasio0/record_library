const packageTypes = new Set(['back', 'spine', 'panel', 'tray', 'booklet']);

const yearOf = value => Number.parseInt(value?.slice(0, 4) ?? '', 10) || null;

function formatRank(format = '') {
  const value = format.toLowerCase();
  if (/\b(cd|vinyl|lp)\b/.test(value)) return 3;
  if (/digital|file|download/.test(value)) return 2;
  if (/cassette|tape/.test(value)) return 0;
  return 1;
}

function packagePenalty(image) {
  const types = (image.types ?? []).map(type => type.toLowerCase());
  const comment = image.comment ?? '';
  return types.some(type => packageTypes.has(type)) || /j[ -]?card|inlay|gatefold|fold(?:ed|out)|front\s*\/\s*back|full package/i.test(comment) ? 1 : 0;
}

/** Selects a display cover independently from an album's canonical release. */
export function chooseRepresentativeArtwork(editions, firstReleaseDate, canonicalReleaseId) {
  const originalYear = yearOf(firstReleaseDate);
  const candidates = [];
  for (const [editionIndex, edition] of editions.entries()) {
    for (const [imageIndex, image] of (edition.images ?? []).entries()) {
      if (!image.front) continue;
      const year = yearOf(edition.date);
      candidates.push({ edition, image, editionIndex, imageIndex, dateDistance: year && originalYear ? Math.abs(year - originalYear) : Number.MAX_SAFE_INTEGER });
    }
  }
  candidates.sort((a, b) =>
    packagePenalty(a.image) - packagePenalty(b.image) ||
    Number(b.edition.status === 'Official') - Number(a.edition.status === 'Official') ||
    formatRank(b.edition.format) - formatRank(a.edition.format) ||
    a.dateDistance - b.dateDistance ||
    Number(b.edition.id === canonicalReleaseId) - Number(a.edition.id === canonicalReleaseId) ||
    a.editionIndex - b.editionIndex || a.imageIndex - b.imageIndex,
  );
  const winner = candidates[0];
  if (!winner) return null;
  return {
    ...winner.image,
    source: `https://coverartarchive.org/release/${winner.edition.id}`,
    releaseId: winner.edition.id,
  };
}
