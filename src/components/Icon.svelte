<script lang="ts">
  type Name = 'back' | 'folder' | 'book' | 'pdf' | 'gear' | 'refresh' | 'close' | 'check' | 'copy' | 'external' | 'chevron' | 'grid' | 'list' | 'contents';
  let { name, size = 22 }: { name: Name; size?: number } = $props();

  const paths: Record<Name, string> = {
    back: 'M15 5l-7 7 7 7',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    pdf: 'M7 3h7l5 5v13H7zM14 3v5h5M9.5 13h5M9.5 16.5h5',
    // Generated from exact geometry: 8 teeth, symmetric about (12, 12).
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10.34 5.2L10.41 2.74L13.59 2.74L13.66 5.2A7 7 0 0 1 15.63 6.02L17.43 4.32L19.68 6.57L17.98 8.37A7 7 0 0 1 18.8 10.34L21.26 10.41L21.26 13.59L18.8 13.66A7 7 0 0 1 17.98 15.63L19.68 17.43L17.43 19.68L15.63 17.98A7 7 0 0 1 13.66 18.8L13.59 21.26L10.41 21.26L10.34 18.8A7 7 0 0 1 8.37 17.98L6.57 19.68L4.32 17.43L6.02 15.63A7 7 0 0 1 5.2 13.66L2.74 13.59L2.74 10.41L5.2 10.34A7 7 0 0 1 6.02 8.37L4.32 6.57L6.57 4.32L8.37 6.02A7 7 0 0 1 10.34 5.2Z',
    refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
    chevron: 'M9 5l7 7-7 7',
    grid: 'M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    contents: 'M4 6h16M4 12h10M4 18h13',
  };
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={paths[name]} />
</svg>
