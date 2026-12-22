# Record Library

A personal music encyclopedia and listening log. The first pilot is Slayer's discography.

## Local development

1. Install Node.js LTS and Git.
2. Run `npm install`.
3. Run `npm run seed:slayer` to build/update the checked-in source data (MusicBrainz is limited to one request per second).
4. Run `npm run seed:refresh-pins` to refresh the pinned US releases, tracklists, credits, and art for the pilot acceptance set.
5. Run `npm run dev` and open the local URL printed by Vite.

The app is a static Svelte site. It reads the committed seed file at `data/seed/slayer.json`; normal page loads do not call source APIs. Source IDs and attribution URLs travel with the data. The seed builder stores successful source responses in ignored `data/.cache/` files; pass `-- --refresh` to `npm run seed:slayer` to bypass that cache. Artwork is loaded by URL from Cover Art Archive and is not stored in this repository.

Listening logs, statuses, lists, and list notes are stored in the browser's IndexedDB. They are not sent to the site or included in the repository. Use **Listening diary → Export backup** to download a JSON backup before clearing browser data or switching devices; imports can replace or merge the current local data.

## Build and GitHub Pages

Run `npm run build`. The GitHub Actions workflow in `.github/workflows/deploy.yml` builds `main` and publishes `dist` with GitHub Pages. In the repository's **Settings → Pages**, select **GitHub Actions** as the source. A project site is published at `https://<owner>.github.io/<repository>/`.

## Sources and licensing

- MusicBrainz core data is CC0. Automated requests use an identifying user agent and a one request per second queue.
- Wikipedia text is CC BY-SA and each imported article section links to its source article.
- Cover Art Archive artwork remains hosted by the archive; images are referenced by URL, not copied into the repository.

See `PLAN.md` for product scope and roadmap.

## Worker and D1 (Stage 4)

The app starts in browser-local mode. Open the storage button to connect it to a Worker. The optional migration copies the IndexedDB backup to D1 and leaves the IndexedDB records in place. The Worker registers the committed Slayer catalog before importing logs, statuses, lists, and list items.

### Local Worker and D1

1. Copy `worker/.dev.vars.example` to `worker/.dev.vars` and set a private `LIBRARY_AUTH_SECRET` value. Keep `.dev.vars` out of version control.
2. Set the D1 database name in `worker/wrangler.jsonc` to a local database name (the default is `record-library`).
3. Run `npm run d1:migrate:local` and then `npm run worker:dev`.
4. In the app’s storage dialog, use `http://localhost:8787` and the same secret. Check the local backup migration option to copy browser data.

Local D1 data is separate from browser IndexedDB. The migration reads a backup from IndexedDB and does not clear it.

### Cloudflare setup

The existing `record-library` database is configured in `worker/wrangler.jsonc`; do not create a duplicate. The schema is applied with `npm run d1:migrate:remote`. The deployed Worker URL is `https://record-library-api.tomasio0.workers.dev`.

When connected to remote mode, MusicBrainz reads go through the authenticated Worker proxy. The Worker sets an identifying User-Agent and uses D1 to enforce at least one second between upstream requests. Seed-generation scripts continue to send their own identifying User-Agent.

The allowed origins currently include local development and `https://tomasio0.github.io`. GitHub Pages was not returning a published site during setup, so update this value if the Pages site uses a different origin or a custom domain. Origins contain no repository path.

The production `LIBRARY_AUTH_SECRET` is stored as a Cloudflare Worker secret. Its local development copy is in ignored `worker/.dev.vars`; do not commit that file. In the app, enter the Worker URL and secret in the storage dialog when you are ready to migrate the browser backup. The migration copies local data and leaves the IndexedDB records intact.
