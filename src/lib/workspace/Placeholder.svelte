<script lang="ts">
  let { title, note }: { title: string; note: string } = $props();
</script>

<div class="flex h-full flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
  <p class="font-medium text-foreground/85">{title}</p>
  <p>{note}</p>
</div>
