// ============================================================================
// Pure Library Multi-Select Helpers (Select All / Indeterminate / Cross-Page)
// Strictly SSR-safe (zero DOM/window access).
// ============================================================================

export interface LibrarySelectionStateInput {
  visibleCardIds: readonly string[];
  selectedCardIds: readonly string[];
  totalMatchedCount: number;
  allFilteredSelected?: boolean;
}

export interface LibrarySelectionState {
  visibleCount: number;
  selectedCount: number;
  visibleSelectedCount: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  isIndeterminate: boolean;
  /** True when all currently visible cards are checked, more matching cards exist on later pages, and cross-page all-selection is not yet active. */
  canSelectAllMatching: boolean;
  /** True when every matching card across all pages is selected. */
  isAllMatchingSelected: boolean;
}

/** Deduplicates non-empty string card IDs while preserving first-seen order. */
export function normalizeSelectedCardIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = String(raw ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/** Computes tri-state checkbox and cross-page Select-All banner state for Library multi-select. */
export function computeLibrarySelectionState(
  input: LibrarySelectionStateInput
): LibrarySelectionState {
  const visibleIds = normalizeSelectedCardIds(input.visibleCardIds);
  const selectedSet = new Set(normalizeSelectedCardIds(input.selectedCardIds));
  const visibleCount = visibleIds.length;
  const selectedCount = selectedSet.size;
  const totalMatched = Math.max(visibleCount, Math.max(0, Math.floor(input.totalMatchedCount || 0)));

  let visibleSelectedCount = 0;
  for (const id of visibleIds) {
    if (selectedSet.has(id)) {
      visibleSelectedCount += 1;
    }
  }

  const allVisibleSelected = visibleCount > 0 && visibleSelectedCount === visibleCount;
  const someVisibleSelected = visibleSelectedCount > 0;
  const isIndeterminate = someVisibleSelected && !allVisibleSelected;
  const isAllMatchingSelected =
    totalMatched > 0 &&
    allVisibleSelected &&
    (Boolean(input.allFilteredSelected) ||
      (totalMatched === visibleCount && selectedCount >= totalMatched) ||
      selectedCount >= totalMatched);
  const canSelectAllMatching =
    allVisibleSelected && totalMatched > visibleCount && !isAllMatchingSelected;

  return {
    visibleCount,
    selectedCount,
    visibleSelectedCount,
    allVisibleSelected,
    someVisibleSelected,
    isIndeterminate,
    canSelectAllMatching,
    isAllMatchingSelected,
  };
}

/** Merges all visible card IDs into the current selection without duplicates (used by Cmd/Ctrl+A). */
export function selectVisibleCardIds(
  visibleCardIds: readonly string[],
  currentSelectedCardIds: readonly string[]
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const raw of currentSelectedCardIds) {
    const id = String(raw ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  for (const raw of visibleCardIds) {
    const id = String(raw ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  return merged;
}

/**
 * Toggles Select All for the currently visible cards:
 * - If all visible cards are already selected, clears the entire selection (`[]`).
 * - Otherwise selects all visible cards (preserving any already-selected IDs).
 */
export function toggleSelectAllVisible(
  visibleCardIds: readonly string[],
  currentSelectedCardIds: readonly string[]
): string[] {
  const visibleIds = normalizeSelectedCardIds(visibleCardIds);
  if (visibleIds.length === 0) return [];
  const selectedSet = new Set(normalizeSelectedCardIds(currentSelectedCardIds));
  const allVisibleSelected = visibleIds.every((id) => selectedSet.has(id));
  if (allVisibleSelected) {
    return [];
  }
  return selectVisibleCardIds(visibleIds, currentSelectedCardIds);
}
