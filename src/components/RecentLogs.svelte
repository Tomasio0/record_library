<script lang="ts">
  import { libraryStore } from '../lib/store/index';
  import type { Album, ListeningLog } from '../lib/types';
  interface Props { albumId: string; revision: number; onEdit: (log: ListeningLog) => void }
  let { albumId, revision, onEdit }: Props = $props();
  let logs = $state<ListeningLog[]>([]);
  let error = $state('');
  async function refresh() { try { logs = (await libraryStore.getLogs()).filter(log => log.albumId === albumId).slice(0, 3); error = ''; } catch (cause) { error = cause instanceof Error ? cause.message : 'Could not load recent logs.'; } }
  $effect(() => { revision; albumId; void refresh(); });
</script>
<section class="personal-recent"><div class="section-label">PERSONAL HISTORY</div><h2>Recent listens</h2>{#if error}<p role="alert">{error}</p>{:else if logs.length}{#each logs as log (log.id)}<article class="log-card"><div class="log-meta"><span>{log.listenedOn}</span>{#if log.rating}<span>{log.rating.toFixed(1)} ★</span>{/if}<button class="text-button" onclick={() => onEdit(log)}>Edit</button></div>{#if log.review}<p>{log.review}</p>{:else}<p class="empty-copy">No review added.</p>{/if}{#if log.tags.length}<div class="tag-row">{#each log.tags as tag}<span>{tag}</span>{/each}</div>{/if}</article>{/each}{:else}<p class="empty-copy">No listens logged for this album yet.</p>{/if}</section>
