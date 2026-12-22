<script lang="ts">
  import { libraryStore } from '../lib/store/index';
  import type { Album, ListeningLog } from '../lib/types';
  interface Props { album: Album; log?: ListeningLog | null; onClose: () => void; onSaved: () => void }
  let { album, log = null, onClose, onSaved }: Props = $props();
  let listenedOn = $state('');
  let rating = $state('');
  let review = $state('');
  let tags = $state('');
  let isRelisten = $state(false);
  let busy = $state(false);
  let error = $state('');
  $effect(() => {
    const current = log;
    listenedOn = current?.listenedOn ?? new Date().toISOString().slice(0, 10);
    rating = current?.rating == null ? '' : String(current.rating);
    review = current?.review ?? '';
    tags = current?.tags.join(', ') ?? '';
    isRelisten = current?.isRelisten ?? false;
  });
  async function save(event: SubmitEvent) {
    event.preventDefault(); busy = true; error = '';
    try { await libraryStore.saveLog({ id: log?.id, createdAt: log?.createdAt, albumId: album.id, listenedOn, rating: rating ? Number(rating) : null, review, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean), isRelisten }); onSaved(); onClose(); }
    catch (cause) { error = cause instanceof Error ? cause.message : 'Could not save this listen.'; }
    finally { busy = false; }
  }
</script>
<div class="dialog-scrim" role="presentation" onclick={event => { if (event.target === event.currentTarget) onClose(); }} onkeydown={event => { if (event.key === 'Escape') onClose(); }}><div class="personal-dialog" role="dialog" aria-modal="true" aria-label={log ? 'Edit listening log' : 'Log listening'} tabindex="-1">
  <div class="dialog-heading"><div><div class="section-label">LISTENING LOG</div><h2>{log ? 'Edit listen' : 'Log listening'}</h2><p>{album.title} · {album.artist}</p></div><button class="icon-button dialog-close" aria-label="Close" onclick={onClose}>×</button></div>
  <form onsubmit={save}><div class="form-row"><label>Date listened<input type="date" required bind:value={listenedOn} /></label><label>Rating<select bind:value={rating}><option value="">No rating</option>{#each [0.5,1,1.5,2,2.5,3,3.5,4,4.5,5] as score}<option value={String(score)}>{score.toFixed(1)} stars</option>{/each}</select></label></div><label>Review<textarea rows="5" bind:value={review} placeholder="What stood out?"></textarea></label><label>Tags<small>Separate tags with commas.</small><input bind:value={tags} placeholder="thrash, favorite" /></label><label class="check-row relisten-label"><input type="checkbox" bind:checked={isRelisten} /> This was a relisten</label>{#if error}<p role="alert">{error}</p>{/if}<div class="dialog-actions"><button type="button" class="secondary" onclick={onClose}>Cancel</button><button class="primary" disabled={busy}>{busy ? 'Saving…' : 'Save listen'}</button></div></form>
</div></div>
