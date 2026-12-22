<script lang="ts">
  import type { AlbumStatus } from '../lib/types';

  interface Props {
    value: AlbumStatus | null;
    onchange: (value: AlbumStatus | null) => void | Promise<void>;
  }

  let { value, onchange }: Props = $props();
</script>

<label class="status-control">My status
  <select value={value ?? ''} onchange={(event) => onchange((event.currentTarget.value || null) as AlbumStatus | null)}>
    <option value="">No status</option>
    <option value="want_to_listen">Want to listen</option>
    <option value="listened">Listened</option>
    <option value="owned">Owned</option>
  </select>
</label>
