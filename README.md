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

1. Create a D1 database: `npx wrangler d1 create record-library`.
2. Copy the returned database ID into `worker/wrangler.jsonc` in `d1_databases[0].database_id`.
3. Set `ALLOWED_ORIGINS` to the exact deployed Pages origin, for example `https://OWNER.github.io` (origins contain no repository path). For local development, add `http://localhost:5173`, comma separated.
4. Apply the schema with `npm run d1:migrate:remote`.
5. Set the Worker secret with `npx wrangler secret put LIBRARY_AUTH_SECRET --config worker/wrangler.jsonc`.
6. Deploy with `npm run worker:deploy`.
7. In the app, enter the deployed Worker URL and secret in the storage dialog, then migrate the browser backup. Confirm the diary, statuses, and lists before switching the same browser back to local mode or clearing browser data.

The `database_id` stays as a placeholder until a database is created in the target Cloudflare account. Do not commit the Worker secret or `worker/.dev.vars`.
