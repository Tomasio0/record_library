<script lang="ts">
  import { libraryStore } from '../lib/store/index';
  import type { Album, ListeningLog, PersonalBackup } from '../lib/types';
  interface Props { onEdit: (album: Album, log: ListeningLog) => void }
  let { onEdit }: Props = $props();
  let logs = $state<ListeningLog[]>([]);
  let backupMode = $state<'merge'|'replace'>('merge');
  let message = $state('');
  let busy = $state(false);
  let query = $state('');
  let fromDate = $state('');
  let toDate = $state('');
  let minRating = $state('');
  let year = $state('');
  async function refresh() { logs = await libraryStore.getLogs(); }
  function albumFor(log: ListeningLog): Album | undefined { return libraryStore.getAlbum(log.albumId); }
  let filtered = $derived(logs.filter(log => {
    const title = albumFor(log)?.title.toLowerCase() ?? '';
    return (!query || title.includes(query.toLowerCase()) || log.review.toLowerCase().includes(query.toLowerCase()) || log.tags.some(t => t.toLowerCase().includes(query.toLowerCase()))) && (!fromDate || log.listenedOn >= fromDate) && (!toDate || log.listenedOn <= toDate) && (!minRating || (log.rating ?? 0) >= Number(minRating)) && (!year || log.listenedOn.startsWith(year));
  }));
  async function exportBackup() {
    busy = true; message = '';
    try { const backup = await libraryStore.exportBackup(); const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = `record-library-backup-${backup.exportedAt.slice(0,10)}.json`; link.click(); URL.revokeObjectURL(url); }
    catch (error) { message = error instanceof Error ? error.message : 'Backup export failed.'; }
    finally { busy = false; }
  }
  async function importFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement; const file = input.files?.[0]; if (!file) return;
    busy = true; message = '';
    try { const data = JSON.parse(await file.text()) as PersonalBackup; await libraryStore.importBackup(data, backupMode); await refresh(); message = 'Backup imported.'; }
    catch (error) { message = error instanceof Error ? error.message : 'Backup import failed.'; }
    finally { busy = false; input.value = ''; }
  }
  async function remove(log: ListeningLog) {
    if (!confirm(`Delete the listening log for ${albumFor(log)?.title ?? 'this album'} on ${log.listenedOn}?`)) return;
    try { await libraryStore.deleteLog(log.id); await refresh(); } catch (error) { message = error instanceof Error ? error.message : 'Could not delete this log.'; }
  }
  $effect(() => { void refresh().catch(error => message = error instanceof Error ? error.message : 'Could not load the diary.'); });
</script>
<section class="personal-page">
  <div class="personal-page-head"><div><div class="section-label">PERSONAL LISTENING HISTORY</div><h1>Listening diary</h1><p>{filtered.length} of {logs.length} entries</p></div><div class="backup-actions"><select bind:value={backupMode} aria-label="Backup import behavior"><option value="merge">Merge imported backup</option><option value="replace">Replace current store</option></select><label class="secondary file-button">Import backup<input class="visually-hidden" type="file" accept="application/json,.json" onchange={importFile} /></label><button class="secondary" disabled={busy} onclick={exportBackup}>Export backup</button></div></div>
  <div class="diary-filters"><label>Search<input bind:value={query} placeholder="Album, review, or tag" /></label><label>From<input type="date" bind:value={fromDate} /></label><label>To<input type="date" bind:value={toDate} /></label><label>Year<input inputmode="numeric" maxlength="4" bind:value={year} placeholder="Any year" /></label><label>Minimum rating<select bind:value={minRating}><option value="">Any rating</option>{#each [1,2,3,4,5] as rating}<option value={String(rating)}>{rating} stars</option>{/each}</select></label></div>
  {#if message}<p role="status">{message}</p>{/if}
  {#each filtered as log (log.id)}<article class="diary-entry"><div class="diary-entry-date">{log.listenedOn}{#if log.isRelisten}<span>RELISTEN</span>{/if}</div><div class="diary-entry-main"><div class="diary-entry-heading"><a href={`#/album/${log.albumId}`}>{albumFor(log)?.title ?? 'Unknown album'}</a>{#if log.rating}<span>{'★'.repeat(Math.round(log.rating))} {log.rating.toFixed(1)}</span>{/if}</div>{#if log.review}<p>{log.review}</p>{/if}<div class="log-meta">{#if log.tags.length}<div class="tag-row">{#each log.tags as tag}<span>{tag}</span>{/each}</div>{:else}<span>No tags</span>{/if}</div></div><div class="diary-entry-actions"><button class="text-button" onclick={() => { const album = albumFor(log); if (album) onEdit(album, log); }}>Edit</button><button class="text-button danger-text" onclick={() => remove(log)}>Delete</button></div></article>{:else}<p class="empty-copy">No listening entries match these filters.</p>{/each}
</section>
