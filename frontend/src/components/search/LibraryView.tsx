import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ANKI_FLAG_PALETTE,
  CardFlagColor,
  isAnkiNativeEnv,
  LibraryCardItem,
  LibrarySortOption,
} from '../../bridge/pycmd';
import { translate } from '../../i18n/translations';
import { CheckIcon, ChevronDownIcon, CloseIcon, CustomStudyIcon, SpinnerIcon } from '../common/Icons';
import {
  appActions,
  AppState,
  DEFAULT_LIBRARY_SORT,
  FlagFilterValue,
  LIBRARY_VISIBLE_STEP,
  setAppState,
  showToast,
  useAppStore,
} from '../../stores/useAppStore';
import {
  formatCardPreviewHtml,
  getDeckColorByHash,
  hasSubstantiveMediaPreview,
} from '../../utils/mathRenderer';
import { StudioSelect } from '../common/StudioSelect';
import {
  hasIllustrationPack,
  SearchEmptyIllustration,
} from '../common/ThemeIllustrations';
import { Tooltip } from '../common/Tooltip';
import { getClosestFromTarget, isTypingTarget } from '../../utils/domTarget';
import { buildLibraryCustomStudyContext } from '../../utils/libraryCustomStudy';
import { computeLibrarySelectionState } from '../../utils/librarySelection';
import {
  extractSearchHighlightTerms,
  highlightHtmlSearchTerms,
  highlightPlainTextSegments,
} from '../../utils/searchHighlight';
import { resolveThemeMode } from '../../utils/themeTokens';
import { handleWindowDoubleClick, startWindowDrag } from '../../utils/windowDrag';

/** Ordered Library sort menu options (default `'newest'` first). */
export const LIBRARY_SORT_OPTIONS: readonly LibrarySortOption[] = [
  'newest',
  'lapses_desc',
  'due_asc',
  'ivl_asc',
  'ivl_desc',
  'stability_asc',
  'front_asc',
];

export type LibraryStatusFilterKey =
  | 'all'
  | 'due'
  | 'new'
  | 'completed'
  | 'review'
  | 'suspended'
  | 'buried';

/**
 * Distinct, theme-independent semantic dot indicators for every Library status filter.
 * Uses fixed semantic status tokens (never `--brand`) so switching among the 8 accent
 * palettes never causes two statuses to collide; `all` uses a hollow ring to distinguish
 * the unfiltered meta-option from concrete card states like `buried`.
 */
export const LIBRARY_STATUS_DOT_CLASSES: Record<LibraryStatusFilterKey, string> = {
  all: 'border-[1.5px] border-[var(--text-muted)] bg-transparent',
  due: 'bg-[var(--status-info)]',
  new: 'bg-[var(--status-warning)]',
  completed: 'bg-[var(--status-success)]',
  review: 'bg-[var(--status-violet)]',
  suspended: 'bg-[var(--status-danger)]',
  buried: 'bg-[var(--text-muted)]',
};

const LIBRARY_STATUS_FILTER_KEYS: readonly LibraryStatusFilterKey[] = [
  'all',
  'due',
  'new',
  'completed',
  'review',
  'suspended',
  'buried',
];

function compareNewestCardIds(aId: string, bId: string): number {
  const aTrim = String(aId).trim();
  const bTrim = String(bId).trim();
  const aNum = Number(aTrim);
  const bNum = Number(bTrim);
  if (aTrim !== '' && bTrim !== '' && Number.isFinite(aNum) && Number.isFinite(bNum)) {
    return bNum - aNum;
  }
  return bTrim.localeCompare(aTrim, undefined, { numeric: true });
}

/** Client-side sort fallback for non-native preview/unit tests, matching backend order. */
export function sortLibraryCards(
  cards: LibraryCardItem[],
  sortBy: LibrarySortOption
): LibraryCardItem[] {
  if (sortBy === 'default') return [...cards];
  const sorted = [...cards];
  sorted.sort((a, b) => {
    if (sortBy === 'lapses_desc') {
      const diff = (b.lapses || 0) - (a.lapses || 0);
      return diff !== 0 ? diff : b.reps - a.reps;
    }
    if (sortBy === 'ivl_asc') {
      return (a.intervalDays || 0) - (b.intervalDays || 0);
    }
    if (sortBy === 'ivl_desc') {
      return (b.intervalDays || 0) - (a.intervalDays || 0);
    }
    if (sortBy === 'stability_asc') {
      return (a.mastery || 0) - (b.mastery || 0);
    }
    if (sortBy === 'front_asc') {
      return a.front.localeCompare(b.front);
    }
    if (sortBy === 'due_asc') {
      const rank = (c: LibraryCardItem) =>
        c.status === 'due' ? 0 : c.status === 'new' ? 1 : c.status === 'review' ? 2 : 3;
      const rDiff = rank(a) - rank(b);
      return rDiff !== 0 ? rDiff : (a.dueRaw || 0) - (b.dueRaw || 0);
    }
    if (sortBy === 'newest') {
      return compareNewestCardIds(a.id, b.id);
    }
    return 0;
  });
  return sorted;
}

/** Compute whether Library filters or a non-default sort override are active. */
export function hasActiveLibraryFilters(filters: {
  filterStatus: AppState['filterStatus'];
  filterDifficulty: AppState['filterDifficulty'];
  filterFlag: FlagFilterValue;
  filterTag: string;
  filterDeckId: string;
  librarySearchQuery: string;
  librarySortBy: LibrarySortOption;
}): { hasNarrowingFilter: boolean; hasActiveFilters: boolean } {
  const hasNarrowingFilter =
    filters.filterStatus !== 'all' ||
    filters.filterDifficulty !== 'all' ||
    filters.filterFlag !== 'all' ||
    filters.filterTag !== 'all' ||
    filters.filterDeckId !== 'all' ||
    filters.librarySearchQuery.trim().length > 0;
  return {
    hasNarrowingFilter,
    hasActiveFilters: hasNarrowingFilter || filters.librarySortBy !== DEFAULT_LIBRARY_SORT,
  };
}

/** Cycle table header sort overrides and return to DEFAULT_LIBRARY_SORT when toggled off. */
export function getNextTableSort(
  current: LibrarySortOption,
  column: 'front' | 'stability' | 'due'
): LibrarySortOption {
  if (column === 'front') {
    return current === 'front_asc' ? DEFAULT_LIBRARY_SORT : 'front_asc';
  }
  if (column === 'stability') {
    return current === 'stability_asc' ? DEFAULT_LIBRARY_SORT : 'stability_asc';
  }
  return current === 'due_asc'
    ? 'lapses_desc'
    : current === 'lapses_desc'
    ? DEFAULT_LIBRARY_SORT
    : 'due_asc';
}

export const LibraryView: React.FC = () => {
  const {
    isLoading,
    isInitialSyncing,
    syncing,
    libraryCards,
    libraryTotalCount,
    libraryFilteredCount,
    libraryFacetCounts,
    libraryHasMoreFromBackend,
    libraryAllTags,
    libraryLoaded,
    libraryStale,
    librarySearching,
    libraryLoadingMore,
    libraryViewMode,
    librarySelectionMode,
    libraryCustomStudyPickMode,
    librarySearchQuery,
    libraryVisibleCount,
    filterStatus,
    filterDifficulty,
    filterFlag,
    filterTag,
    filterDeckId,
    librarySortBy,
    selectedCardIds,
    libraryAllFilteredSelected,
    librarySelectingAllMatching,
    libraryExpandedSelectedCardIds,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    onboardingModalOpen,
    studyGoalsModalOpen,
    decks,
    theme,
    systemDark,
    accentColor,
    showIllustrations,
    resolvedLang,
  } = useAppStore();

  useEffect(() => {
    if (
      isAnkiNativeEnv() &&
      !isInitialSyncing &&
      (!libraryLoaded || libraryStale) &&
      !librarySearching
    ) {
      appActions.searchLibraryDebounced();
    }
  }, [isInitialSyncing, libraryLoaded, libraryStale, librarySearching]);

  const isSyncPending = isInitialSyncing || syncing || isLoading || (!libraryLoaded && librarySearching);

  const t = (key: any, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  // Custom Modern Dropdown Popover States (Status, Difficulty, Flag, Tag, Deck, Sort)
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [diffDropdownOpen, setDiffDropdownOpen] = useState(false);
  const [flagDropdownOpen, setFlagDropdownOpen] = useState(false);
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [tagSearchInput, setTagSearchInput] = useState('');
  const [deckDropdownOpen, setDeckDropdownOpen] = useState(false);
  const [deckSearchInput, setDeckSearchInput] = useState('');
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);

  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const diffDropdownRef = useRef<HTMLDivElement>(null);
  const flagDropdownRef = useRef<HTMLDivElement>(null);
  const tagDropdownRef = useRef<HTMLDivElement>(null);
  const deckDropdownRef = useRef<HTMLDivElement>(null);
  const sortDropdownRef = useRef<HTMLDivElement>(null);

  // Interactive Batch Popover State
  const [activeBatchModal, setActiveBatchModal] = useState<
    'none' | 'addTag' | 'removeTag' | 'findReplace' | 'moveDeck' | 'setFlag' | 'confirmDelete'
  >('none');
  const [batchMoreOpen, setBatchMoreOpen] = useState(false);
  const batchMorePopoverId = useId();
  const batchToolbarRef = useRef<HTMLDivElement>(null);
  const batchMoreAnchorRef = useRef<HTMLButtonElement>(null);
  const batchMorePopoverRef = useRef<HTMLDivElement>(null);
  const selectionBarCheckboxRef = useRef<HTMLInputElement>(null);
  const tableHeaderCheckboxRef = useRef<HTMLInputElement>(null);
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('');
  const supportsNativeFocusGroup =
    typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;
  const [cardMenuId, setCardMenuId] = useState<string | null>(null);
  const [subcardPopoverId, setSubcardPopoverId] = useState<string | null>(null);
  const [cardMenuTagDraft, setCardMenuTagDraft] = useState('');
  const [cardMenuDeleteConfirmId, setCardMenuDeleteConfirmId] = useState<string | null>(null);
  const [batchTagInput, setBatchTagInput] = useState('');
  const [batchRemoveTagInput, setBatchRemoveTagInput] = useState('');
  const [batchFindText, setBatchFindText] = useState('');
  const [batchReplaceText, setBatchReplaceText] = useState('');
  const [batchFieldScope, setBatchFieldScope] = useState<'all' | 'front' | 'back'>('all');
  const [batchIgnoreCase, setBatchIgnoreCase] = useState(false);
  const [batchTargetDeckId, setBatchTargetDeckId] = useState(decks[0]?.id || '1');

  useEffect(() => {
    if (decks.length > 0 && (!batchTargetDeckId || !decks.some((d) => d.id === batchTargetDeckId))) {
      setBatchTargetDeckId(decks[0].id);
    }
  }, [decks, batchTargetDeckId]);

  const closeBatchMorePopover = useCallback(() => {
    const el = batchMorePopoverRef.current;
    if (!el) return;
    try {
      if (el.matches?.(':popover-open')) {
        el.hidePopover();
      }
    } catch {
      // Ignore environments without Popover API
    }
    setBatchMoreOpen(false);
  }, []);

  const syncBatchMoreFallbackPosition = useCallback(() => {
    const popoverEl = batchMorePopoverRef.current;
    const anchorEl = batchMoreAnchorRef.current;
    if (!popoverEl || !anchorEl || typeof window === 'undefined') return;
    const supportsAnchor =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('position-area', 'block-start') &&
      CSS.supports('anchor-name', '--lib-batch-anchor');
    if (supportsAnchor) {
      popoverEl.style.removeProperty('top');
      popoverEl.style.removeProperty('left');
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const popRect = popoverEl.getBoundingClientRect();
    const popWidth = popRect.width || 184;
    const popHeight = popRect.height || 180;
    const margin = 8;
    const isRtlDir =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    let left = isRtlDir ? rect.left : rect.right - popWidth;
    left = Math.max(margin, Math.min(left, window.innerWidth - popWidth - margin));
    const above = rect.top - popHeight - margin >= margin;
    const top = above
      ? rect.top - popHeight - margin
      : Math.min(rect.bottom + margin, window.innerHeight - popHeight - margin);
    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(Math.max(margin, top))}px`;
  }, []);

  useEffect(() => {
    const popEl = batchMorePopoverRef.current;
    if (!popEl) return;
    const onToggle = (ev: Event) => {
      const nextOpen = (ev as ToggleEvent).newState === 'open';
      setBatchMoreOpen(nextOpen);
      if (nextOpen) {
        syncBatchMoreFallbackPosition();
      }
    };
    popEl.addEventListener('toggle', onToggle);
    return () => popEl.removeEventListener('toggle', onToggle);
  }, [selectedCardIds.length > 0, syncBatchMoreFallbackPosition]);

  // Close custom dropdowns when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (diffDropdownRef.current && !diffDropdownRef.current.contains(e.target as Node)) {
        setDiffDropdownOpen(false);
      }
      if (flagDropdownRef.current && !flagDropdownRef.current.contains(e.target as Node)) {
        setFlagDropdownOpen(false);
      }
      if (tagDropdownRef.current && !tagDropdownRef.current.contains(e.target as Node)) {
        setTagDropdownOpen(false);
      }
      if (deckDropdownRef.current && !deckDropdownRef.current.contains(e.target as Node)) {
        setDeckDropdownOpen(false);
      }
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target as Node)) {
        setSortDropdownOpen(false);
      }
      if (!getClosestFromTarget(e.target, '.library-card-menu, .library-card-edit-btn, .library-subcard-row, .library-subcard-trigger')) {
        setCardMenuId(null);
        setSubcardPopoverId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const isDark = resolveThemeMode(theme, systemDark) === 'dark';
  const cardSurface = isDark
    ? 'bg-[#1A1B21] border-[#2A2C36] text-white'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[#1D1D1F]';

  const popoverSurface = isDark
    ? 'bg-[#1E1F28] border-[#323444] text-white'
    : 'bg-white border-[#E5E5EA] text-[#1D1D1F]';

  const subText = 'text-[#636366] dark:text-[#8E8E93]';

  const highlightTerms = useMemo(
    () => extractSearchHighlightTerms(librarySearchQuery),
    [librarySearchQuery]
  );

  const renderHighlightedText = useCallback(
    (text: string): React.ReactNode => {
      if (highlightTerms.length === 0 || !text) return text;
      const segments = highlightPlainTextSegments(text, highlightTerms);
      if (segments.length === 1 && !segments[0].match) return text;
      return segments.map((seg, idx) =>
        seg.match ? (
          <mark key={idx} className="library-search-mark">
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      );
    },
    [highlightTerms]
  );

  // Prefer authoritative collection-wide facet counts from backend search_cards;
  // fall back to in-memory libraryCards only in non-native preview mode.
  const statusCountsMap = useMemo(() => {
    if (libraryFacetCounts?.statusCounts) {
      return libraryFacetCounts.statusCounts;
    }
    const map: Record<string, number> = {
      all: libraryCards.length,
      due: 0,
      new: 0,
      completed: 0,
      review: 0,
      suspended: 0,
      buried: 0,
    };
    for (const c of libraryCards) {
      if (c.suspended || c.status === 'suspended') map.suspended++;
      else if (c.buried || c.status === 'buried') map.buried++;
      else if (c.status === 'completed' || c.ratedToday) map.completed++;
      else if (c.status === 'due') map.due++;
      else if (c.status === 'new') map.new++;
      else if (c.status === 'review') map.review++;
    }
    return map;
  }, [libraryFacetCounts, libraryCards]);

  // Compute per-difficulty card counts for DifficultySelectDropdown
  const diffCountsMap = useMemo(() => {
    if (libraryFacetCounts?.difficultyCounts) {
      return libraryFacetCounts.difficultyCounts;
    }
    const map: Record<string, number> = {
      all: libraryCards.length,
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const c of libraryCards) {
      if (c.difficultyLevel === 'high') map.high++;
      else if (c.difficultyLevel === 'medium') map.medium++;
      else if (c.difficultyLevel === 'low') map.low++;
    }
    return map;
  }, [libraryFacetCounts, libraryCards]);

  // Compute per-flag card counts for FlagSelectDropdown
  const flagCountsMap = useMemo(() => {
    if (libraryFacetCounts?.flagCounts) {
      return libraryFacetCounts.flagCounts;
    }
    const map: Record<string, number> = {
      all: libraryCards.length,
      flagged: 0,
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
      '6': 0,
      '7': 0,
    };
    for (const c of libraryCards) {
      const f = (c.flags || 0) & 7;
      if (f > 0) {
        map.flagged++;
        map[String(f)] = (map[String(f)] || 0) + 1;
      }
    }
    return map;
  }, [libraryFacetCounts, libraryCards]);

  // Compute per-tag card counts for `TagSelectDropdown`
  const tagCountsMap = useMemo(() => {
    if (libraryFacetCounts?.tagCounts) {
      return libraryFacetCounts.tagCounts;
    }
    const map: Record<string, number> = {};
    for (const c of libraryCards) {
      for (const tg of c.tags) {
        map[tg] = (map[tg] || 0) + 1;
      }
    }
    return map;
  }, [libraryFacetCounts, libraryCards]);

  const tagAllCount = libraryFacetCounts ? libraryFacetCounts.tagAllCount : libraryCards.length;

  const deckCountsMap = useMemo<Record<string, number> | null>(() => {
    if (libraryFacetCounts?.deckCounts) {
      return libraryFacetCounts.deckCounts;
    }
    if (isAnkiNativeEnv()) return null;
    const map: Record<string, number> = {};
    for (const c of libraryCards) {
      map[c.deckId] = (map[c.deckId] || 0) + 1;
    }
    return map;
  }, [libraryFacetCounts, libraryCards]);

  const deckAllCount = libraryFacetCounts?.deckAllCount;

  const allAvailableTags = useMemo(() => {
    const set = new Set<string>([...libraryAllTags, ...Object.keys(tagCountsMap)]);
    return Array.from(set).sort((a, b) => (tagCountsMap[b] || 0) - (tagCountsMap[a] || 0));
  }, [libraryAllTags, tagCountsMap]);

  const filteredDropdownTags = useMemo(() => {
    const q = tagSearchInput.trim().toLowerCase();
    if (!q) return allAvailableTags;
    return allAvailableTags.filter((tg) => tg.toLowerCase().includes(q));
  }, [allAvailableTags, tagSearchInput]);

  const filteredDropdownDecks = useMemo(() => {
    const q = deckSearchInput.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) => d.name.toLowerCase().includes(q) || d.fullName.toLowerCase().includes(q)
    );
  }, [decks, deckSearchInput]);

  const filteredCards = useMemo(() => {
    // 原生环境下后端已用 Anki 搜索语法按同一组条件过滤（deck: 会包含子牌组），
    // 前端再按 card.deckId 精确匹配会把子牌组卡片全部滤掉，出现
    // 「1,057 张符合条件」但列表为空的假空态；只有 demo/网页环境才需要本地兜底。
    if (isAnkiNativeEnv()) return libraryCards;
    const base = libraryCards.filter((card) => {
      if (librarySearchQuery.trim()) {
        const q = librarySearchQuery.toLowerCase();
        const match =
          card.front.toLowerCase().includes(q) ||
          card.back.toLowerCase().includes(q) ||
          card.deckName.toLowerCase().includes(q) ||
          card.tags.some((tItem) => tItem.toLowerCase().includes(q));
        if (!match) return false;
      }
      if (filterStatus === 'suspended' && !card.suspended && card.status !== 'suspended') return false;
      if (filterStatus === 'buried' && !card.buried && card.status !== 'buried') return false;
      if (filterStatus === 'due' && card.status !== 'due') return false;
      if (filterStatus === 'new' && card.status !== 'new') return false;
      if (filterStatus === 'completed' && card.status !== 'completed' && !card.ratedToday) return false;
      if (filterStatus === 'review' && card.status !== 'review') return false;
      if (filterDifficulty !== 'all' && card.difficultyLevel !== filterDifficulty) return false;
      if (filterFlag === 'flagged' && ((card.flags || 0) & 7) <= 0) return false;
      if (
        filterFlag !== 'all' &&
        filterFlag !== 'flagged' &&
        ((card.flags || 0) & 7) !== Number(filterFlag)
      ) {
        return false;
      }
      if (filterTag !== 'all' && !card.tags.includes(filterTag)) return false;
      if (filterDeckId !== 'all' && card.deckId !== filterDeckId) return false;
      return true;
    });

    return sortLibraryCards(base, librarySortBy);
  }, [
    libraryCards,
    librarySearchQuery,
    filterStatus,
    filterDifficulty,
    filterFlag,
    filterTag,
    filterDeckId,
    librarySortBy,
  ]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, libraryVisibleCount),
    [filteredCards, libraryVisibleCount]
  );
  const visibleCardIds = useMemo(() => visibleCards.map((c) => c.id), [visibleCards]);
  const totalMatchedCount = isAnkiNativeEnv()
    ? librarySearching
      ? filteredCards.length
      : libraryFilteredCount
    : filteredCards.length;
  const canLoadMore =
    filteredCards.length > libraryVisibleCount || libraryHasMoreFromBackend;
  const { hasNarrowingFilter, hasActiveFilters } = hasActiveLibraryFilters({
    filterStatus,
    filterDifficulty,
    filterFlag,
    filterTag,
    filterDeckId,
    librarySearchQuery,
    librarySortBy,
  });

  const selectedIdSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds]);
  const selectionState = useMemo(
    () =>
      computeLibrarySelectionState({
        visibleCardIds,
        selectedCardIds,
        totalMatchedCount,
        allFilteredSelected: libraryAllFilteredSelected,
      }),
    [visibleCardIds, selectedCardIds, totalMatchedCount, libraryAllFilteredSelected]
  );

  const selectedObjects = useMemo(
    () => libraryCards.filter((c) => selectedIdSet.has(c.id)),
    [libraryCards, selectedIdSet]
  );
  const anySelectedSuspended = selectedObjects.some((c) => c.suspended);
  const anySelectedUnsuspended = selectedObjects.some((c) => !c.suspended);
  const allSelectedSuspended =
    selectedObjects.length > 0 && !libraryAllFilteredSelected && !anySelectedUnsuspended;
  const isMixedSuspendSelection =
    selectedCardIds.length > 0 &&
    (libraryAllFilteredSelected || (anySelectedSuspended && anySelectedUnsuspended));
  const allSelectedBuried =
    selectedObjects.length > 0 && selectedObjects.every((c) => c.buried || c.status === 'buried');

  // Keep native indeterminate checkbox visual state synced in both selection bar and table header
  useEffect(() => {
    if (selectionBarCheckboxRef.current) {
      selectionBarCheckboxRef.current.indeterminate = selectionState.isIndeterminate;
    }
    if (tableHeaderCheckboxRef.current) {
      tableHeaderCheckboxRef.current.indeterminate = selectionState.isIndeterminate;
    }
  }, [
    selectionState.isIndeterminate,
    librarySelectionMode,
    libraryViewMode,
    isSyncPending,
    visibleCards.length,
  ]);

  const handleToggleSelectAllVisible = useCallback(() => {
    if (visibleCardIds.length === 0) return;
    if (selectionState.allVisibleSelected) {
      appActions.clearCardSelection();
      setSelectionAnnouncement(t('deselectAllCards'));
    } else {
      appActions.toggleSelectAllVisibleCards(visibleCardIds);
      setSelectionAnnouncement(
        t('selectedCountBadge', { n: visibleCardIds.length.toLocaleString() })
      );
    }
  }, [visibleCardIds, selectionState.allVisibleSelected, resolvedLang]);

  const handleSelectAllMatching = useCallback(async () => {
    const ok = await appActions.selectAllFilteredLibraryCards(filteredCards.map((c) => c.id));
    if (ok) {
      setSelectionAnnouncement(
        t('allMatchingSelectedBadge', { total: totalMatchedCount.toLocaleString() })
      );
    }
  }, [filteredCards, totalMatchedCount, resolvedLang]);

  // Multi-select keyboard shortcuts: Cmd/Ctrl+A selects all visible (or upgrades to all matching),
  // Esc follows layered exit: dropdowns/menus -> batch sub-panel -> clear selection -> exit multi-select.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const hasGlobalOverlay =
        cmdKOpen ||
        quickAddOpen ||
        Boolean(editingCardData) ||
        settingsOpen ||
        vacationModalOpen ||
        icuModalOpen ||
        customStudyModalOpen ||
        supportPromptModalOpen ||
        whatsNewModalOpen ||
        onboardingModalOpen ||
        studyGoalsModalOpen ||
        Boolean(document.querySelector('dialog[open]'));
      if (hasGlobalOverlay) return;

      const typing = isTypingTarget(e.target);

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'a' &&
        librarySelectionMode &&
        activeBatchModal === 'none' &&
        !typing &&
        !isSyncPending &&
        visibleCardIds.length > 0
      ) {
        e.preventDefault();
        if (!selectionState.allVisibleSelected) {
          appActions.selectVisibleLibraryCards(visibleCardIds);
          setSelectionAnnouncement(
            t('selectedCountBadge', { n: visibleCardIds.length.toLocaleString() })
          );
        } else if (selectionState.canSelectAllMatching && !librarySelectingAllMatching) {
          void handleSelectAllMatching();
        }
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'j' &&
        selectedCardIds.length > 0 &&
        activeBatchModal === 'none' &&
        !typing &&
        !isSyncPending
      ) {
        e.preventDefault();
        closeBatchMorePopover();
        appActions.executeBatchAction(allSelectedSuspended ? 'unsuspend' : 'suspend');
        return;
      }

      if (e.key === 'Escape') {
        const hasLocalDropdown =
          statusDropdownOpen ||
          diffDropdownOpen ||
          flagDropdownOpen ||
          tagDropdownOpen ||
          deckDropdownOpen ||
          sortDropdownOpen ||
          cardMenuId !== null ||
          subcardPopoverId !== null;
        if (hasLocalDropdown) {
          e.preventDefault();
          e.stopPropagation();
          setStatusDropdownOpen(false);
          setDiffDropdownOpen(false);
          setFlagDropdownOpen(false);
          setTagDropdownOpen(false);
          setDeckDropdownOpen(false);
          setSortDropdownOpen(false);
          setCardMenuId(null);
          setSubcardPopoverId(null);
          return;
        }
        if (batchMoreOpen) {
          e.preventDefault();
          e.stopPropagation();
          closeBatchMorePopover();
          return;
        }
        if (activeBatchModal !== 'none') {
          e.preventDefault();
          e.stopPropagation();
          setActiveBatchModal('none');
          return;
        }
        if (!typing && selectedCardIds.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          appActions.clearCardSelection();
          setSelectionAnnouncement(t('deselectAllCards'));
          return;
        }
        if (!typing && librarySelectionMode) {
          e.preventDefault();
          e.stopPropagation();
          appActions.setLibrarySelectionMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    onboardingModalOpen,
    studyGoalsModalOpen,
    librarySelectionMode,
    activeBatchModal,
    isSyncPending,
    visibleCardIds,
    selectionState.allVisibleSelected,
    selectionState.canSelectAllMatching,
    librarySelectingAllMatching,
    handleSelectAllMatching,
    statusDropdownOpen,
    diffDropdownOpen,
    flagDropdownOpen,
    tagDropdownOpen,
    deckDropdownOpen,
    sortDropdownOpen,
    cardMenuId,
    subcardPopoverId,
    batchMoreOpen,
    closeBatchMorePopover,
    selectedCardIds.length,
    allSelectedSuspended,
    resolvedLang,
  ]);

  // Roving tabindex fallback for floating batch toolbar when native `focusgroup` is unsupported
  useEffect(() => {
    if (supportsNativeFocusGroup || selectedCardIds.length === 0) return;
    const bar = batchToolbarRef.current;
    if (!bar) return;
    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLElement>('[data-batch-toolbar-item="true"]')).filter(
        (el) => !el.hasAttribute('disabled')
      );
    const items = getItems();
    if (!items.length) return;
    const hasZero = items.some((el) => el.tabIndex === 0);
    if (!hasZero) {
      items.forEach((el, idx) => {
        el.tabIndex = idx === 0 ? 0 : -1;
      });
    }
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      const curItems = getItems();
      if (target && curItems.includes(target)) {
        curItems.forEach((el) => {
          el.tabIndex = el === target ? 0 : -1;
        });
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const curItems = getItems();
      if (!curItems.length) return;
      const idx = curItems.indexOf(document.activeElement as HTMLElement);
      if (idx < 0) return;
      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + (rtl ? -1 : 1) + curItems.length) % curItems.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx + (rtl ? 1 : -1) + curItems.length) % curItems.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = curItems.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        curItems.forEach((el, i) => {
          el.tabIndex = i === nextIdx ? 0 : -1;
        });
        curItems[nextIdx].focus();
      }
    };
    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [
    supportsNativeFocusGroup,
    selectedCardIds.length,
    allSelectedBuried,
    allSelectedSuspended,
    isMixedSuspendSelection,
    selectionState.allVisibleSelected,
    selectionState.canSelectAllMatching,
    librarySelectingAllMatching,
  ]);

  const selectedCardTags = useMemo(() => {
    const s = new Set<string>();
    for (const c of selectedObjects) {
      for (const tg of c.tags) s.add(tg);
    }
    return Array.from(s);
  }, [selectedObjects]);

  const handleConfirmBatchTag = () => {
    if (!batchTagInput.trim()) return;
    appActions.executeBatchAction('addTag', { tag: batchTagInput.trim() });
    setBatchTagInput('');
    setActiveBatchModal('none');
  };

  const handleConfirmBatchRemoveTag = (overrideTag?: string) => {
    const target = (overrideTag ?? batchRemoveTagInput).trim();
    if (!target) return;
    appActions.executeBatchAction('removeTag', { tag: target });
    setBatchRemoveTagInput('');
    setActiveBatchModal('none');
  };

  const handleConfirmBatchFindReplace = () => {
    if (!batchFindText) return;
    appActions.executeBatchAction('findReplace', {
      findText: batchFindText,
      replaceText: batchReplaceText,
      fieldScope: batchFieldScope,
      ignoreCase: batchIgnoreCase,
    });
    setBatchFindText('');
    setBatchReplaceText('');
    setActiveBatchModal('none');
  };

  const handleConfirmBatchMoveDeck = () => {
    const targetDeck = decks.find((d) => d.id === batchTargetDeckId) || decks[0];
    if (!targetDeck) return;
    appActions.executeBatchAction('moveDeck', {
      targetDeckId: targetDeck.id,
      targetDeckName: targetDeck.name,
    });
    setActiveBatchModal('none');
  };

  const handleConfirmBatchDelete = () => {
    appActions.executeBatchAction('delete');
    setActiveBatchModal('none');
  };

  const statusLabels: Record<string, string> = {
    all: t('filterAll'),
    due: t('statusDue'),
    new: t('statusNew'),
    completed: t('statusCompleted'),
    review: t('statusUndueReview'),
    suspended: t('statusSuspended'),
    buried: t('statusBuried'),
  };

  const difficultyLabels: Record<string, string> = {
    all: t('filterAll'),
    high: t('diffHigh'),
    medium: t('diffMedium'),
    low: t('diffLow'),
  };

  const sortLabels: Record<LibrarySortOption, string> = {
    default: t('sortDefault'),
    lapses_desc: t('sortLapsesDesc'),
    ivl_asc: t('sortIvlAsc'),
    ivl_desc: t('sortIvlDesc'),
    due_asc: t('sortDueAsc'),
    stability_asc: t('sortStabilityAsc'),
    front_asc: t('sortFrontAsc'),
    newest: t('sortNewest'),
  };

  const activeDeckObj = decks.find((d) => d.id === filterDeckId);
  const activeFlagSpec =
    filterFlag in ANKI_FLAG_PALETTE
      ? ANKI_FLAG_PALETTE[Number(filterFlag) as Exclude<CardFlagColor, 0>]
      : null;
  const nonStatusScopeParts: string[] = [];
  if (filterDeckId !== 'all' && activeDeckObj?.name) {
    nonStatusScopeParts.push(activeDeckObj.name);
  }
  if (filterTag !== 'all') {
    nonStatusScopeParts.push(`#${filterTag}`);
  }
  if (filterDifficulty !== 'all') {
    nonStatusScopeParts.push(difficultyLabels[filterDifficulty]);
  }
  if (filterFlag === 'flagged') {
    nonStatusScopeParts.push(t('anyFlaggedOption'));
  } else if (activeFlagSpec) {
    nonStatusScopeParts.push(t(`flagShort_${filterFlag}` as any));
  }
  if (librarySearchQuery.trim()) {
    nonStatusScopeParts.push(`"${librarySearchQuery.trim()}"`);
  }
  const hasNonStatusFilter = nonStatusScopeParts.length > 0;
  const loadedVisibleCount = Math.min(visibleCards.length, totalMatchedCount);
  const loadMoreFooter = canLoadMore ? (
    <div className="pt-5 flex justify-center">
      <button
        type="button"
        disabled={libraryLoadingMore}
        aria-busy={libraryLoadingMore}
        onClick={() => appActions.loadMoreLibraryCards()}
        className={`group min-h-9 min-w-[248px] px-5 py-2 rounded-xl border text-[12px] font-medium tabular-nums inline-flex items-center justify-center gap-2 transition-[transform,background-color,border-color,color,box-shadow] duration-[var(--dur-fast)] ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
          libraryLoadingMore
            ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)] cursor-wait shadow-none'
            : `cursor-pointer shadow-2xs hover:border-[var(--brand-border)] hover:text-[var(--brand-text)] hover:shadow-xs motion-safe:active:scale-[0.98] ${
                isDark
                  ? 'bg-[#1A1B21] border-[#2A2C36] text-white hover:bg-white/[0.04]'
                  : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`
        }`}
      >
        {libraryLoadingMore ? (
          <>
            <SpinnerIcon className="w-3.5 h-3.5 motion-safe:animate-spin text-[var(--brand-text)]" />
            <span>{t('loadingMoreCards')}</span>
          </>
        ) : (
          <>
            <ChevronDownIcon className="w-3.5 h-3.5 opacity-65 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] motion-safe:group-hover:translate-y-0.5" />
            <span>
              {t('loadMoreCards', {
                loaded: loadedVisibleCount,
                total: totalMatchedCount,
              })}
            </span>
          </>
        )}
      </button>
    </div>
  ) : null;

  const handleOpenCustomStudyFromLibrary = () => {
    const flagLabel =
      filterFlag === 'flagged'
        ? t('anyFlaggedOption')
        : activeFlagSpec
        ? t(`flagShort_${filterFlag}` as any)
        : undefined;
    const ctx = buildLibraryCustomStudyContext({
      selectedCardIds,
      preExpandedCardIds: libraryExpandedSelectedCardIds,
      libraryCards,
      query: librarySearchQuery,
      status: filterStatus,
      difficulty: filterDifficulty,
      flag: filterFlag,
      tag: filterTag,
      deckId: filterDeckId,
      sortBy: librarySortBy,
      filteredCount: totalMatchedCount,
      labels: {
        deckName: activeDeckObj?.name,
        statusLabel: filterStatus !== 'all' ? statusLabels[filterStatus] : undefined,
        difficultyLabel:
          filterDifficulty !== 'all' ? difficultyLabels[filterDifficulty] : undefined,
        flagLabel,
      },
    });
    if (ctx) {
      appActions.openCustomStudyModal(
        'library',
        filterDeckId !== 'all' ? filterDeckId : undefined,
        ctx
      );
    } else {
      appActions.openCustomStudyModal('mistakes');
    }
  };

  return (
    <div className="flex-1 h-screen overflow-y-auto px-8 py-6 flex flex-col justify-between relative select-none">
      <div className="space-y-5 pb-24">
        {/* Top Header */}
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className="flex items-center justify-between gap-4 select-none cursor-default"
        >
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold tracking-tight">{t('libraryTitle')}</h1>
            <div className={`flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-0.5 text-[12px] ${subText}`}>
              <p>
                {t('librarySub', {
                  total: libraryTotalCount.toLocaleString(),
                  decks: decks.length,
                })}
                {librarySearching ? t('searchingDb') : ''}
              </p>
              {isAnkiNativeEnv() && (
                <>
                  <span aria-hidden="true" className="opacity-35">·</span>
                  <Tooltip variant="compact" content={t('openNativeBrowserTip')} shortcut="Shift+B" side="bottom">
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        void appActions.openNativeDialog('browser', {
                          query: librarySearchQuery,
                          status: filterStatus,
                          tag: filterTag,
                          deckId: filterDeckId,
                          flag: filterFlag,
                        })
                      }
                      aria-label={t('openNativeBrowserBtn')}
                      className="group inline-flex items-center gap-1 px-1.5 py-0.5 -mx-1.5 rounded-md text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
                    >
                      <span className="whitespace-nowrap">{t('openNativeBrowserBtn')}</span>
                      <svg
                        className="w-3 h-3 opacity-60 group-hover:opacity-100 rtl:-scale-x-100 transition-opacity shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                    </button>
                  </Tooltip>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className={`min-h-9 w-[260px] px-3.5 rounded-xl border flex items-center gap-2 text-[12px] focus-within:border-[var(--brand)] ${cardSurface}`}
            >
              <svg
                className="w-3.5 h-3.5 text-[#8E8E93] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={librarySearchQuery}
                onChange={(e) => appActions.searchLibraryDebounced({ query: e.target.value })}
                placeholder={t('searchLibraryPlaceholder')}
                aria-label={t('searchLibraryPlaceholder')}
                className="w-full min-w-0 bg-transparent focus:outline-none"
              />
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => appActions.setLibrarySelectionMode(!librarySelectionMode)}
              data-guide-anchor="library.multiSelectBtn"
              aria-pressed={librarySelectionMode}
              className={`min-h-9 py-1.5 px-3.5 rounded-xl border text-[12px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2 ${
                librarySelectionMode
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand-border)]'
                  : `hover:border-[var(--brand-border)] ${cardSurface}`
              }`}
            >
              <svg
                className="w-3.5 h-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="m8 12 2.5 2.5L16 9" />
              </svg>
              <span>{librarySelectionMode ? t('multiSelectDone') : t('multiSelectMode')}</span>
            </button>
          </div>
        </header>

        {libraryCustomStudyPickMode && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px] ${
              isDark
                ? 'bg-[var(--brand-soft)]/45 border-[var(--brand-border)] text-[#EAEAF2]'
                : 'bg-[var(--brand-soft)]/60 border-[var(--brand-border)] text-[#1D1D1F]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <svg
                className="w-4 h-4 text-[var(--brand-text)] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <circle cx="12" cy="12" r="4" />
              </svg>
              <span className="leading-snug tabular-nums">
                {selectedCardIds.length > 0
                  ? t('libraryCustomStudyPickBannerSelected', { n: selectedCardIds.length })
                  : t('libraryCustomStudyPickBannerEmpty')}
              </span>
            </div>
            <Tooltip variant="compact" content={t('close')}>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => appActions.dismissLibraryCustomStudyPickMode()}
                className="w-6 h-6 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
              >
                <CloseIcon className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </div>
        )}

        {/* Faceted Filter Pills Bar — Status, Difficulty, 7-Color Flag, Tag, Deck */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Pill 1: Custom Modern StatusSelectDropdown */}
            <div ref={statusDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setStatusDropdownOpen((prev) => !prev);
                  setDiffDropdownOpen(false);
                  setFlagDropdownOpen(false);
                  setTagDropdownOpen(false);
                  setDeckDropdownOpen(false);
                }}
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                  filterStatus !== 'all'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
                    : `border hover:border-[var(--brand-border)] ${cardSurface}`
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    LIBRARY_STATUS_DOT_CLASSES[filterStatus as LibraryStatusFilterKey] ||
                    LIBRARY_STATUS_DOT_CLASSES.all
                  }`}
                />
                <span>
                  {t('statusFilterLabel')} · {statusLabels[filterStatus]}
                </span>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {statusDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-start absolute start-0 top-10 z-40 w-[232px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2 space-y-0.5 ${popoverSurface}`}
                >
                  {hasNonStatusFilter && (
                    <div className="px-2.5 py-1.5 mb-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] flex items-center justify-between gap-2 text-[10.5px]">
                      <span className={`truncate ${subText}`}>
                        {nonStatusScopeParts.join(' · ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          appActions.searchLibraryDebounced({
                            query: '',
                            difficulty: 'all',
                            flag: 'all',
                            tag: 'all',
                            deckId: 'all',
                          });
                        }}
                        className="shrink-0 font-semibold text-[var(--brand-text)] hover:underline cursor-pointer"
                      >
                        {t('resetFilters')}
                      </button>
                    </div>
                  )}
                  {LIBRARY_STATUS_FILTER_KEYS.map((statusKey) => {
                    const isSelected = filterStatus === statusKey;
                    const cnt = statusCountsMap[statusKey] ?? 0;
                    const dotClass = LIBRARY_STATUS_DOT_CLASSES[statusKey];
                    return (
                      <React.Fragment key={statusKey}>
                        <button
                          type="button"
                          onClick={() => {
                            appActions.searchLibraryDebounced({ status: statusKey });
                            setStatusDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                              : isDark
                              ? 'hover:bg-white/5'
                              : 'hover:bg-[#F4F4F6]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                            <span>{statusLabels[statusKey]}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93] tabular-nums">
                              {cnt}
                            </span>
                            {isSelected && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                          </div>
                        </button>
                        {statusKey === 'all' && (
                          <div className="my-1 border-t border-black/5 dark:border-white/5" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pill 2: Custom Modern DifficultySelectDropdown */}
            <div ref={diffDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setDiffDropdownOpen((prev) => !prev);
                  setStatusDropdownOpen(false);
                  setFlagDropdownOpen(false);
                  setTagDropdownOpen(false);
                  setDeckDropdownOpen(false);
                }}
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                  filterDifficulty !== 'all'
                    ? 'bg-[var(--status-warning-soft)] text-[var(--status-warning)] border border-[var(--status-warning)]/35'
                    : `border hover:border-[var(--brand-border)] ${cardSurface}`
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    filterDifficulty === 'high'
                      ? 'bg-[var(--status-danger)]'
                      : filterDifficulty === 'medium'
                      ? 'bg-[var(--status-warning)]'
                      : filterDifficulty === 'low'
                      ? 'bg-[var(--status-success)]'
                      : 'bg-[#8E8E93]'
                  }`}
                />
                <span>
                  {t('diffFilterLabel')} · {difficultyLabels[filterDifficulty]}
                </span>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {diffDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-start absolute start-0 top-10 z-40 w-[190px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2 space-y-0.5 ${popoverSurface}`}
                >
                  {(
                    [
                      { key: 'all', dot: 'bg-[#8E8E93]' },
                      { key: 'high', dot: 'bg-[var(--status-danger)]' },
                      { key: 'medium', dot: 'bg-[var(--status-warning)]' },
                      { key: 'low', dot: 'bg-[var(--status-success)]' },
                    ] as const
                  ).map((opt) => {
                    const isSelected = filterDifficulty === opt.key;
                    const cnt = diffCountsMap[opt.key] ?? 0;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          appActions.searchLibraryDebounced({ difficulty: opt.key });
                          setDiffDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--status-warning-soft)] text-[var(--status-warning)] font-semibold'
                            : isDark
                            ? 'hover:bg-white/5'
                            : 'hover:bg-[#F4F4F6]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                          <span>{difficultyLabels[opt.key]}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">
                            {cnt}
                          </span>
                          {isSelected && <CheckIcon className="w-3.5 h-3.5 text-[var(--status-warning)]" strokeWidth={2.4} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pill 3: 7-Color FlagSelectDropdown */}
            <div ref={flagDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setFlagDropdownOpen((prev) => !prev);
                  setStatusDropdownOpen(false);
                  setDiffDropdownOpen(false);
                  setTagDropdownOpen(false);
                  setDeckDropdownOpen(false);
                }}
                style={
                  activeFlagSpec
                    ? {
                        backgroundColor: activeFlagSpec.bgSoft,
                        borderColor: activeFlagSpec.borderHex,
                        color: activeFlagSpec.hex,
                      }
                    : undefined
                }
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                  activeFlagSpec
                    ? 'border'
                    : filterFlag === 'flagged'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
                    : `border hover:border-[var(--brand-border)] ${cardSurface}`
                }`}
              >
                {activeFlagSpec ? (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: activeFlagSpec.hex }}
                  />
                ) : (
                  <svg className="w-3.5 h-3.5 opacity-70 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                    <line x1="4" y1="22" x2="4" y2="15" />
                  </svg>
                )}
                <span>
                  {t('flagFilterLabel')} ·{' '}
                  {filterFlag === 'all'
                    ? statusLabels.all
                    : filterFlag === 'flagged'
                    ? t('anyFlaggedOption')
                    : activeFlagSpec
                    ? t(`flagShort_${filterFlag}` as any)
                    : statusLabels.all}
                </span>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {flagDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-start absolute start-0 top-10 z-40 w-[225px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2 space-y-0.5 ${popoverSurface}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      appActions.searchLibraryDebounced({ flag: 'all' });
                      setFlagDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                      filterFlag === 'all'
                        ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                        : isDark
                        ? 'hover:bg-white/5'
                        : 'hover:bg-[#F4F4F6]'
                    }`}
                  >
                    <span>{t('filterAll')}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">
                      {flagCountsMap.all}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      appActions.searchLibraryDebounced({ flag: 'flagged' });
                      setFlagDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                      filterFlag === 'flagged'
                        ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                        : isDark
                        ? 'hover:bg-white/5'
                        : 'hover:bg-[#F4F4F6]'
                    }`}
                  >
                    <span>{t('anyFlaggedOption')}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">
                      {flagCountsMap.flagged}
                    </span>
                  </button>

                  <div className="my-1 border-t border-black/5 dark:border-white/5" />

                  {([1, 2, 3, 4, 5, 6, 7] as Array<Exclude<CardFlagColor, 0>>).map((fNum) => {
                    const spec = ANKI_FLAG_PALETTE[fNum];
                    const keyStr = String(fNum) as FlagFilterValue;
                    const isSelected = filterFlag === keyStr;
                    const cnt = flagCountsMap[keyStr] || 0;
                    return (
                      <button
                        key={fNum}
                        type="button"
                        onClick={() => {
                          appActions.searchLibraryDebounced({ flag: keyStr });
                          setFlagDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-black/5 dark:bg-white/10 font-semibold'
                            : isDark
                            ? 'hover:bg-white/5'
                            : 'hover:bg-[#F4F4F6]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: spec.hex }}
                          />
                          <span>{t(`flagLabel_${fNum}` as any)}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">
                          {cnt}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pill 4: Custom Modern TagSelectDropdown (Item #8) */}
            <div ref={tagDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setTagDropdownOpen((prev) => !prev);
                  setStatusDropdownOpen(false);
                  setDiffDropdownOpen(false);
                  setFlagDropdownOpen(false);
                  setDeckDropdownOpen(false);
                }}
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                  filterTag !== 'all'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
                    : `border hover:border-[var(--brand-border)] ${cardSurface}`
                }`}
              >
                <svg className="w-3.5 h-3.5 opacity-70 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                  <path d="M7 7h.01" />
                </svg>
                <span>
                  {t('tagFilterLabel')} ·{' '}
                  {filterTag === 'all' ? statusLabels.all : `#${filterTag}`}
                </span>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {tagDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-start absolute start-0 top-10 z-40 w-[260px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2.5 space-y-2 ${popoverSurface}`}
                >
                  {/* Search filter input inside dropdown */}
                  <div
                    className={`h-8 px-2.5 rounded-xl border flex items-center gap-2 text-[12px] ${
                      isDark
                        ? 'bg-[#121318] border-[#2A2C38]'
                        : 'bg-[#F4F4F6] border-[#E5E5EA]'
                    }`}
                  >
                    <svg
                      className="w-3.5 h-3.5 text-[#8E8E93] shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="text"
                      value={tagSearchInput}
                      onChange={(e) => setTagSearchInput(e.target.value)}
                      placeholder={t('searchPlaceholder')}
                      autoFocus
                      className="w-full bg-transparent focus:outline-none text-[12px]"
                    />
                  </div>

                  {/* Tag Options List */}
                  <div className="max-h-[220px] overflow-y-auto space-y-0.5 pe-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        appActions.searchLibraryDebounced({ tag: 'all' });
                        setTagDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                        filterTag === 'all'
                          ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                          : isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-[#F4F4F6]'
                      }`}
                    >
                      <span>{t('anyTagOption')}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#8E8E93]">
                          {tagAllCount}
                        </span>
                        {filterTag === 'all' && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                      </div>
                    </button>

                    {filteredDropdownTags.length > 0 ? (
                      filteredDropdownTags.map((tagItem) => {
                        const isSelected = filterTag === tagItem;
                        const cnt = tagCountsMap[tagItem] || 0;
                        return (
                          <button
                            key={tagItem}
                            type="button"
                            onClick={() => {
                              appActions.searchLibraryDebounced({ tag: tagItem });
                              setTagDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                                : isDark
                                ? 'hover:bg-white/5'
                                : 'hover:bg-[#F4F4F6]'
                            }`}
                          >
                            <span className="truncate">#{tagItem}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">
                                {cnt}
                              </span>
                              {isSelected && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="py-4 text-center text-[11px] text-[#8E8E93]">
                        {t('emptyLibraryTitle')}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Pill 5: Custom Modern DeckSelectDropdown */}
            <div ref={deckDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setDeckDropdownOpen((prev) => !prev);
                  setStatusDropdownOpen(false);
                  setDiffDropdownOpen(false);
                  setFlagDropdownOpen(false);
                  setTagDropdownOpen(false);
                }}
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-2 cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                  filterDeckId !== 'all'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)]'
                    : `border hover:border-[var(--brand-border)] ${cardSurface}`
                }`}
              >
                <svg className="w-3.5 h-3.5 opacity-70 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                </svg>
                <span>
                  {t('deckFilterLabel')} ·{' '}
                  {filterDeckId === 'all'
                    ? statusLabels.all
                    : activeDeckObj?.name || statusLabels.all}
                </span>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {deckDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-start absolute start-0 top-10 z-40 w-[260px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2.5 space-y-2 ${popoverSurface}`}
                >
                  <div
                    className={`h-8 px-2.5 rounded-xl border flex items-center gap-2 text-[12px] ${
                      isDark
                        ? 'bg-[#121318] border-[#2A2C38]'
                        : 'bg-[#F4F4F6] border-[#E5E5EA]'
                    }`}
                  >
                    <svg
                      className="w-3.5 h-3.5 text-[#8E8E93] shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="text"
                      value={deckSearchInput}
                      onChange={(e) => setDeckSearchInput(e.target.value)}
                      placeholder={t('searchPlaceholder')}
                      autoFocus
                      className="w-full bg-transparent focus:outline-none text-[12px]"
                    />
                  </div>

                  <div className="max-h-[220px] overflow-y-auto space-y-0.5 pe-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        appActions.searchLibraryDebounced({ deckId: 'all' });
                        setDeckDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                        filterDeckId === 'all'
                          ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                          : isDark
                          ? 'hover:bg-white/5'
                          : 'hover:bg-[#F4F4F6]'
                      }`}
                    >
                      <span>{t('allDecksOption')}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {deckAllCount !== undefined && (
                          <span className="text-[11px] text-[#8E8E93]">{deckAllCount}</span>
                        )}
                        {filterDeckId === 'all' && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                      </div>
                    </button>

                    {filteredDropdownDecks.map((d) => {
                      const isSelected = filterDeckId === d.id;
                      const deckCnt = deckCountsMap ? (deckCountsMap[d.id] ?? 0) : d.totalCards;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            appActions.searchLibraryDebounced({ deckId: d.id });
                            setDeckDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                              : isDark
                              ? 'hover:bg-white/5'
                              : 'hover:bg-[#F4F4F6]'
                          }`}
                        >
                          <span className={`truncate ${deckCnt === 0 && !isSelected ? 'opacity-55' : ''}`}>{d.fullName || d.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[10px] text-[#8E8E93]">{deckCnt}</span>
                            {isSelected && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  appActions.resetLibraryFilters();
                  showToast(t('resetFilters'));
                }}
                className="btn-primary !h-auto min-h-8 !py-1 !px-3.5 !rounded-full !text-[12px] focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
              >
                <svg
                  className="w-3 h-3 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                <span>{t('resetFilters')}</span>
              </button>
            )}
          </div>

          {/* 视图属性组（右对齐）：匹配计数 —— 排序。
              排序不参与「缩小结果集」，它是与筛选交叉的另一个维度（不改变"看哪些"，只改变"看什么顺序"），
              所以脱离筛选胶囊组：靠右对齐、以极细竖线与筛选区分隔，并用无边框 Ghost 按钮（筛选是带边框胶囊）
              + 弱化小字标签「排序」/ 强化当前值 的排印差异，让层级关系一眼可读。 */}
          <div className="flex items-center gap-2 ms-auto">
            {hasNarrowingFilter && (
              <span className={`text-[12px] tabular-nums ${subText}`}>
                {t('matchedCountText', { n: totalMatchedCount.toLocaleString() })}
              </span>
            )}
            {hasNarrowingFilter && totalMatchedCount > 0 && selectedCardIds.length === 0 && (
              <button
                type="button"
                onClick={handleOpenCustomStudyFromLibrary}
                className="h-7 px-2.5 rounded-full border border-[var(--brand-border)] bg-[var(--brand-soft)]/65 text-[var(--brand-text)] hover:bg-[var(--brand-soft)] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
              >
                <CustomStudyIcon className="w-3.5 h-3.5" strokeWidth={2.1} />
                <span>{t('customStudyEntryBtn')}</span>
              </button>
            )}

            {/* 竖线只在「匹配计数」存在时出现：此时它分隔的是两段文字；
                计数缺席时单独一条线会退化成一根无处依附的杂线，故隐藏 */}
            {hasNarrowingFilter && (
              <span
                aria-hidden="true"
                className="hidden sm:block w-px h-3.5 bg-[var(--border-subtle)]"
              />
            )}

            <div ref={sortDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setSortDropdownOpen((prev) => !prev);
                  setStatusDropdownOpen(false);
                  setDiffDropdownOpen(false);
                  setFlagDropdownOpen(false);
                  setTagDropdownOpen(false);
                  setDeckDropdownOpen(false);
                }}
                aria-label={`${t('sortFilterLabel')}: ${sortLabels[librarySortBy]}`}
                aria-haspopup="menu"
                aria-expanded={sortDropdownOpen}
                className={`h-8 ps-2 pe-2.5 rounded-lg text-[12px] flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2 ${
                  sortDropdownOpen
                    ? 'bg-[var(--bg-subtle)]'
                    : 'hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <svg
                  className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                    librarySortBy !== DEFAULT_LIBRARY_SORT
                      ? 'text-[var(--brand-text)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m3 16 4 4 4-4" />
                  <path d="M7 20V4" />
                  <path d="m21 8-4-4-4 4" />
                  <path d="M17 4v16" />
                </svg>
                <span
                  className={`font-medium tracking-tight whitespace-nowrap transition-colors ${
                    librarySortBy !== DEFAULT_LIBRARY_SORT
                      ? 'text-[var(--brand-text)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {sortLabels[librarySortBy]}
                </span>
                <svg
                  className="w-2.5 h-2.5 opacity-45 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {sortDropdownOpen && (
                <div
                  className={`animate-flyout-enter flyout-origin-end absolute end-0 top-10 z-40 w-[230px] rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] p-2 space-y-0.5 ${popoverSurface}`}
                >
                  {LIBRARY_SORT_OPTIONS.map((optKey) => {
                    const isSelected = librarySortBy === optKey;
                    return (
                      <button
                        key={optKey}
                        type="button"
                        onClick={() => {
                          appActions.searchLibraryDebounced({ sortBy: optKey });
                          setSortDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                            : isDark
                            ? 'hover:bg-white/5'
                            : 'hover:bg-[#F4F4F6]'
                        }`}
                      >
                        <span>{sortLabels[optKey]}</span>
                        {isSelected && <CheckIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.4} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span aria-hidden="true" className="w-px h-3.5 bg-[var(--border-subtle)]" />

            <div
              role="group"
              aria-label={t('navLibrary')}
              className="h-8 p-0.5 rounded-lg flex items-center gap-0.5 bg-[var(--bg-subtle)]"
            >
              <Tooltip variant="compact" content={t('galleryViewBtn')} side="bottom">
                <button
                  type="button"
                  onClick={() => setAppState({ libraryViewMode: 'gallery' })}
                  className={`w-7 h-7 rounded-[6px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1 ${
                    libraryViewMode === 'gallery'
                      ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  aria-label={t('galleryViewBtn')}
                  aria-pressed={libraryViewMode === 'gallery'}
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                  </svg>
                </button>
              </Tooltip>
              <Tooltip variant="compact" content={t('tableViewBtn')} side="bottom">
                <button
                  type="button"
                  onClick={() => setAppState({ libraryViewMode: 'table' })}
                  className={`w-7 h-7 rounded-[6px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1 ${
                    libraryViewMode === 'table'
                      ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                  aria-label={t('tableViewBtn')}
                  aria-pressed={libraryViewMode === 'table'}
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                  </svg>
                </button>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Multi-Select Mode Action Strip — Select All Visible, Cross-Page Select All Matching & Clear */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {selectionAnnouncement}
        </div>
        {librarySelectionMode && !isSyncPending && visibleCards.length > 0 && (
          <div
            role="region"
            aria-label={t('multiSelectMode')}
            className={`library-selection-bar rounded-xl border px-3.5 py-2 flex items-center justify-between flex-wrap gap-2 text-[12px] ${
              selectedCardIds.length > 0
                ? isDark
                  ? 'bg-[var(--brand-soft)]/35 border-[var(--brand-border)] text-white'
                  : 'bg-[var(--brand-soft)]/45 border-[var(--brand-border)] text-[#1D1D1F]'
                : cardSurface
            }`}
          >
            <div className="flex items-center flex-wrap gap-2.5 min-w-0">
              <Tooltip
                variant="compact"
                content={
                  selectionState.allVisibleSelected
                    ? t('deselectAllCards')
                    : totalMatchedCount > visibleCards.length
                    ? t('selectAllVisibleCards', { n: visibleCards.length.toLocaleString() })
                    : t('selectAllCards')
                }
                shortcut="Cmd+A"
              >
                <label className="library-select-all-toggle inline-flex items-center gap-2 cursor-pointer font-medium select-none">
                  <input
                    ref={selectionBarCheckboxRef}
                    type="checkbox"
                    checked={selectionState.allVisibleSelected}
                    onChange={handleToggleSelectAllVisible}
                    aria-label={
                      selectionState.allVisibleSelected
                        ? t('deselectAllCards')
                        : t('selectAllCards')
                    }
                    className="rounded cursor-pointer w-4 h-4 accent-[var(--brand)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                  />
                  <span className="tabular-nums">
                    {selectionState.allVisibleSelected
                      ? t('deselectAllCards')
                      : totalMatchedCount > visibleCards.length
                      ? t('selectAllVisibleCards', { n: visibleCards.length.toLocaleString() })
                      : `${t('selectAllCards')} (${visibleCards.length.toLocaleString()})`}
                  </span>
                </label>
              </Tooltip>

              {selectedCardIds.length > 0 && (
                <>
                  <span aria-hidden="true" className="opacity-35">·</span>
                  <span
                    className={`tabular-nums ${
                      selectionState.isAllMatchingSelected && totalMatchedCount > visibleCards.length
                        ? 'font-semibold text-[var(--brand-text)]'
                        : subText
                    }`}
                  >
                    {selectionState.isAllMatchingSelected && totalMatchedCount > visibleCards.length
                      ? t('allMatchingSelectedBadge', {
                          total: totalMatchedCount.toLocaleString(),
                        })
                      : t('selectedCountBadge', {
                          n: selectedCardIds.length.toLocaleString(),
                        })}
                  </span>
                </>
              )}

              {selectionState.canSelectAllMatching && (
                <button
                  type="button"
                  disabled={librarySelectingAllMatching}
                  aria-busy={librarySelectingAllMatching}
                  onClick={() => void handleSelectAllMatching()}
                  className="library-select-all-matching-btn"
                >
                  {librarySelectingAllMatching ? (
                    <>
                      <SpinnerIcon className="w-3 h-3 motion-safe:animate-spin" />
                      <span>{t('selectingAllMatchingCards')}</span>
                    </>
                  ) : (
                    <span>
                      {t('selectAllMatchingCards', {
                        total: totalMatchedCount.toLocaleString(),
                      })}
                    </span>
                  )}
                </button>
              )}
            </div>

            {selectedCardIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  appActions.clearCardSelection();
                  setSelectionAnnouncement(t('deselectAllCards'));
                }}
                className="btn-ghost !h-7 !px-2.5 !text-[11.5px] shrink-0"
              >
                {t('clearCardSelectionBtn')}
              </button>
            )}
          </div>
        )}

        {/* Skeleton Loading & Cloud Sync State */}
        {isSyncPending ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4.5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className={`rounded-2xl border p-4.5 h-[190px] flex flex-col justify-between ${cardSurface}`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-20 h-4 rounded-md animate-skeleton-shimmer" />
                    <div className="w-12 h-4 rounded-md animate-skeleton-shimmer" />
                  </div>
                  <div className="w-3/4 h-5 rounded-md animate-skeleton-shimmer mb-2.5" />
                  <div className="w-full h-10 rounded-xl animate-skeleton-shimmer" />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-black/[0.04] dark:border-white/[0.05]">
                  <div className="w-24 h-3.5 rounded animate-skeleton-shimmer" />
                  <div className="w-12 h-6 rounded-lg animate-skeleton-shimmer" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredCards.length === 0 ? (
          <div
            className={`rounded-2xl border p-12 text-center flex flex-col items-center justify-center space-y-3.5 ${cardSurface}`}
          >
            {hasIllustrationPack(accentColor, showIllustrations) ? (
              <SearchEmptyIllustration accentColor={accentColor} isDark={isDark} />
            ) : (
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                  isDark ? 'bg-white/5 text-[#8E8E93]' : 'bg-black/5 text-[#8E8E93]'
                }`}
              >
                <svg
                  className="w-6 h-6 opacity-75"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </div>
            )}
            <div className="text-[16px] font-semibold tracking-tight">
              {t('emptyLibraryTitle')}
            </div>
            <p className={`text-[12px] ${subText} max-w-sm leading-relaxed`}>
              {t('emptyLibrarySub')}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  appActions.resetLibraryFilters();
                }}
                className="btn-primary mt-2 !h-9 !px-4 !text-[12px]"
              >
                <span>{t('resetFilters')}</span>
              </button>
            )}
          </div>
        ) : libraryViewMode === 'gallery' ? (
          <>
            <div className="library-card-grid">
              {visibleCards.map((card, cardIndex) => {
                const isSelected = selectedIdSet.has(card.id);
                const isSuspended = card.suspended || card.status === 'suspended';
                const isBuried = card.buried || card.status === 'buried';
                const cardFlagNum = ((card.flags || 0) & 7) as CardFlagColor;
                const cardFlagSpec = cardFlagNum !== 0 ? ANKI_FLAG_PALETTE[cardFlagNum] : null;
                const topBarColor = getDeckColorByHash(card.deckId || card.deckName);
                const frontPreviewHtml = formatCardPreviewHtml(card.frontHtml || card.front);
                const backPreviewHtml = formatCardPreviewHtml(card.backHtml || card.back);
                const hasBackPreview = backPreviewHtml.trim().length > 0;
                const highlightedFrontHtml =
                  highlightTerms.length > 0
                    ? highlightHtmlSearchTerms(frontPreviewHtml, highlightTerms)
                    : frontPreviewHtml;
                const highlightedBackHtml =
                  highlightTerms.length > 0 && hasBackPreview
                    ? highlightHtmlSearchTerms(backPreviewHtml, highlightTerms)
                    : backPreviewHtml;
                const faceSurface = `rounded-2xl border transition-[background-color,border-color,box-shadow] duration-200 ${
                  isSelected
                    ? 'bg-[var(--brand-surface)] border-[var(--brand)] ring-2 ring-[var(--brand)]/35 shadow-md'
                    : isDark
                    ? 'bg-[#1A1B21] border-[#2A2C36] shadow-[0_1px_3px_rgba(0,0,0,0.02)] group-hover:border-[var(--brand-border)] group-hover:shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
                    : 'bg-white border-[#EAECEF] shadow-[0_1px_3px_rgba(0,0,0,0.02)] group-hover:border-[var(--brand-border)] group-hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)]'
                }`;
                const hasFrontMedia = hasSubstantiveMediaPreview(frontPreviewHtml);
                const masteryColor =
                  card.mastery >= 90
                    ? 'var(--status-success)'
                    : card.mastery >= 60
                    ? 'var(--brand)'
                    : 'var(--status-warning)';
                return (
                  <article
                    key={card.id}
                    onClick={(e) => {
                      if (window.getSelection()?.toString().trim()) return;
                      if (librarySelectionMode || e.metaKey || e.ctrlKey) {
                        appActions.toggleCardSelection(card.id);
                        return;
                      }
                      appActions.openCardEditor(card);
                    }}
                    onMouseLeave={() => setCardMenuId(null)}
                    style={{ animationDelay: `${Math.min(cardIndex % LIBRARY_VISIBLE_STEP, 8) * 24}ms` }}
                    className={`library-card library-card-enter group relative transition-transform duration-200 select-none cursor-pointer ${
                      isSelected ? 'library-card--selected' : ''
                    } ${librarySelectionMode ? 'library-card--no-flip' : ''} ${
                      hasFrontMedia ? 'library-card--media' : ''
                    } motion-safe:hover:-translate-y-0.5`}
                  >
                    <div className="library-card-flip">
                      <div className="library-card-flip-inner">
                        {/* ===== 正面：只放题目 + 到期 / 熟记度 ===== */}
                        <div className={`library-card-face library-card-face-front ${faceSurface}`}>
                          <header className="library-card-header">
                            <div className="library-card-head-left">
                              <Tooltip
                                variant="compact"
                                content={card.fullDeckName || card.deckName}
                                onlyWhenTruncated={!card.fullDeckName || card.fullDeckName === card.deckName}
                                disabled={!librarySelectionMode}
                              >
                                <span className="library-card-deck">
                                  <span
                                    className="library-card-deck-dot"
                                    style={{ backgroundColor: topBarColor }}
                                  />
                                  <span className="truncate">{renderHighlightedText(card.deckName)}</span>
                                </span>
                              </Tooltip>

                              {cardFlagSpec && (
                                <Tooltip
                                  variant="compact"
                                  content={t(`flagLabel_${cardFlagNum}` as any)}
                                  disabled={!librarySelectionMode}
                                >
                                  <span
                                    style={{
                                      backgroundColor: cardFlagSpec.bgSoft,
                                      color: cardFlagSpec.hex,
                                    }}
                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 shrink-0"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: cardFlagSpec.hex }}
                                    />
                                    <span>{t(`flagShort_${cardFlagNum}` as any)}</span>
                                  </span>
                                </Tooltip>
                              )}

                              {isSuspended ? (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--status-danger-soft)] text-[var(--status-danger-text)] shrink-0">
                                  {t('statusSuspended')}
                                </span>
                              ) : isBuried ? (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/5 dark:bg-white/10 text-[var(--text-secondary)] shrink-0">
                                  {t('statusBuried')}
                                </span>
                              ) : card.status === 'new' ? (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] shrink-0">
                                  {t('statusNew')}
                                </span>
                              ) : null}
                              {(card.siblingCount || 1) > 1 && (
                                <Tooltip
                                  variant="compact"
                                  content={t('subCardsCountBadge', { n: card.siblingCount || 1 })}
                                  disabled={!librarySelectionMode}
                                >
                                  <span
                                    tabIndex={0}
                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-text)] shrink-0"
                                  >
                                    ×{card.siblingCount}
                                  </span>
                                </Tooltip>
                              )}
                            </div>

                            {librarySelectionMode ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  appActions.toggleCardSelection(card.id);
                                }}
                                aria-pressed={isSelected}
                                aria-label={card.front}
                                className="-my-1 -me-1 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
                              >
                                <span
                                  className={`w-4.5 h-4.5 rounded-[5px] flex items-center justify-center transition-colors ${
                                    isSelected
                                      ? 'bg-[var(--brand)] text-white shadow-2xs'
                                      : 'border border-[#C7C7CC] dark:border-[#48484A] group-hover:border-[var(--brand)]/60 bg-white/90 dark:bg-[#20202A]/90'
                                  }`}
                                >
                                  {isSelected && (
                                    <svg
                                      className="w-3 h-3"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="3"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <polyline points="20 6 9 17 4 12" />
                                    </svg>
                                  )}
                                </span>
                              </button>
                            ) : (
                              <Tooltip variant="compact" content={t('editCardTitle')} side="top">
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    appActions.openCardEditor(card);
                                  }}
                                  aria-label={t('editCardTitle')}
                                  className="library-card-quick-edit"
                                >
                                  <svg
                                    width="13"
                                    height="13"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                  >
                                    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
                                    <path d="m13.5 6.5 4 4" />
                                  </svg>
                                </button>
                              </Tooltip>
                            )}
                          </header>

                          <div className="library-card-title-wrap">
                            <Tooltip
                              variant="compact"
                              content={card.front}
                              onlyWhenTruncated
                              disabled={!librarySelectionMode || !card.front.trim()}
                            >
                              <h3
                                className="library-card-title text-[#1D1D1F] dark:text-[#F2F3F7] select-text cursor-text"
                                dangerouslySetInnerHTML={{
                                  __html: highlightedFrontHtml,
                                }}
                              />
                            </Tooltip>
                          </div>

                          <footer className="library-card-foot">
                            <div className="library-card-stats">
                              <span
                                className={`library-card-stat ${
                                  card.status === 'due'
                                    ? 'is-due'
                                    : (card.dueRaw ?? 999) <= 7
                                    ? 'is-soon'
                                    : ''
                                }`}
                              >
                                <svg
                                  width="13"
                                  height="13"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  aria-hidden="true"
                                >
                                  <circle cx="12" cy="12" r="9" />
                                  <path d="M12 7v5l3 2" />
                                </svg>
                                <span className="num">{card.dueText}</span>
                              </span>

                              <Tooltip
                                variant="compact"
                                content={`${t('masteryLabel')} ${card.mastery}%`}
                                disabled={!librarySelectionMode}
                              >
                                <span className="library-card-stat">
                                  <svg
                                    className="library-card-ring"
                                    width="13"
                                    height="13"
                                    viewBox="0 0 16 16"
                                    aria-hidden="true"
                                  >
                                    <circle
                                      className="ring-track"
                                      cx="8"
                                      cy="8"
                                      r="6"
                                      fill="none"
                                      strokeWidth="2.4"
                                    />
                                    <circle
                                      cx="8"
                                      cy="8"
                                      r="6"
                                      fill="none"
                                      strokeWidth="2.4"
                                      strokeLinecap="round"
                                      stroke={masteryColor}
                                      strokeDasharray="37.7"
                                      strokeDashoffset={
                                        37.7 *
                                        (1 -
                                          (Number.isFinite(card.mastery)
                                            ? Math.min(100, Math.max(0, card.mastery))
                                            : 0) /
                                            100)
                                      }
                                    />
                                  </svg>
                                  <span className="num">
                                    {Number.isFinite(card.mastery) ? Math.round(card.mastery) : 0}%
                                  </span>
                                </span>
                              </Tooltip>
                            </div>
                          </footer>
                        </div>

                        {/* ===== 背面：答案 + 完整标签 + 操作 ===== */}
                        <div className={`library-card-face library-card-face-back ${faceSurface}`}>
                          <div className="library-card-label">{t('cardBackLabel')}</div>

                          {hasBackPreview ? (
                            <div
                              className="library-card-answer select-text cursor-text"
                              dangerouslySetInnerHTML={{
                                __html: highlightedBackHtml,
                              }}
                            />
                          ) : (
                            <p className="library-card-answer opacity-50 italic select-none">
                              {t('noBackContentPlaceholder')}
                            </p>
                          )}

                          {card.tags.length > 0 && (
                            <div className="library-card-tags">
                              {card.tags.map((tg) => (
                                <Tooltip
                                  key={tg}
                                  variant="compact"
                                  content={`#${tg}`}
                                  onlyWhenTruncated
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      appActions.searchLibraryDebounced({ tag: tg });
                                    }}
                                    className="library-card-tag"
                                  >
                                    #{renderHighlightedText(tg)}
                                  </button>
                                </Tooltip>
                              ))}
                            </div>
                          )}

                          <footer className="library-card-foot library-card-foot-back">
                            <div className="library-card-actions">
                              <Tooltip variant="compact" content={t('editCardTitle')}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    appActions.openCardEditor(card);
                                  }}
                                  aria-label={t('editCardTitle')}
                                  className="library-card-edit-btn"
                                >
                                  <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                  >
                                    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
                                    <path d="m13.5 6.5 4 4" />
                                  </svg>
                                  <span>{t('editBtnShort')}</span>
                                </button>
                              </Tooltip>

                              {(card.siblingCount || 1) > 1 && card.siblingCards && (
                                <Tooltip variant="compact" content={t('subCardsManageTitle')}>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCardMenuId(null);
                                      setSubcardPopoverId((prev) =>
                                        prev === card.id ? null : card.id
                                      );
                                    }}
                                    aria-expanded={subcardPopoverId === card.id}
                                    className="library-card-edit-btn library-subcard-trigger"
                                  >
                                    <span>{t('subCardsCountBadge', { n: card.siblingCount || 1 })}</span>
                                  </button>
                                </Tooltip>
                              )}

                              <Tooltip variant="compact" content={t('moreCardActions')}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubcardPopoverId(null);
                                    setCardMenuDeleteConfirmId(null);
                                    setCardMenuTagDraft('');
                                    setCardMenuId((prev) => (prev === card.id ? null : card.id));
                                  }}
                                  aria-label={t('moreCardActions')}
                                  className="library-card-edit-btn"
                                >
                                  <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="currentColor"
                                    aria-hidden="true"
                                  >
                                    <circle cx="5" cy="12" r="1.6" />
                                    <circle cx="12" cy="12" r="1.6" />
                                    <circle cx="19" cy="12" r="1.6" />
                                  </svg>
                                </button>
                              </Tooltip>
                            </div>
                          </footer>
                        </div>
                      </div>
                    </div>

                    {subcardPopoverId === card.id && card.siblingCards && card.siblingCards.length > 1 && (
                      <div
                        className="library-card-menu !w-[238px] max-w-[92%]"
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <div className="px-2 py-1 text-[10px] font-semibold text-[#8E8E93] flex items-center justify-between">
                          <span>{t('subCardsManageTitle')}</span>
                          <span>×{card.siblingCards.length}</span>
                        </div>
                        <div className="max-h-44 overflow-y-auto space-y-1">
                          {card.siblingCards.map((sib, sIdx) => (
                            <div
                              key={sib.id}
                              className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-[11px] ${
                                isDark ? 'bg-white/[0.04]' : 'bg-[#F5F6F8]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold truncate flex items-center gap-1.5">
                                  <span>
                                    {sib.isCloze
                                      ? t('clozeCardIndexLabel', { n: sIdx + 1 })
                                      : sib.label}
                                  </span>
                                  <span className="text-[10px] font-normal text-[#8E8E93]">
                                    {sib.mastery}%
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#8E8E93] truncate">
                                  {sib.suspended ? t('statusSuspended') : sib.dueText}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  appActions.executeBatchAction(
                                    sib.suspended ? 'unsuspend' : 'suspend',
                                    { applyToNote: false },
                                    [sib.id]
                                  );
                                }}
                                className={`h-6 px-2 rounded-md text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
                                  sib.suspended
                                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                                    : isDark
                                    ? 'bg-white/10 text-[#D1D1D6] hover:bg-white/15'
                                    : 'bg-black/5 text-[#48484A] hover:bg-black/10'
                                }`}
                              >
                                {sib.suspended ? t('subCardResumeBtn') : t('subCardPauseBtn')}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {cardMenuId === card.id && (
                      <div
                        className="library-card-menu"
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={cardMenuTagDraft}
                          onChange={(e) => setCardMenuTagDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && cardMenuTagDraft.trim()) {
                              appActions.executeBatchAction(
                                'addTag',
                                { tag: cardMenuTagDraft.trim() },
                                [card.id]
                              );
                              setCardMenuTagDraft('');
                              setCardMenuId(null);
                            }
                          }}
                          placeholder={t('batchAddTag')}
                          className="library-card-menu-tag-input"
                        />
                        <button
                          type="button"
                          className="library-card-menu-item"
                          onClick={() => {
                            appActions.executeBatchAction(
                              card.suspended ? 'unsuspend' : 'suspend',
                              undefined,
                              [card.id]
                            );
                            setCardMenuId(null);
                          }}
                        >
                          {card.suspended ? t('batchUnsuspend') : t('batchSuspend')}
                        </button>
                        <button
                          type="button"
                          className="library-card-menu-item"
                          onClick={() => {
                            appActions.executeBatchAction(
                              card.buried || card.status === 'buried' ? 'unbury' : 'bury',
                              undefined,
                              [card.id]
                            );
                            setCardMenuId(null);
                          }}
                        >
                          {card.buried || card.status === 'buried'
                            ? t('batchUnbury')
                            : t('batchBury')}
                        </button>
                        <button
                          type="button"
                          className="library-card-menu-item danger"
                          onClick={() => {
                            if (cardMenuDeleteConfirmId === card.id) {
                              appActions.executeBatchAction('delete', undefined, [card.id]);
                              setCardMenuId(null);
                              setCardMenuDeleteConfirmId(null);
                            } else {
                              setCardMenuDeleteConfirmId(card.id);
                            }
                          }}
                        >
                          {cardMenuDeleteConfirmId === card.id
                            ? t('confirm')
                            : t('batchDelete')}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {loadMoreFooter}
          </>
        ) : (
          <>
            <div className={`rounded-2xl border overflow-hidden shadow-xs ${cardSurface}`}>
              <table className="w-full table-fixed text-start border-collapse text-[13px]">
                <thead>
                  <tr
                    className={`border-b text-[11px] ${subText} ${
                      isDark ? 'border-[#2A2C36] bg-white/[0.02]' : 'border-[#EFEFF4] bg-[#FAFAFC]'
                    }`}
                  >
                    {librarySelectionMode && (
                      <th className="py-3 px-4 w-12">
                        <Tooltip
                          variant="compact"
                          content={
                            selectionState.allVisibleSelected
                              ? t('deselectAllCards')
                              : totalMatchedCount > visibleCards.length
                              ? t('selectAllVisibleCards', {
                                  n: visibleCards.length.toLocaleString(),
                                })
                              : t('selectAllCards')
                          }
                          shortcut="Cmd+A"
                        >
                          <label className="inline-flex items-center justify-center min-w-6 min-h-6 cursor-pointer">
                            <input
                              ref={tableHeaderCheckboxRef}
                              type="checkbox"
                              checked={selectionState.allVisibleSelected}
                              onChange={handleToggleSelectAllVisible}
                              aria-label={
                                selectionState.allVisibleSelected
                                  ? t('deselectAllCards')
                                  : t('selectAllCards')
                              }
                              className="rounded cursor-pointer w-4 h-4 accent-[var(--brand)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                            />
                          </label>
                        </Tooltip>
                      </th>
                    )}
                    <th
                      onClick={() =>
                        appActions.searchLibraryDebounced({
                          sortBy: getNextTableSort(librarySortBy, 'front'),
                        })
                      }
                      className="py-3 px-4 cursor-pointer hover:text-[var(--brand-text)] select-none"
                    >
                      {t('cardFrontLabel')}{' '}
                      {librarySortBy === 'front_asc' ? '↑' : ''}
                    </th>
                    <th className="py-3 px-4">{t('cardBackLabel')}</th>
                    <th className="py-3 px-4 w-28">{t('deckLabel')}</th>
                    <th className="py-3 px-4 w-36">{t('tagsLabel')}</th>
                    <th
                      onClick={() =>
                        appActions.searchLibraryDebounced({
                          sortBy: getNextTableSort(librarySortBy, 'stability'),
                        })
                      }
                      className="py-3 px-4 w-20 cursor-pointer hover:text-[var(--brand-text)] select-none"
                    >
                      {t('masteryLabel')}{' '}
                      {librarySortBy === 'stability_asc' ? '↑' : ''}
                    </th>
                    <th
                      onClick={() =>
                        appActions.searchLibraryDebounced({
                          sortBy: getNextTableSort(librarySortBy, 'due'),
                        })
                      }
                      className="py-3 px-4 w-28 cursor-pointer hover:text-[var(--brand-text)] select-none"
                    >
                      {t('statusDue')}{' '}
                      {librarySortBy === 'due_asc'
                        ? '↑'
                        : librarySortBy === 'lapses_desc'
                        ? '↓'
                        : ''}
                    </th>
                    <th className="py-3 px-4 text-end w-20">{t('actionColHeader')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCards.map((card) => {
                    const isSelected = selectedIdSet.has(card.id);
                    const isSuspended = card.suspended || card.status === 'suspended';
                    const isBuried = card.buried || card.status === 'buried';
                    const cardFlagNum = ((card.flags || 0) & 7) as CardFlagColor;
                    const cardFlagSpec = cardFlagNum !== 0 ? ANKI_FLAG_PALETTE[cardFlagNum] : null;
                    const topBarColor = getDeckColorByHash(card.deckId || card.deckName);
                    return (
                      <React.Fragment key={card.id}>
                      <tr
                        onClick={(e) => {
                          if (librarySelectionMode || e.metaKey || e.ctrlKey) {
                            appActions.toggleCardSelection(card.id);
                          } else {
                            appActions.openCardEditor(card);
                          }
                        }}
                        onDoubleClick={() => appActions.openCardEditor(card)}
                        className={`border-b cursor-pointer transition-colors ${
                          isDark ? 'border-[#252730] hover:bg-white/5' : 'border-[#F4F4F8] hover:bg-[#F9F9FC]'
                        } ${isSelected ? 'bg-[var(--brand-soft)]' : ''}`}
                      >
                        {librarySelectionMode && (
                          <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                            <label className="inline-flex items-center justify-center min-w-6 min-h-6 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => appActions.toggleCardSelection(card.id)}
                                aria-label={card.front}
                                className="rounded cursor-pointer w-4 h-4"
                              />
                            </label>
                          </td>
                        )}
                        <td className="py-3 px-4 font-semibold">
                          <div className="flex items-center gap-2 min-w-0">
                            <Tooltip
                              variant="compact"
                              content={card.front}
                              onlyWhenTruncated
                              disabled={!card.front.trim()}
                            >
                              <div
                                tabIndex={0}
                                className="library-table-preview select-text cursor-text flex-1 min-w-0 rounded focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                                dangerouslySetInnerHTML={{
                                  __html: highlightHtmlSearchTerms(
                                    formatCardPreviewHtml(card.frontHtml || card.front, {
                                      singleLine: true,
                                    }),
                                    highlightTerms
                                  ),
                                }}
                              />
                            </Tooltip>
                            {(card.siblingCount || 1) > 1 && card.siblingCards && (
                              <Tooltip variant="compact" content={t('subCardsManageTitle')}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubcardPopoverId((prev) =>
                                      prev === card.id ? null : card.id
                                    );
                                  }}
                                  aria-expanded={subcardPopoverId === card.id}
                                  aria-label={t('subCardsManageTitle')}
                                  className="library-subcard-trigger shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-text)] hover:bg-[var(--brand-soft-strong)] cursor-pointer transition-colors"
                                >
                                  ×{card.siblingCount}
                                </button>
                              </Tooltip>
                            )}
                          </div>
                        </td>
                        <td className={`py-3 px-4 ${subText}`}>
                          <div
                            className="library-table-preview select-text cursor-text"
                            dangerouslySetInnerHTML={{
                              __html: highlightHtmlSearchTerms(
                                formatCardPreviewHtml(card.backHtml || card.back, {
                                  singleLine: true,
                                }),
                                highlightTerms
                              ),
                            }}
                          />
                        </td>
                        <td className="py-3 px-4 text-[12px]">
                          <Tooltip
                            variant="compact"
                            content={card.fullDeckName || card.deckName}
                            onlyWhenTruncated={!card.fullDeckName || card.fullDeckName === card.deckName}
                          >
                            <span
                              tabIndex={0}
                              className="flex items-center gap-1.5 min-w-0 max-w-full rounded focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                            >
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: topBarColor }} />
                              <span className="truncate">{renderHighlightedText(card.deckName)}</span>
                            </span>
                          </Tooltip>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-[var(--brand-text)]">
                          <div className="flex items-center gap-1 flex-wrap">
                            {cardFlagSpec && (
                              <span
                                style={{
                                  backgroundColor: cardFlagSpec.bgSoft,
                                  color: cardFlagSpec.hex,
                                }}
                                className="px-1.5 py-0.5 rounded-md font-semibold flex items-center gap-1"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: cardFlagSpec.hex }}
                                />
                                <span>{t(`flagShort_${cardFlagNum}` as any)}</span>
                              </span>
                            )}
                            {card.tags.slice(0, 2).map((tItem) => (
                              <span key={tItem} className="px-1.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)]">
                                #{renderHighlightedText(tItem)}
                              </span>
                            ))}
                            {card.tags.length > 2 && (
                              <Tooltip
                                variant="compact"
                                content={card.tags.slice(2).map((tItem) => `#${tItem}`).join(', ')}
                              >
                                <span
                                  tabIndex={0}
                                  className="px-1.5 py-0.5 rounded-md bg-black/[0.04] dark:bg-white/[0.07] text-[#6E6E73] dark:text-[#A1A1A6] cursor-default focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
                                >
                                  {t('moreTagsLabel', { n: card.tags.length - 2 })}
                                </span>
                              </Tooltip>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[12px] font-medium">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold ${
                              card.mastery >= 80
                                ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                                : card.mastery >= 50
                                ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                                : card.mastery > 0
                                ? 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]'
                                : 'bg-black/5 dark:bg-white/5 text-[#8E8E93]'
                            }`}
                          >
                            {card.mastery}%
                          </span>
                        </td>
                        <td className={`py-3 px-4 text-[12px] ${subText}`}>
                          <div className="flex items-center gap-1.5">
                            {isSuspended ? (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]">
                                {t('statusSuspended')}
                              </span>
                            ) : isBuried ? (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/5 dark:bg-white/10 text-[var(--text-secondary)]">
                                {t('statusBuried')}
                              </span>
                            ) : (
                              <>
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    card.status === 'due'
                                      ? LIBRARY_STATUS_DOT_CLASSES.due
                                      : card.status === 'new'
                                      ? LIBRARY_STATUS_DOT_CLASSES.new
                                      : card.status === 'completed'
                                      ? LIBRARY_STATUS_DOT_CLASSES.completed
                                      : LIBRARY_STATUS_DOT_CLASSES.review
                                  }`}
                                />
                                <span>{card.dueText}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              appActions.openCardEditor(card);
                            }}
                            aria-label={t('editCardTitle')}
                            className="min-h-6 h-6 px-2 rounded-lg text-[11px] font-medium text-[var(--brand-text)] hover:bg-[var(--brand-soft)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                          >
                            {t('editBtnShort')}
                          </button>
                        </td>
                      </tr>
                      {subcardPopoverId === card.id && card.siblingCards && card.siblingCards.length > 1 && (
                        <tr
                          key={`${card.id}-subcards`}
                          className={`library-subcard-row border-b ${
                            isDark ? 'border-[#252730] bg-white/[0.02]' : 'border-[#F0F0F5] bg-[#FAFAFC]'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <td colSpan={librarySelectionMode ? 8 : 7} className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-semibold text-[#8E8E93] me-1">
                                {t('subCardsManageTitle')}:
                              </span>
                              {card.siblingCards.map((sib, sIdx) => (
                                <div
                                  key={sib.id}
                                  className={`px-2.5 py-1 rounded-lg border flex items-center gap-2 text-[11px] ${
                                    isDark ? 'bg-[#1D1E28] border-[#2E3040]' : 'bg-white border-[#E5E5EA]'
                                  }`}
                                >
                                  <span className="font-semibold">
                                    {sib.isCloze
                                      ? t('clozeCardIndexLabel', { n: sIdx + 1 })
                                      : sib.label}
                                  </span>
                                  <span className="text-[#8E8E93]">
                                    {sib.suspended ? t('statusSuspended') : sib.dueText}
                                  </span>
                                  <span className="text-[#8E8E93] font-mono text-[10px]">
                                    {sib.mastery}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      appActions.executeBatchAction(
                                        sib.suspended ? 'unsuspend' : 'suspend',
                                        { applyToNote: false },
                                        [sib.id]
                                      );
                                    }}
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                      sib.suspended
                                        ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                                        : 'bg-black/5 dark:bg-white/10 text-[#636366] dark:text-[#D1D1D6]'
                                    }`}
                                  >
                                    {sib.suspended ? t('subCardResumeBtn') : t('subCardPauseBtn')}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {loadMoreFooter}
          </>
        )}
      </div>

      {/* Floating Batch Operations Bar */}
      {selectedCardIds.length > 0 && (
        <div className="library-batch-dock">
          {activeBatchModal === 'setFlag' && (
            <div
              className={`pointer-events-auto max-w-full flex-wrap px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-2 ${
                isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
              }`}
            >
              <span className="text-[12px] text-[#8E8E93] me-1">
                {t('flagFilterLabel')}:
              </span>
              {([1, 2, 3, 4, 5, 6, 7] as Array<Exclude<CardFlagColor, 0>>).map((fNum) => {
                const spec = ANKI_FLAG_PALETTE[fNum];
                return (
                  <Tooltip key={fNum} variant="compact" content={t(`flagLabel_${fNum}` as any)}>
                    <button
                      type="button"
                      onClick={() => {
                        appActions.executeBatchAction('setFlag', { flag: fNum });
                        setActiveBatchModal('none');
                      }}
                      aria-label={t(`flagLabel_${fNum}` as any)}
                      style={{
                        backgroundColor: spec.bgSoft,
                        borderColor: spec.borderHex,
                        color: spec.hex,
                      }}
                      className="h-7 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer hover:scale-105 transition-transform focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: spec.hex }} />
                      <span>{t(`flagShort_${fNum}` as any)}</span>
                    </button>
                  </Tooltip>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  appActions.executeBatchAction('setFlag', { flag: 0 });
                  setActiveBatchModal('none');
                }}
                className="h-7 px-2.5 rounded-xl border border-black/10 dark:border-white/10 text-[11px] text-[#8E8E93] hover:text-[var(--status-danger)] cursor-pointer"
              >
                {t('flagNone')}
              </button>
            </div>
          )}

          {activeBatchModal === 'addTag' && (
            <div
              className={`pointer-events-auto max-w-full flex-wrap px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-2.5 ${
                isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
              }`}
            >
              <span className="text-[12px] text-[#8E8E93]">
                {t('batchAddTag')}:
              </span>
              <input
                type="text"
                value={batchTagInput}
                onChange={(e) => setBatchTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmBatchTag();
                  else if (e.key === 'Escape') setActiveBatchModal('none');
                }}
                placeholder={t('tagsLabel')}
                autoFocus
                className="h-8 px-3 rounded-xl border border-[var(--brand)] text-[12px] bg-transparent focus:outline-none"
              />
              <button
                onClick={handleConfirmBatchTag}
                className="btn-primary !h-8 !px-3.5 !text-[12px]"
              >
                {t('confirm')}
              </button>
              <Tooltip variant="compact" content={t('close')} shortcut="Esc">
                <button
                  type="button"
                  aria-label={t('close')}
                  onClick={() => setActiveBatchModal('none')}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                >
                  <CloseIcon className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            </div>
          )}

          {activeBatchModal === 'removeTag' && (
            <div
              className={`pointer-events-auto max-w-full px-4 py-3 rounded-2xl border shadow-xl flex flex-col gap-2 min-w-[340px] ${
                isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-[12px] text-[#8E8E93] shrink-0">
                  {t('batchRemoveTag')}:
                </span>
                <input
                  type="text"
                  value={batchRemoveTagInput}
                  onChange={(e) => setBatchRemoveTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmBatchRemoveTag();
                    else if (e.key === 'Escape') setActiveBatchModal('none');
                  }}
                  placeholder={t('tagsLabel')}
                  autoFocus
                  className="h-8 flex-1 px-3 rounded-xl border border-[var(--brand)] text-[12px] bg-transparent focus:outline-none"
                />
                <button
                  onClick={() => handleConfirmBatchRemoveTag()}
                  className="btn-primary !h-8 !px-3.5 !text-[12px]"
                >
                  {t('confirm')}
                </button>
                <Tooltip variant="compact" content={t('close')} shortcut="Esc">
                  <button
                    type="button"
                    aria-label={t('close')}
                    onClick={() => setActiveBatchModal('none')}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </Tooltip>
              </div>
              {selectedCardTags.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {selectedCardTags.slice(0, 8).map((tg) => (
                    <button
                      key={tg}
                      type="button"
                      onClick={() => handleConfirmBatchRemoveTag(tg)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[var(--status-danger-soft)] text-[var(--status-danger)] hover:opacity-85 cursor-pointer"
                    >
                      <span>#{tg}</span>
                      <CloseIcon className="w-2.5 h-2.5" strokeWidth={2.5} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeBatchModal === 'findReplace' && (
            <div
              className={`pointer-events-auto max-w-full px-4 py-3.5 rounded-2xl border shadow-xl flex flex-col gap-2.5 min-w-[440px] ${
                isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold">
                  {t('batchFindReplace')} ({t('selectedCountBadge', { n: selectedCardIds.length })})
                </span>
                <Tooltip variant="compact" content={t('close')} shortcut="Esc">
                  <button
                    type="button"
                    aria-label={t('close')}
                    onClick={() => setActiveBatchModal('none')}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </Tooltip>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={batchFindText}
                  onChange={(e) => setBatchFindText(e.target.value)}
                  placeholder={t('findTextPlaceholder')}
                  autoFocus
                  className={`h-8 px-3 rounded-xl border text-[12px] bg-transparent focus:outline-none focus:border-[var(--brand)] ${
                    isDark ? 'border-[#323442]' : 'border-[#E5E5EA]'
                  }`}
                />
                <input
                  type="text"
                  value={batchReplaceText}
                  onChange={(e) => setBatchReplaceText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmBatchFindReplace();
                  }}
                  placeholder={t('replaceWithPlaceholder')}
                  className={`h-8 px-3 rounded-xl border text-[12px] bg-transparent focus:outline-none focus:border-[var(--brand)] ${
                    isDark ? 'border-[#323442]' : 'border-[#E5E5EA]'
                  }`}
                />
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <div className="flex items-center gap-3 text-[11px] text-[#8E8E93]">
                  <div className="flex items-center gap-1">
                    {(['all', 'front', 'back'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setBatchFieldScope(sc)}
                        className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                          batchFieldScope === sc
                            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                            : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        {sc === 'all'
                          ? t('scopeAllFields')
                          : sc === 'front'
                          ? t('cardFrontLabel')
                          : t('cardBackLabel')}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchIgnoreCase}
                      onChange={(e) => setBatchIgnoreCase(e.target.checked)}
                      className="rounded cursor-pointer"
                    />
                    <span>{t('ignoreCaseLabel')}</span>
                  </label>
                </div>

                <button
                  onClick={handleConfirmBatchFindReplace}
                  disabled={!batchFindText}
                  className="btn-primary !h-8 !px-4 !text-[12px] disabled:opacity-40"
                >
                  {t('confirm')}
                </button>
              </div>
            </div>
          )}

          {activeBatchModal === 'moveDeck' && (
            <div
              className={`pointer-events-auto max-w-full flex-wrap px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-2.5 ${
                isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
              }`}
            >
              <label
                id="library-batch-deck-label"
                htmlFor="library-batch-deck-select"
                className="text-[12px] text-[#8E8E93] shrink-0"
              >
                {t('batchMoveDeck')}:
              </label>
              <StudioSelect
                id="library-batch-deck-select"
                ariaLabelledBy="library-batch-deck-label"
                size="sm"
                side="top"
                value={batchTargetDeckId}
                options={decks.map((d) => ({
                  value: d.id,
                  label: d.fullName || d.name,
                }))}
                onChange={setBatchTargetDeckId}
                searchable="auto"
                className="min-w-[150px] max-w-[240px]"
              />
              <button
                onClick={handleConfirmBatchMoveDeck}
                className="btn-primary !h-8 !px-3.5 !text-[12px]"
              >
                {t('confirm')}
              </button>
              <Tooltip variant="compact" content={t('close')} shortcut="Esc">
                <button
                  type="button"
                  aria-label={t('close')}
                  onClick={() => setActiveBatchModal('none')}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                >
                  <CloseIcon className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            </div>
          )}

          {activeBatchModal === 'confirmDelete' && (
            <div
              className={`pointer-events-auto max-w-full flex-wrap px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-3 ${
                isDark ? 'bg-[#1E1F28] border-[var(--status-danger)]/40 text-white' : 'bg-white border-[var(--status-danger)]/40 text-[#1D1D1F]'
              }`}
            >
              <span className="text-[12px] text-[var(--status-danger)] font-medium">
                {t('confirmBatchDeletePrompt', { n: selectedCardIds.length })}
              </span>
              <button
                type="button"
                onClick={handleConfirmBatchDelete}
                className="h-8 px-3.5 rounded-xl bg-[var(--status-danger)] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('confirm')}
              </button>
              <button
                type="button"
                onClick={() => setActiveBatchModal('none')}
                className="text-xs text-[#8E8E93] cursor-pointer px-1 whitespace-nowrap shrink-0"
              >
                {t('cancel')}
              </button>
            </div>
          )}

          <div
            ref={batchToolbarRef}
            role="toolbar"
            aria-label={t('selectedCountBadge', { n: selectedCardIds.length })}
            {...({ focusgroup: 'toolbar wrap' } as Record<string, unknown>)}
            className={`library-batch-toolbar rounded-2xl border shadow-[0_12px_36px_rgba(0,0,0,0.12)] ${
              isDark ? 'bg-[#1E1F28] border-[#323442] text-white' : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
            }`}
          >
            <span className="px-2.5 py-1 rounded-lg bg-[var(--brand-soft)] text-[var(--brand-text)] text-[12px] font-semibold tabular-nums whitespace-nowrap shrink-0">
              {t('selectedCountBadge', { n: selectedCardIds.length.toLocaleString() })}
            </span>

            {visibleCards.length > 0 && (
              <button
                type="button"
                data-batch-toolbar-item="true"
                disabled={librarySelectingAllMatching}
                aria-busy={librarySelectingAllMatching}
                onClick={() => {
                  closeBatchMorePopover();
                  if (!selectionState.allVisibleSelected) {
                    handleToggleSelectAllVisible();
                  } else if (selectionState.canSelectAllMatching) {
                    void handleSelectAllMatching();
                  } else {
                    appActions.clearCardSelection();
                    setSelectionAnnouncement(t('deselectAllCards'));
                  }
                }}
                className="library-batch-action font-medium text-[var(--brand-text)] transition-colors tabular-nums"
              >
                {librarySelectingAllMatching
                  ? t('selectingAllMatchingCards')
                  : !selectionState.allVisibleSelected
                  ? t('selectAllCards')
                  : selectionState.canSelectAllMatching
                  ? t('selectAllMatchingCards', { total: totalMatchedCount.toLocaleString() })
                  : t('deselectAllCards')}
              </button>
            )}

            <button
              type="button"
              data-batch-toolbar-item="true"
              onClick={() => {
                closeBatchMorePopover();
                handleOpenCustomStudyFromLibrary();
              }}
              className="h-8 px-3 rounded-xl bg-[var(--brand)] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
            >
              <svg
                className="w-3 h-3 fill-current shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
              <span>{t('customStudyEntryBtn')}</span>
            </button>

            <span role="separator" aria-orientation="vertical" className="library-batch-sep" />

            <div role="group" aria-label={t('navLibrary')} className="library-batch-group">
              {allSelectedBuried ? (
                <button
                  type="button"
                  data-batch-toolbar-item="true"
                  onClick={() => {
                    closeBatchMorePopover();
                    appActions.executeBatchAction('unbury');
                  }}
                  className="library-batch-action font-medium transition-colors"
                >
                  {t('batchUnbury')}
                </button>
              ) : isMixedSuspendSelection ? (
                <>
                  <button
                    type="button"
                    data-batch-toolbar-item="true"
                    onClick={() => {
                      closeBatchMorePopover();
                      appActions.executeBatchAction('unsuspend');
                    }}
                    className="library-batch-action font-medium transition-colors"
                  >
                    {t('batchUnsuspend')}
                  </button>
                  <button
                    type="button"
                    data-batch-toolbar-item="true"
                    onClick={() => {
                      closeBatchMorePopover();
                      appActions.executeBatchAction('suspend');
                    }}
                    className="library-batch-action font-medium transition-colors"
                  >
                    {t('batchSuspend')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-batch-toolbar-item="true"
                  onClick={() => {
                    closeBatchMorePopover();
                    appActions.executeBatchAction(allSelectedSuspended ? 'unsuspend' : 'suspend');
                  }}
                  className="library-batch-action font-medium transition-colors"
                >
                  {allSelectedSuspended ? t('batchUnsuspend') : t('batchSuspend')}
                </button>
              )}

              <button
                type="button"
                data-batch-toolbar-item="true"
                aria-expanded={activeBatchModal === 'setFlag'}
                onClick={() => {
                  closeBatchMorePopover();
                  setActiveBatchModal((prev) => (prev === 'setFlag' ? 'none' : 'setFlag'));
                }}
                className={`library-batch-action font-medium transition-colors ${
                  activeBatchModal === 'setFlag'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                    : ''
                }`}
              >
                {t('flagFilterLabel')}
              </button>

              <button
                type="button"
                data-batch-toolbar-item="true"
                aria-expanded={activeBatchModal === 'addTag'}
                onClick={() => {
                  closeBatchMorePopover();
                  setActiveBatchModal((prev) => (prev === 'addTag' ? 'none' : 'addTag'));
                }}
                className={`library-batch-action font-medium transition-colors ${
                  activeBatchModal === 'addTag'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                    : ''
                }`}
              >
                {t('batchAddTag')}
              </button>

              <button
                type="button"
                data-batch-toolbar-item="true"
                aria-expanded={activeBatchModal === 'moveDeck'}
                onClick={() => {
                  closeBatchMorePopover();
                  setActiveBatchModal((prev) => (prev === 'moveDeck' ? 'none' : 'moveDeck'));
                }}
                className={`library-batch-action font-medium transition-colors ${
                  activeBatchModal === 'moveDeck'
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                    : ''
                }`}
              >
                {t('batchMoveDeck')}
              </button>

              <Tooltip
                variant="compact"
                content={t('moreCardActions')}
                disabled={batchMoreOpen}
              >
                <button
                  ref={batchMoreAnchorRef}
                  type="button"
                  data-batch-toolbar-item="true"
                  popoverTarget={batchMorePopoverId}
                  aria-label={t('moreCardActions')}
                  aria-expanded={batchMoreOpen}
                  style={{ ['anchorName' as string]: '--library-batch-more-anchor' }}
                  className={`library-batch-action px-2 font-medium transition-colors ${
                    batchMoreOpen ||
                    activeBatchModal === 'removeTag' ||
                    activeBatchModal === 'findReplace'
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                      : ''
                  }`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.7" />
                    <circle cx="12" cy="12" r="1.7" />
                    <circle cx="19" cy="12" r="1.7" />
                  </svg>
                </button>
              </Tooltip>

              <button
                type="button"
                data-batch-toolbar-item="true"
                aria-expanded={activeBatchModal === 'confirmDelete'}
                onClick={() => {
                  closeBatchMorePopover();
                  setActiveBatchModal((prev) =>
                    prev === 'confirmDelete' ? 'none' : 'confirmDelete'
                  );
                }}
                className={`library-batch-action library-batch-action--danger font-medium text-[var(--status-danger)] transition-colors ${
                  activeBatchModal === 'confirmDelete'
                    ? 'bg-[var(--status-danger-soft)] font-semibold'
                    : ''
                }`}
              >
                {t('batchDelete')}
              </button>
            </div>

            <span role="separator" aria-orientation="vertical" className="library-batch-sep" />

            <button
              type="button"
              data-batch-toolbar-item="true"
              onClick={() => {
                closeBatchMorePopover();
                setActiveBatchModal('none');
                appActions.clearCardSelection();
              }}
              className="library-batch-action text-[12px] text-[#8E8E93] transition-colors"
            >
              {t('cancel')}
            </button>
          </div>

          <div
            ref={batchMorePopoverRef}
            id={batchMorePopoverId}
            popover="auto"
            className={`library-batch-more-popover min-w-[176px] p-1.5 rounded-2xl border shadow-[0_16px_40px_rgba(0,0,0,0.2)] space-y-0.5 ${popoverSurface}`}
          >
            {!allSelectedBuried && !allSelectedSuspended && (
              <button
                type="button"
                onClick={() => {
                  closeBatchMorePopover();
                  appActions.executeBatchAction('bury');
                }}
                className={`w-full px-3 py-2 rounded-xl text-[12.5px] font-medium text-start whitespace-nowrap cursor-pointer transition-colors ${
                  isDark ? 'hover:bg-white/6' : 'hover:bg-[#F4F4F6]'
                }`}
              >
                {t('batchBury')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                closeBatchMorePopover();
                setActiveBatchModal((prev) => (prev === 'removeTag' ? 'none' : 'removeTag'));
              }}
              className={`w-full px-3 py-2 rounded-xl text-[12.5px] font-medium text-start whitespace-nowrap cursor-pointer transition-colors ${
                activeBatchModal === 'removeTag'
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                  : isDark
                  ? 'hover:bg-white/6'
                  : 'hover:bg-[#F4F4F6]'
              }`}
            >
              {t('batchRemoveTag')}
            </button>
            <button
              type="button"
              onClick={() => {
                closeBatchMorePopover();
                setActiveBatchModal((prev) => (prev === 'findReplace' ? 'none' : 'findReplace'));
              }}
              className={`w-full px-3 py-2 rounded-xl text-[12.5px] font-medium text-start whitespace-nowrap cursor-pointer transition-colors ${
                activeBatchModal === 'findReplace'
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                  : isDark
                  ? 'hover:bg-white/6'
                  : 'hover:bg-[#F4F4F6]'
              }`}
            >
              {t('batchFindReplace')}
            </button>
            <button
              type="button"
              onClick={() => {
                closeBatchMorePopover();
                appActions.executeBatchAction('resetProgress');
              }}
              className={`w-full px-3 py-2 rounded-xl text-[12.5px] font-medium text-start whitespace-nowrap cursor-pointer transition-colors ${
                isDark ? 'hover:bg-white/6' : 'hover:bg-[#F4F4F6]'
              }`}
            >
              {t('batchResetProgress')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
