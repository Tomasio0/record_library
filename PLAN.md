# Record Library — Project Plan

A personal music encyclopedia + listening log. Wikipedia-style articles for albums (later artists, songs, people), compiled automatically from open music databases, with auto-linking between articles, a personal log, and lists.

**Pilot dataset:** Slayer (complete discography).
**Hosting:** GitHub Pages (static front end) + Cloudflare Worker / D1 (proxy + personal data).
**Discogs:** deferred; keep the integration as a future option, but exclude it from the current build.
**Platform:** responsive web app, installable on Android as a PWA.

---

## 1. Goals and principles

- **One article per work.** Albums are MusicBrainz *release groups*. Deluxes, reissues, remasters and regional pressings never appear in search or as separate articles; they live in an **Editions** section inside the main article.
- **IDs over text.** Sources are joined by stable identifiers (MusicBrainz ID → Discogs ID, Wikidata ID → Wikipedia article). Fuzzy matching is only a fallback and is always flagged.
- **Every field has a known source.** The UI can show where each piece of data came from.
- **Fetch once, cache forever.** Merged data is stored; APIs are only hit for new or refreshed entities.
- **Generic entity model from day one,** so artists, songs, people and labels are new templates, not new architecture.
- **Single user.** No accounts or social features. Protected by one secret.

---

## 2. Data sources

| Source | Used for | Access notes |
|---|---|---|
| **MusicBrainz** | Backbone: entities, IDs, release groups/releases, tracklists, dates, relationships, links to Discogs/Wikidata | CORS ok. Max **1 req/s**. Wants an identifying User-Agent (set via the Worker). Can be slow: design for it. |
| **Cover Art Archive** | Front/back/booklet/medium artwork, original resolution + 250/500/1200px thumbs | Keyed by MusicBrainz release ID. Hosted on Internet Archive. |
| **Discogs (deferred)** | Future option for pressing details, matrix/runout, label photos, detailed credits, and extra back-cover images | Skip in the current build. If added later, keep the personal token in the Worker. |
| **Wikidata** | Bridge from MusicBrainz to Wikipedia; extra facts | CORS ok. |
| **Wikipedia** | Descriptions (summary + full article HTML), editor-made links reused for auto-linking | REST API `page/summary` and `page/html`; add `origin=*` for Action API. Prefer English, allow language fallback. |

### Field precedence (merge rules)

| Field | Primary | Fallback |
|---|---|---|
| Title, artist credit, first release date, type | MusicBrainz release group | Discogs master (future option) |
| Tracklist | Canonical release (MusicBrainz) | Discogs (future option) |
| Credits | MusicBrainz relationships | Discogs (future option; merge and dedupe by person ID when linkable) |
| Front cover | Cover Art Archive (canonical release) | Other releases in group; Discogs is a future option |
| Back cover | Cover Art Archive | Discogs images (future option) |
| Description | Wikipedia (via Wikidata) | none (empty state) |
| Pressing details | MusicBrainz release data | — |

---

## 3. Core concepts

### 3.1 Main article = release group
Search and browse operate only on release groups (and later artists, songs…). Each article has an **Editions** section listing all releases.

Override: a manual **merge** (fold a stray release group into another, e.g. an anniversary edition MusicBrainz grouped separately) and **hide** list.

### 3.2 Canonical release selection
One release per release group supplies cover, tracklist and credits. Score candidates in order:

1. Status = Official (exclude bootleg, promo, pseudo-release)
2. Earliest release date (strongest signal)
3. Country = artist's home country (from MusicBrainz artist area). For Slayer: US.
4. Format of the era: vinyl before ~1988, CD ~1988–2008, digital after (tie-breaker)
5. Has front cover in Cover Art Archive
6. Data completeness (tracklist with durations, label, catalog number, barcode)

Manual **pin** per release group overrides the algorithm. Store the reason/score so choices are explainable in a debug view.

### 3.3 Bonus material
The main tracklist is the canonical one. Bonus tracks from other editions appear grouped under "Bonus tracks on other editions", labeled by edition.

### 3.4 Auto-linking (Wikipedia-style)
Three layers, in order of trust:

1. **Structured links:** anything with an ID (members, credits, producers, labels, tracks) links by ID. No text matching.
2. **Reused Wikipedia links:** parse links from Wikipedia article HTML → resolve each linked page to a Wikidata ID → map to MusicBrainz ID → if the entity exists in the library, rewrite to the internal article; otherwise keep as an external Wikipedia link (or plain text, by setting).
3. **Text matching** (only for the user's own notes/reviews):
   - only against entities already in the library
   - first mention only
   - exact, case-sensitive; skip short/common-word names unless disambiguated
   - per-link "this is wrong" action, stored as an exception list

---

## 4. Data model

Generic entity/relation model. Same shape in IndexedDB (prototype) and D1 (SQLite).

```
entities
  id               TEXT PK        -- internal id (uuid)
  type             TEXT           -- artist | album | release | song | recording | person | label
  mbid             TEXT UNIQUE    -- MusicBrainz id
  wikidata_id      TEXT
  discogs_id       TEXT
  name             TEXT
  sort_name        TEXT
  data             JSON           -- merged, normalized payload for the type
  sources          JSON           -- per-field source + fetched_at
  canonical_release_id TEXT       -- albums only
  pinned_release   BOOLEAN
  hidden           BOOLEAN
  updated_at       TEXT

relations
  from_id, to_id   TEXT
  type             TEXT           -- member_of, performed_on, produced, engineered,
                                  -- released_on_label, edition_of, track_of, ...
  attributes       JSON           -- role, instrument, years, position
  source           TEXT

-- personal layer
logs
  id, entity_id, listened_on (date), rating (0.5–5, nullable),
  review (markdown), tags (JSON), is_relisten, created_at

lists
  id, name, description, is_ranked, created_at, updated_at

list_items
  list_id, entity_id, position, note

link_exceptions
  entity_id, text, context_hash   -- rejected auto-links

statuses
  entity_id, status               -- want_to_listen | listened | owned
```

---

## 5. Architecture

```
Browser (GitHub Pages)                 Cloudflare Worker                 Sources
┌────────────────────────┐            ┌─────────────────────┐          ┌──────────────┐
│ Svelte/React + Vite    │  /api/*    │ proxy + auth        │ ───────▶ │ MusicBrainz  │
│ IndexedDB cache        │ ─────────▶ │ rate-limit queue    │ ───────▶ │ Discogs      │
│ PWA (manifest + SW)    │            │ adds UA / tokens    │          │ Wikipedia    │
│ Data layer (adapter)   │            │ D1: library + log   │          │ Wikidata     │
└────────────────────────┘            └─────────────────────┘          └──────────────┘
        │ direct (no secrets needed)
        └────────────────────────────────────────────────────────────▶ Cover Art Archive
```

- **Data layer adapter:** the UI talks to one interface (`getAlbum`, `search`, `log`, `lists`…). Implementations: `LocalStore` (IndexedDB) for stages 1–3, `RemoteStore` (Worker + D1) from stage 4. Swapping must not touch UI code.
- **Seed files:** `data/seed/slayer.json` remains the detailed Slayer pilot source. `data/seed/library.json` is the browser catalog used by the app and contains Slayer plus the added Metallica, Megadeth, Iron Maiden, Black Sabbath, Judas Priest, Pantera, Nirvana, AC/DC, Led Zeppelin, and Motörhead studio catalogs. Every album record is a MusicBrainz release group. Exclude release groups marked compilation, live, soundtrack, demo, interview, or bootleg, plus known MusicBrainz misclassified session, interview, and bootleg records. Each enriched record carries its release editions, canonical release, tracklist, Cover Art Archive images when available, source links, and Wikipedia article when a reliable match exists.
- **Seed enrichment:** `npm run seed:artists` resumes missing artist and album metadata from MusicBrainz, Wikidata, Wikipedia, and Cover Art Archive. It caches source responses, paces MusicBrainz at one request per second, and saves each album after enrichment. `npm run seed:artists -- --refresh` rebuilds the added-artist metadata from live sources. `npm run seed:artwork` refreshes candidate release formats and the representative cover without rebuilding album metadata. Missing cover art or a reliable Wikipedia match is represented as unavailable data; Discogs remains deferred.
- **Representative artwork:** select the main display image independently after canonical-release selection. Start with CAA images marked Front. Prefer images not also tagged Panel, Back, Spine, Tray, or Booklet (or described as package scans in their comment); then prefer Official releases, CD or vinyl formats over cassette, and releases closest to the album's first-release date. Use the canonical edition and CAA image order to break remaining ties. Read candidate formats from MusicBrainz release media only after the canonical release has been chosen. Keep every CAA image in its edition/gallery data. If CAA marks a full package scan only as Front, the image type cannot identify that scan; preferring CD/vinyl artwork over cassette artwork is the available deterministic fallback. This choice must not change the canonical release ID or its score.
- **Resilience:** request queue (1 req/s for MusicBrainz), timeouts (~5s), retries with backoff, progressive rendering (cover and title first, then credits, then description).

### Suggested stack
- Vite + **Svelte** (or React if preferred)
- TypeScript
- `idb` for IndexedDB
- `fuse.js` (or similar) for local search
- Cloudflare Workers + D1 + Wrangler
- GitHub Actions → GitHub Pages deploy

### Repository layout
```
record-library/
├─ PLAN.md
├─ CLAUDE.md                 # conventions/instructions for Claude Code
├─ src/
│  ├─ lib/sources/           # musicbrainz.ts, coverart.ts, discogs.ts, wikipedia.ts, wikidata.ts
│  ├─ lib/merge/             # canonical.ts, merge.ts, linking.ts
│  ├─ lib/store/             # adapter.ts, local.ts, remote.ts
│  ├─ routes/                # search, album, artist, log, lists, stats
│  └─ components/
├─ scripts/
│  └─ build-seed.ts          # resolves an artist → data/seed/<artist>.json
├─ data/seed/
├─ worker/                   # Cloudflare Worker + D1 schema/migrations
└─ .github/workflows/deploy.yml
```

---

## 6. Pilot: Slayer

### Why Slayer works as a pilot
- Long, varied discography: studio albums, EPs, live albums, compilations, box sets and many reissues/remasters. A real test for canonical selection and the Editions section.
- Lineup changes across eras give the members/relations model real data to work with.
- Strong producer connections (e.g. Rick Rubin on several albums) to test cross-entity links.
- Different original labels across the catalog (e.g. Metal Blade, Def Jam, American, Nuclear Blast).

### Scope of the pilot
- **Albums (release groups):** studio albums from the pilot and added artists are browsable as one article per MusicBrainz release group. Reissues and pressings are editions inside that article. EPs, live albums, compilations, and soundtrack albums are outside this catalog pass.
- Studio albums to verify manually as the acceptance set:
  - Show No Mercy (1983)
  - Hell Awaits (1985)
  - Reign in Blood (1986)
  - South of Heaven (1988)
  - Seasons in the Abyss (1990)
  - Divine Intervention (1994)
  - Undisputed Attitude (1996)
  - Diabolus in Musica (1998)
  - God Hates Us All (2001)
  - Christ Illusion (2006)
  - World Painted Blood (2009)
  - Repentless (2015)
- **Artist page:** Slayer (bio from Wikipedia, members by era, discography grouped by type).
- **People:** members and key collaborators get stub entities (name, roles, links) so credits link internally. Full person articles come later.

### Things to check on the pilot
- Does the canonical algorithm pick the original US pressing for each studio album? Record wrong picks and pin them.
- Are any reissues split into their own release group? Merge them.
- [Future] Back cover coverage: how many albums need the Discogs fallback?
- Wikipedia link reuse: what share of links in the Slayer articles resolve to library entities?
- Compilation and live album handling: correct section, no duplication in search.

---

## 7. Roadmap

### Stage 0: Setup (≈1 evening)
- [ ] GitHub repo created; Pages source set to GitHub Actions
- [ ] Vite + Svelte + TS scaffold, deploy workflow, "hello world" live on Pages
- [ ] `CLAUDE.md` with conventions (see §9)

### Stage 1: MusicBrainz + Cover Art (core)
- [ ] MusicBrainz client with 1 req/s queue, timeout, retry
- [ ] Artist → release groups → releases resolution
- [ ] Canonical release algorithm + debug view showing scores
- [ ] Cover Art Archive gallery (front/back/other, original-size link)
- [ ] `scripts/build-seed.ts` generating `data/seed/slayer.json`
- [ ] Pages: Slayer artist page, album article (cover, info box, tracklist, Editions section)
- [ ] Search over release groups only

**Done when:** every seeded studio album resolves to its MusicBrainz release group and artist; release editions and canonical tracklists are available where MusicBrainz has them; Cover Art Archive art is shown where a matching release has images; no reissue appears as a separate album; and searches return only catalog albums.

### Stage 2: Wikipedia + Wikidata
- [ ] Resolve Wikidata → Wikipedia article (English default, fallback chain)
- [ ] Summary in header, full article sections below (cleaned HTML)
- [ ] Link reuse layer (Wikipedia link → Wikidata → MBID → internal link)
- [ ] Attribution footer (CC BY-SA) on articles using Wikipedia text

**Current expanded-catalog behavior:** resolve an album's English Wikipedia page from its MusicBrainz Wikidata or Wikipedia relationship first. If neither relationship resolves, use an exact album-title Wikipedia search result only when it is the album title or the title with `(album)`; do not attach a looser title match. Store the article URL, summary, cleaned sections, Wikidata ID, and attribution. Artist pages use their MusicBrainz relationships first. An absent or failed article remains explicitly empty and does not block MusicBrainz album data.

### Stage 3: Personal layer (local)
- [ ] `LocalStore` (IndexedDB) behind the adapter
- [ ] Log an album: date, rating (half stars), review, tags, relisten
- [ ] Statuses: want to listen / listened / owned
- [ ] Lists: create, ranked/unranked, drag to reorder, notes per item
- [ ] Diary view, sorting/filtering (rating, date logged, year, label)
- [ ] Export/import JSON (backup)

### Stage 4: Worker and D1
- [ ] Cloudflare Worker: `/api/*` proxy, User-Agent, secret-based auth
- [ ] D1 schema + migrations; `RemoteStore`; migrate local data via import
- [Future] Discogs integration (token in Worker secrets): pressing details, matrix/runout, label images, back-cover fallback, and credit enrichment. Deferred from the current build.
- [Future] Editions table enrichment with Discogs data.

### Stage 5: Linking, polish, PWA
- [ ] Text-matching linker for reviews/notes + exceptions
- [ ] Source badges per field; "report mismatch" action
- [ ] Color extraction from covers for article theming
- [ ] PWA: manifest, service worker, offline for cached entities, share target
- [ ] Stats page (ratings distribution, by decade, most-logged)

### Later
- Song articles (MusicBrainz works vs recordings; versions inside main song article)
- Person and label articles
- More artists via a parameterized seed builder or on-demand lookup
- Native wrapper (Capacitor) only if a phone-only feature requires it

---

## 8. Design direction (to define)
- Wikipedia-like reading layout: info box on the right (cover, date, label, length, producer), sections below
- Cover as the visual anchor; front/back flip; palette derived from artwork
- Editions: compact, expandable table with cover thumbnails
- Typography-led, dense but readable; dark mode
- Mobile: info box collapses to a header card; quick "Log" action

Create a mockup of the album article (using a real Slayer album) before Stage 1 UI work.

---

## 9. Notes for CLAUDE.md
- TypeScript strict; no secrets in the front end, ever
- All source calls go through `lib/sources/*` with the shared queue
- UI only talks to the store adapter
- Every merged field records `{ value, source, fetchedAt }`
- Keep the canonical-selection logic pure and unit-tested with fixture data from Slayer releases
- Small, reviewable commits per stage task

---

## 10. Licensing and etiquette
- Wikipedia text: CC BY-SA, show attribution and a link to the source article.
- MusicBrainz data: CC0 (core data); be polite with rate limits.
- Cover art and Discogs images: copyrighted; personal use only, don't redistribute the images in the public repo (cache them in the browser, not in git).
- Discogs API terms: show attribution, respect rate limits.
- If the repo is public, the seed file should contain data and image URLs, not image files.
