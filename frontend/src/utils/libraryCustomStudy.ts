import type {
  CustomStudyLibraryFilter,
  LibraryCardItem,
  LibrarySortOption,
} from '../bridge/pycmd';
import type { CustomStudyLibraryContext, FlagFilterValue } from '../stores/useAppStore';

export interface BuildLibraryCustomStudyInput {
  selectedCardIds: string[];
  /** Optional pre-expanded sibling card IDs when cross-page "Select all matching" is active. */
  preExpandedCardIds?: string[] | null;
  libraryCards: LibraryCardItem[];
  query: string;
  status: string;
  difficulty: string;
  flag: FlagFilterValue;
  tag: string;
  deckId: string;
  sortBy: LibrarySortOption;
  filteredCount: number;
  labels: {
    deckName?: string;
    statusLabel?: string;
    difficultyLabel?: string;
    flagLabel?: string;
  };
}

/**
 * Expands checked Library rows (including sibling cards on note-grouped rows)
 * into a deduplicated, order-preserving card ID list.
 */
export function expandSelectedLibraryCardIds(
  selectedCardIds: string[],
  libraryCards: LibraryCardItem[],
  preExpandedCardIds?: string[] | null
): string[] {
  if (!selectedCardIds.length) return [];
  if (Array.isArray(preExpandedCardIds) && preExpandedCardIds.length > 0) {
    const seenPre = new Set<string>();
    const out: string[] = [];
    for (const cid of preExpandedCardIds) {
      const clean = String(cid || '').trim();
      if (clean && !seenPre.has(clean)) {
        seenPre.add(clean);
        out.push(clean);
      }
    }
    if (out.length > 0) return out;
  }
  const selectedSet = new Set(selectedCardIds);
  const expanded: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (cid: string) => {
    const clean = String(cid || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      expanded.push(clean);
    }
  };

  for (const card of libraryCards) {
    const rowMatched =
      selectedSet.has(card.id) ||
      Boolean(card.siblingCardIds?.some((sid) => selectedSet.has(sid)));
    if (!rowMatched) continue;
    if (card.siblingCardIds && card.siblingCardIds.length > 0) {
      for (const sid of card.siblingCardIds) {
        pushUnique(sid);
      }
    } else {
      pushUnique(card.id);
    }
  }

  // Fallback for any selected IDs outside the currently loaded page.
  for (const cid of selectedCardIds) {
    pushUnique(cid);
  }

  return expanded;
}

/**
 * Builds the contextual Library scope for the unified `CustomStudyModal`:
 * - Checked items -> `mode: 'selection'` with sibling card IDs expanded.
 * - Active search / facet filter -> `mode: 'filter'` with exact `libraryFilter` + summary chips.
 * - Unfiltered idle Library -> `null` (opens standard Custom Study presets).
 */
export function buildLibraryCustomStudyContext(
  input: BuildLibraryCustomStudyInput
): CustomStudyLibraryContext | null {
  if (input.selectedCardIds.length > 0) {
    const cardIds = expandSelectedLibraryCardIds(
      input.selectedCardIds,
      input.libraryCards,
      input.preExpandedCardIds
    );
    return {
      mode: 'selection',
      cardIds,
      selectedNoteCount: input.selectedCardIds.length,
      estimatedCount: cardIds.length,
    };
  }

  const trimmedQuery = input.query.trim();
  const hasFilter =
    Boolean(trimmedQuery) ||
    input.status !== 'all' ||
    input.difficulty !== 'all' ||
    input.flag !== 'all' ||
    input.tag !== 'all' ||
    input.deckId !== 'all';

  if (!hasFilter) {
    return null;
  }

  const libraryFilter: CustomStudyLibraryFilter = {
    query: trimmedQuery,
    status: input.status,
    difficulty: input.difficulty,
    flag: input.flag,
    tag: input.tag,
    deckId: input.deckId,
    sortBy: input.sortBy,
  };

  const chips: string[] = [];
  if (trimmedQuery) {
    chips.push(`"${trimmedQuery}"`);
  }
  if (input.deckId !== 'all' && input.labels.deckName) {
    chips.push(input.labels.deckName);
  }
  if (input.status !== 'all' && input.labels.statusLabel) {
    chips.push(input.labels.statusLabel);
  }
  if (input.difficulty !== 'all' && input.labels.difficultyLabel) {
    chips.push(input.labels.difficultyLabel);
  }
  if (input.flag !== 'all' && input.labels.flagLabel) {
    chips.push(input.labels.flagLabel);
  }
  if (input.tag !== 'all') {
    chips.push(`#${input.tag}`);
  }

  return {
    mode: 'filter',
    libraryFilter,
    filterSummaryChips: chips,
    estimatedCount: input.filteredCount,
  };
}
