// ============================================================================
// Pure Tree-Aware Deck Ordering Helpers (Profile-scoped custom deck sorting)
// Safe to run in both browser/WebView and Node SSR unit tests (zero DOM access).
// ============================================================================

export interface DeckOrderNode {
  id: string;
  parentId?: string | null;
  depth: number;
  name?: string;
}

export type DropPosition = 'before' | 'after';

export interface DropSiblingTarget {
  targetSiblingId: string;
  position: DropPosition;
}

/** Normalizes a raw deck order ID array: trims, coerces to string, deduplicates preserving first occurrence. */
export function normalizeDeckOrderIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (item === null || item === undefined) continue;
    const id = String(item).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/** Returns parent key used to group direct siblings. */
function parentKeyOf(deck: Pick<DeckOrderNode, 'id' | 'parentId'>, knownIds: Set<string>): string {
  const raw = deck.parentId !== null && deck.parentId !== undefined ? String(deck.parentId).trim() : '';
  if (!raw || raw === deck.id || !knownIds.has(raw)) {
    return '__root__';
  }
  return raw;
}

/** Reorders sibling groups according to `orderIds` while preserving parent-child tree grouping and DFS order. */
export function applyDeckOrder<T extends DeckOrderNode>(
  decks: readonly T[],
  orderIds: readonly string[]
): T[] {
  const normalized = normalizeDeckOrderIds(orderIds);
  if (decks.length <= 1 || normalized.length === 0) {
    return decks.slice();
  }

  const rankMap = new Map<string, number>();
  normalized.forEach((id, idx) => {
    rankMap.set(id, idx);
  });

  const knownIds = new Set(decks.map((d) => d.id));
  const origIndex = new Map<string, number>();
  const childrenByParent = new Map<string, T[]>();

  decks.forEach((deck, idx) => {
    origIndex.set(deck.id, idx);
    const pKey = parentKeyOf(deck, knownIds);
    const list = childrenByParent.get(pKey);
    if (list) {
      list.push(deck);
    } else {
      childrenByParent.set(pKey, [deck]);
    }
  });

  for (const list of childrenByParent.values()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => {
      const ra = rankMap.get(a.id);
      const rb = rankMap.get(b.id);
      const hasA = ra !== undefined;
      const hasB = rb !== undefined;
      if (hasA && hasB && ra !== rb) return ra - rb;
      if (hasA !== hasB) return hasA ? -1 : 1;
      return (origIndex.get(a.id) ?? 0) - (origIndex.get(b.id) ?? 0);
    });
  }

  const result: T[] = [];
  const visited = new Set<string>();

  const visit = (node: T) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    result.push(node);
    const children = childrenByParent.get(node.id);
    if (children) {
      for (const child of children) {
        visit(child);
      }
    }
  };

  for (const root of childrenByParent.get('__root__') ?? []) {
    visit(root);
  }
  for (const deck of decks) {
    if (!visited.has(deck.id)) {
      visit(deck);
    }
  }
  return result;
}

/** Restores default alphabetical sibling sort (matching Anki's default deck_tree ordering) while preserving tree hierarchy. */
export function sortDecksDefault<T extends DeckOrderNode>(decks: readonly T[]): T[] {
  if (decks.length <= 1) return decks.slice();
  const knownIds = new Set(decks.map((d) => d.id));
  const childrenByParent = new Map<string, T[]>();
  const origIndex = new Map<string, number>();

  decks.forEach((deck, idx) => {
    origIndex.set(deck.id, idx);
    const pKey = parentKeyOf(deck, knownIds);
    const list = childrenByParent.get(pKey);
    if (list) {
      list.push(deck);
    } else {
      childrenByParent.set(pKey, [deck]);
    }
  });

  const leafName = (d: T) => {
    const raw = (d.name ?? '').trim();
    if (!raw) return d.id;
    const parts = raw.split('::');
    return (parts[parts.length - 1] || raw).trim();
  };

  for (const list of childrenByParent.values()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => {
      const cmp = leafName(a).localeCompare(leafName(b), undefined, {
        sensitivity: 'base',
        numeric: true,
      });
      if (cmp !== 0) return cmp;
      return (origIndex.get(a.id) ?? 0) - (origIndex.get(b.id) ?? 0);
    });
  }

  const result: T[] = [];
  const visited = new Set<string>();
  const visit = (node: T) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    result.push(node);
    const children = childrenByParent.get(node.id);
    if (children) {
      for (const child of children) visit(child);
    }
  };
  for (const root of childrenByParent.get('__root__') ?? []) visit(root);
  for (const deck of decks) {
    if (!visited.has(deck.id)) visit(deck);
  }
  return result;
}

/** Collects `rootId` followed by all descendant deck IDs in pre-order sequence. */
export function collectDeckSubtreeIds(decks: readonly DeckOrderNode[], rootId: string): string[] {
  const rootIdx = decks.findIndex((d) => d.id === rootId);
  if (rootIdx === -1) return [];
  const ids = [rootId];
  const subtreeSet = new Set<string>([rootId]);
  const rootDepth = decks[rootIdx].depth;

  for (let i = rootIdx + 1; i < decks.length; i++) {
    const d = decks[i];
    const pid = d.parentId !== null && d.parentId !== undefined ? String(d.parentId) : '';
    if (subtreeSet.has(pid) || d.depth > rootDepth) {
      ids.push(d.id);
      subtreeSet.add(d.id);
    } else {
      break;
    }
  }
  return ids;
}

/** Returns IDs of all direct siblings sharing `deckId`'s parent in their current display order. */
export function getSiblingDeckIds(decks: readonly DeckOrderNode[], deckId: string): string[] {
  const knownIds = new Set(decks.map((d) => d.id));
  const target = decks.find((d) => d.id === deckId);
  if (!target) return [];
  const pKey = parentKeyOf(target, knownIds);
  return decks.filter((d) => parentKeyOf(d, knownIds) === pKey).map((d) => d.id);
}

/**
 * Resolves a hovered row + pointer half (`before` / `after`) into a valid sibling drop slot.
 * - Dropping onto own subtree is rejected (`null`).
 * - Dropping onto an expanded child of a sibling snaps to that sibling (`after`, or `before` if dragging onto the first child doesn't precede it — visually after parent row header).
 * - Dropping onto a child deck's own parent row's bottom edge snaps before the first child.
 * - Dropping outside the dragged deck's sibling scope returns `null`.
 */
export function resolveDropSiblingTarget(
  decks: readonly DeckOrderNode[],
  draggedId: string,
  hoveredId: string,
  position: DropPosition
): DropSiblingTarget | null {
  if (!draggedId || !hoveredId || draggedId === hoveredId) return null;
  const knownIds = new Set(decks.map((d) => d.id));
  const byId = new Map(decks.map((d) => [d.id, d]));
  const dragged = byId.get(draggedId);
  const hovered = byId.get(hoveredId);
  if (!dragged || !hovered) return null;

  const subtreeIds = new Set(collectDeckSubtreeIds(decks, draggedId));
  if (subtreeIds.has(hoveredId)) return null;

  const draggedParentKey = parentKeyOf(dragged, knownIds);

  // Case 1: Hovered row is a direct sibling of dragged deck.
  if (parentKeyOf(hovered, knownIds) === draggedParentKey) {
    return { targetSiblingId: hovered.id, position };
  }

  // Case 2: Hovered row is the parent header of dragged child deck; bottom edge = before first child.
  if (draggedParentKey !== '__root__' && hovered.id === draggedParentKey) {
    if (position === 'after') {
      const siblings = getSiblingDeckIds(decks, draggedId);
      if (siblings.length > 0 && siblings[0] !== draggedId) {
        return { targetSiblingId: siblings[0], position: 'before' };
      }
    }
    return null;
  }

  // Case 3: Hovered row is a descendant inside one of dragged deck's siblings -> snap to that ancestor sibling.
  let cursor: DeckOrderNode | undefined = hovered;
  const guard = new Set<string>();
  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    const cursorParentKey = parentKeyOf(cursor, knownIds);
    if (cursorParentKey === draggedParentKey) {
      if (cursor.id === draggedId) return null;
      return { targetSiblingId: cursor.id, position: 'after' };
    }
    if (cursorParentKey === '__root__') break;
    cursor = byId.get(cursorParentKey);
  }

  return null;
}

/** Computes a new `deckOrderIds` list after moving `draggedId` before or after `targetSiblingId`. */
export function reorderSiblingDecks(
  decks: readonly DeckOrderNode[],
  currentOrderIds: readonly string[],
  draggedId: string,
  targetSiblingId: string,
  position: DropPosition
): string[] {
  const baseNormalized = normalizeDeckOrderIds(currentOrderIds);
  if (!draggedId || !targetSiblingId || draggedId === targetSiblingId) {
    return baseNormalized;
  }

  const orderedDecks = applyDeckOrder(decks, baseNormalized);
  const knownIds = new Set(orderedDecks.map((d) => d.id));
  const dragged = orderedDecks.find((d) => d.id === draggedId);
  const target = orderedDecks.find((d) => d.id === targetSiblingId);
  if (!dragged || !target) return baseNormalized;

  const pKey = parentKeyOf(dragged, knownIds);
  if (parentKeyOf(target, knownIds) !== pKey) return baseNormalized;

  const siblings = orderedDecks.filter((d) => parentKeyOf(d, knownIds) === pKey).map((d) => d.id);
  const fromIdx = siblings.indexOf(draggedId);
  if (fromIdx === -1 || !siblings.includes(targetSiblingId)) return baseNormalized;

  const withoutDragged = siblings.filter((id) => id !== draggedId);
  const targetIdx = withoutDragged.indexOf(targetSiblingId);
  const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
  const nextSiblings = [
    ...withoutDragged.slice(0, insertIdx),
    draggedId,
    ...withoutDragged.slice(insertIdx),
  ];

  // No-op drop (e.g. dropped right before next sibling or right after previous sibling)
  if (nextSiblings.every((id, idx) => id === siblings[idx])) {
    return baseNormalized;
  }

  // Merge updated sibling order before remaining IDs so rank assignment stays strictly transitive across subtrees.
  const siblingSet = new Set(nextSiblings);
  const otherIds = orderedDecks.map((d) => d.id).filter((id) => !siblingSet.has(id));
  const mergedRankIds = [...nextSiblings, ...otherIds];
  const nextDecks = applyDeckOrder(orderedDecks, mergedRankIds);

  return normalizeDeckOrderIds(nextDecks.map((d) => d.id));
}

/** Moves `deckId` up (-1) or down (+1) among its direct siblings; returns null if already at boundary. */
export function moveSiblingDeckByStep(
  decks: readonly DeckOrderNode[],
  currentOrderIds: readonly string[],
  deckId: string,
  direction: -1 | 1
): string[] | null {
  const orderedDecks = applyDeckOrder(decks, currentOrderIds);
  const siblings = getSiblingDeckIds(orderedDecks, deckId);
  const idx = siblings.indexOf(deckId);
  if (idx === -1) return null;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= siblings.length) return null;
  const targetSiblingId = siblings[targetIdx];
  const position: DropPosition = direction < 0 ? 'before' : 'after';
  const nextOrder = reorderSiblingDecks(orderedDecks, currentOrderIds, deckId, targetSiblingId, position);
  const prevNorm = normalizeDeckOrderIds(currentOrderIds);
  if (
    nextOrder.length === prevNorm.length &&
    nextOrder.every((id, i) => id === prevNorm[i])
  ) {
    return null;
  }
  return nextOrder;
}
