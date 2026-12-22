# Project conventions

- TypeScript strict; never put secrets in browser code or checked-in seed data.
- Keep source clients under `src/lib/sources/`. Scripts that fetch MusicBrainz data use an identifying User-Agent and one request per second.
- Keep canonical release selection pure in `src/lib/merge/canonical.ts` and record its score and reasons.
- Keep UI reads behind the store interface in `src/lib/store/`.
- Every imported field should retain its source URL and retrieval date in the generated seed.
- Wikipedia text requires a visible source link and CC BY-SA attribution.
- Store cover URLs only. Do not commit cover image files.
