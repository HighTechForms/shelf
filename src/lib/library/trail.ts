// Remembers each visited folder's name and parent, so the Library can show a
// back trail (Books › History › Tuchman) without extra Drive calls. Kept in
// localStorage so the trail survives restarts and works offline.
import type { Entry, FolderRef } from '$lib/sources';

interface Node { name: string; parent: string | null }

const STORE = 'shelf:trail';
const nodes = new Map<string, Node>(
  Object.entries(JSON.parse(localStorage.getItem(STORE) ?? sessionStorage.getItem(STORE) ?? '{}') as Record<string, Node>),
);

function save(): void {
  localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(nodes)));
}

export function recordFolder(folder: FolderRef, parent: string | null): void {
  nodes.set(folder.id, { name: folder.name, parent });
  save();
}

export function recordChildren(parentId: string, entries: Entry[]): void {
  for (const e of entries) if (e.kind === 'folder') nodes.set(e.id, { name: e.name, parent: parentId });
  save();
}

export function folderName(id: string): string | undefined {
  return nodes.get(id)?.name;
}

/** Path from the root folder down to `id` (inclusive). */
export function trailTo(id: string, root: FolderRef): FolderRef[] {
  const path: FolderRef[] = [];
  let cur: string | null = id;
  for (let guard = 0; cur && guard < 64; guard++) {
    if (cur === root.id) {
      path.unshift(root);
      return path;
    }
    const n = nodes.get(cur);
    if (!n) break;
    path.unshift({ id: cur, name: n.name });
    cur = n.parent;
  }
  // Unknown ancestry (e.g. after a reload): root, then the folder itself.
  return id === root.id ? [root] : [root, ...path.slice(-1)];
}
