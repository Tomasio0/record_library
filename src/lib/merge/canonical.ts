export interface ReleaseCandidate {
  status?: string | null;
  date?: string | null;
  country?: string | null;
  format?: string | null;
  hasFront?: boolean;
  trackCount?: number;
  hasDurations?: boolean;
  hasLabel?: boolean;
  hasCatalogNumber?: boolean;
  hasBarcode?: boolean;
}

export interface CanonicalScore {
  total: number;
  components: Record<string, number>;
}

export function scoreCanonicalRelease(release: ReleaseCandidate, artistCountry: string): CanonicalScore {
  const year = Number.parseInt(release.date?.slice(0, 4) ?? '', 10);
  const dateParts = release.date?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  const datePrecision = dateParts?.[3] ? 3 : dateParts?.[2] ? 2 : dateParts?.[1] ? 1 : 0;
  const earliestDate = dateParts
    ? 1_000_000_000_000 - Number(dateParts[1]) * 100_000_000 - Number(dateParts[2] ?? 12) * 1_000_000 - Number(dateParts[3] ?? 31) * 10_000 + datePrecision * 100
    : 0;
  const format = (release.format ?? '').toLowerCase();
  let eraFormat = 0;
  if (format && year && year < 1988) eraFormat = format.includes('vinyl') ? 4 : format.includes('cd') ? 2 : 1;
  else if (format && year && year <= 2008) eraFormat = format.includes('cd') ? 4 : format.includes('vinyl') ? 3 : 2;
  else if (format) eraFormat = format.includes('digital') ? 4 : format.includes('cd') ? 3 : 2;
  const components = {
    official: release.status === 'Official' ? 1_000_000_000_000_000 : 0,
    earliestDate,
    homeCountry: release.country === artistCountry ? 1_000 : 0,
    eraFormat: eraFormat * 100,
    frontCover: release.hasFront ? 10 : 0,
    completeness: Number(Boolean(release.trackCount)) + Number(Boolean(release.hasDurations)) + Number(Boolean(release.hasLabel)) + Number(Boolean(release.hasCatalogNumber)) + Number(Boolean(release.hasBarcode)),
  };
  return { total: Object.values(components).reduce((sum, value) => sum + value, 0), components };
}

export function selectCanonicalRelease<T extends ReleaseCandidate>(releases: T[], artistCountry: string, pinnedReleaseId?: string): { release: T; score: CanonicalScore } | null {
  if (pinnedReleaseId) {
    const pinned = releases.find((release) => 'id' in release && release.id === pinnedReleaseId);
    return pinned ? { release: pinned, score: scoreCanonicalRelease(pinned, artistCountry) } : null;
  }
  return releases.map((release) => ({ release, score: scoreCanonicalRelease(release, artistCountry) }))
    .sort((a, b) => b.score.total - a.score.total || (a.release.date ?? '').localeCompare(b.release.date ?? ''))[0] ?? null;
}
