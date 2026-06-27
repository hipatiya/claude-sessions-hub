import * as vscode from 'vscode';

const SECTION = 'claudeSessionsHub';
const KEY = 'tags';

/** Persisted shape of the `claudeSessionsHub.tags` setting: cwd -> tag list. */
export type TagMap = Record<string, string[]>;

/** Which tag bucket the Sessions pane is currently filtered to. */
export type TagSelection =
  | { kind: 'all' }
  | { kind: 'untagged' }
  | { kind: 'tag'; tag: string };

// ---------------------------------------------------------------------------
// Pure helpers (no vscode state) — unit-testable.
// ---------------------------------------------------------------------------

/** Distinct tags across the map, alphabetically sorted. */
export function distinctTags(map: TagMap): string[] {
  const set = new Set<string>();
  for (const tags of Object.values(map)) {
    for (const t of tags) {
      set.add(t);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/** Tags assigned to one cwd (empty when none). */
export function tagsForCwd(map: TagMap, cwd: string): string[] {
  return map[cwd] ?? [];
}

/** Does `cwd` match the given selection? */
export function matchesSelection(map: TagMap, cwd: string, sel: TagSelection): boolean {
  switch (sel.kind) {
    case 'all':
      return true;
    case 'untagged':
      return tagsForCwd(map, cwd).length === 0;
    case 'tag':
      return tagsForCwd(map, cwd).includes(sel.tag);
  }
}

/** Return a new map with `tag` added to `cwd` (deduped, sorted). */
export function withTag(map: TagMap, cwd: string, tag: string): TagMap {
  const next: TagMap = { ...map };
  const set = new Set(next[cwd] ?? []);
  set.add(tag);
  next[cwd] = Array.from(set).sort((a, b) => a.localeCompare(b));
  return next;
}

/** Return a new map with `tag` removed from `cwd` (dropping the key when empty). */
export function withoutTag(map: TagMap, cwd: string, tag: string): TagMap {
  const next: TagMap = { ...map };
  const remaining = (next[cwd] ?? []).filter((t) => t !== tag);
  if (remaining.length > 0) {
    next[cwd] = remaining;
  } else {
    delete next[cwd];
  }
  return next;
}

// ---------------------------------------------------------------------------
// Configuration-backed read/write.
// ---------------------------------------------------------------------------

export function getTagMap(): TagMap {
  return vscode.workspace.getConfiguration(SECTION).get<TagMap>(KEY, {}) ?? {};
}

async function saveTagMap(map: TagMap): Promise<void> {
  await vscode.workspace
    .getConfiguration(SECTION)
    .update(KEY, map, vscode.ConfigurationTarget.Global);
}

export async function addTag(cwd: string, tag: string): Promise<void> {
  await saveTagMap(withTag(getTagMap(), cwd, tag));
}

export async function removeTag(cwd: string, tag: string): Promise<void> {
  await saveTagMap(withoutTag(getTagMap(), cwd, tag));
}
