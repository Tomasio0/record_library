<script lang="ts">
  import { libraryStore, connectionSettings, connectRemote, useLocalStore } from './lib/store/index';
  import type { AlbumStatus, ListeningLog, LibraryList, ListItem } from './lib/types';
  import { onMount } from 'svelte';
  const artist = libraryStore.getArtist();
  let route = $state(location.hash);
  let status = $state<AlbumStatus | null>(null);
  let logs = $state<ListeningLog[]>([]);
  let lists = $state<LibraryList[]>([]);
  let items = $state<ListItem[]>([]);
  let activeList = $state('');
  let message = $state('');
  let connectionOpen = $state(false);
  let settings = $state({ ...connectionSettings(), migrateLocal: true });
  let busy = $state(false);
  const albumId = $derived(route.startsWith('#/album/') ? route.slice(8) : '');
  const album = $derived(libraryStore.getAlbum(albumId));
  async function refresh() { logs = await libraryStore.getLogs(); lists = await libraryStore.getLists(); if (album) status = (await libraryStore.getStatuses()).find(s => s.albumId === album.id)?.status ?? null; if (activeList) items = await libraryStore.getListItems(activeList); }
  $effect(() => { void refresh(); });
  onMount(() => { const f = () => route = location.hash; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); });
</script>
<svelte:head><title>{album?.title ?? artist.name} — Record Library</title></svelte:head>
<header><a href="#/">Record Library</a><nav><a href="#/">Library</a><a href="#/diary">Diary</a><a href="#/lists">Lists</a></nav><button onclick={() => { settings={...connectionSettings(),migrateLocal:true};connectionOpen=true; }}>Storage: {connectionSettings().mode}</button></header>
<main>{#if album}<a href="#/">← Library</a><h1>{album.title}</h1><p>{artist.name} · {album.firstReleaseDate ?? 'Date unknown'}</p>{#if album.cover}<img width="240" src={album.cover.thumbnails['500'] ?? album.cover.original} alt="Album cover" />{/if}<p>{album.wikipedia?.extract}</p><label>Status <select value={status ?? ''} onchange={async e => { status=(e.currentTarget.value || null) as AlbumStatus|null; await libraryStore.setStatus(album.id,status); }}><option value="">Unset</option><option value="want_to_listen">Want to listen</option><option value="listened">Listened</option><option value="owned">Owned</option></select></label><h2>Tracklist</h2><ol>{#each album.tracks as track}<li>{track.title}</li>{/each}</ol><h2>Log a listen</h2><form onsubmit={async e => { e.preventDefault(); const form=new FormData(e.currentTarget); await libraryStore.saveLog({albumId:album.id,listenedOn:String(form.get('date')),rating:null,review:String(form.get('review')),tags:[],isRelisten:false}); await refresh(); }}><input name="date" type="date" required /><textarea name="review" placeholder="Review"></textarea><button>Save log</button></form>{:else}<h1>{artist.name}</h1><p>Record library · {libraryStore.getAlbums().length} albums</p><div class="grid">{#each libraryStore.getAlbums() as item}<a class="card" href={'#/album/'+item.id}>{#if item.cover}<img src={item.cover.thumbnails['250'] ?? item.cover.original} alt="" />{/if}<strong>{item.title}</strong><span>{item.firstReleaseDate}</span></a>{/each}</div>{#if route==='#/diary'}<h2>Listening diary</h2>{#each logs as log}<p>{log.listenedOn} · {libraryStore.getAlbum(log.albumId)?.title} · {log.review}</p>{/each}<button onclick={async()=>{const b=await libraryStore.exportBackup();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(b,null,2)],{type:'application/json'}));a.download='record-library-backup.json';a.click();URL.revokeObjectURL(a.href);}}>Export backup</button>{/if}{/if}</main>
{#if connectionOpen}<div class="modal"><section><h2>Storage connection</h2><label>Worker URL<input bind:value={settings.apiUrl} /></label><label>Access secret<input type="password" bind:value={settings.token} /></label><label><input type="checkbox" bind:checked={settings.migrateLocal} /> Copy local backup to D1</label><p>Local data remains in this browser after migration.</p>{#if message}<p>{message}</p>{/if}<button disabled={busy} onclick={async()=>{busy=true;message='';try{await connectRemote(settings.apiUrl,settings.token,settings.migrateLocal);location.reload();}catch(e){message=e instanceof Error?e.message:'Connection failed';}finally{busy=false;}}}>Connect to D1</button><button onclick={()=>{useLocalStore();location.reload();}}>Use local storage</button><button onclick={()=>connectionOpen=false}>Close</button></section></div>{/if}
<style>
:global(body){margin:0;background:#111;color:#eee;font:16px system-ui}header{padding:1rem 4vw;display:flex;gap:2rem;align-items:center;border-bottom:1px solid #444}nav{display:flex;gap:1rem;flex:1}a{color:#d5b878}main{max-width:1100px;margin:2rem auto;padding:0 1rem}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:1rem}.card{display:grid;gap:.5rem;padding:1rem;background:#222;text-decoration:none}.card img{width:100%;aspect-ratio:1;object-fit:cover}.modal{position:fixed;inset:0;background:#000b;display:grid;place-items:center}.modal section{background:#222;padding:2rem;display:grid;gap:1rem;min-width:min(30rem,80vw)}input,textarea,select,button{padding:.6rem;background:#333;color:#fff;border:1px solid #777}label{display:grid;gap:.4rem}
</style>
