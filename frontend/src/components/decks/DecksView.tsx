import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DeckItem, DeckLimitScope, DeckOptionsData, isAnkiNativeEnv } from '../../bridge/pycmd';
import { usePresence } from '../../hooks/usePresence';
import { translate } from '../../i18n/translations';
import { appActions, setAppState, useAppStore } from '../../stores/useAppStore';
import { getClosestFromTarget } from '../../utils/domTarget';
import {
  collectDeckSubtreeIds,
  type DropPosition,
  getSiblingDeckIds,
  resolveDropSiblingTarget,
} from '../../utils/deckOrder';
import { getAccentScale, resolveThemeMode } from '../../utils/themeTokens';
import { handleWindowDoubleClick, startWindowDrag } from '../../utils/windowDrag';
import { EmptyStateIllustration } from '../common/ThemeIllustrations';
import { StudioSelect } from '../common/StudioSelect';
import { Tooltip } from '../common/Tooltip';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CustomStudyIcon,
  PlayTriangleIcon,
} from '../common/Icons';

export const DecksView: React.FC = () => {
  const {
    decks,
    collapsedDeckIds,
    deckOrderIds,
    pendingDeckOptionsId,
    theme,
    systemDark,
    accentColor,
    resolvedLang,
    isInitialSyncing,
    syncing,
    syncJustFinished,
    syncRevealCards,
  } = useAppStore();
  const t = (key: any, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);
  const isSyncPending = isInitialSyncing || syncing;

  const [newDeckName, setNewDeckName] = useState('');
  const [parentFullName, setParentFullName] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [renamingDeckId, setRenamingDeckId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingDeckId, setDeletingDeckId] = useState<string | null>(null);
  const [suspendingDeckId, setSuspendingDeckId] = useState<string | null>(null);

  // Deck Options / FSRS Preset Configuration Modal State
  const [editingOptionsDeck, setEditingOptionsDeck] = useState<DeckItem | null>(null);
  const lastOptionsDeckRef = useRef<DeckItem | null>(null);
  if (editingOptionsDeck) {
    lastOptionsDeckRef.current = editingOptionsDeck;
  }
  const optionsModalPresence = usePresence(Boolean(editingOptionsDeck), 120);
  const activeOptionsDeck = editingOptionsDeck || lastOptionsDeckRef.current;
  const [optNewPerDay, setOptNewPerDay] = useState<number>(20);
  const [optRevPerDay, setOptRevPerDay] = useState<number>(200);
  const [optLimitScope, setOptLimitScope] = useState<DeckLimitScope>('deck');
  const [optDesiredRetention, setOptDesiredRetention] = useState<number>(0.9);
  const [optLearningSteps, setOptLearningSteps] = useState<string>('1m 10m');
  const [optRelearningSteps, setOptRelearningSteps] = useState<string>('10m');
  const [optLeechThreshold, setOptLeechThreshold] = useState<number>(8);

  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const isDark = resolvedTheme === 'dark';
  const brandHex = getAccentScale(accentColor, resolvedTheme).brand;

  const cardSurface = isDark
    ? 'bg-[#1A1B21] border-[#2A2C36] text-white'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[#1D1D1F]';

  const subText = 'text-[#8E8E93]';

  // Bug #12 Fix: Check if ANY ancestor deck in the hierarchy (`A`, `A::B`, `A::B::C`) is in `collapsedDeckIds`!
  const visibleDecks = useMemo(
    () =>
      decks.filter((d) => {
        if (!d.isChild) return true;
        const collapsedAncestor = decks.some(
          (ancestor) =>
            collapsedDeckIds.includes(ancestor.id) &&
            d.fullName.startsWith(`${ancestor.fullName}::`)
        );
        return !collapsedAncestor;
      }),
    [decks, collapsedDeckIds]
  );

  // Drag-and-drop reordering state (Pointer Events; avoids HTML5 draggable artifacts in QtWebEngine)
  const tableListRef = useRef<HTMLDivElement | null>(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState('');
  const [dragUi, setDragUi] = useState<{
    draggedId: string;
    subtreeIds: Set<string>;
    active: boolean;
    targetSiblingId: string | null;
    dropPosition: DropPosition | null;
  } | null>(null);

  const dragSessionRef = useRef<{
    draggedId: string;
    subtreeIds: Set<string>;
    startX: number;
    startY: number;
    active: boolean;
    targetSiblingId: string | null;
    dropPosition: DropPosition | null;
  } | null>(null);
  const decksRef = useRef(decks);
  decksRef.current = decks;
  const tRef = useRef(t);
  tRef.current = t;

  const siblingCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const deck of decks) {
      if (!counts.has(deck.id)) {
        const siblings = getSiblingDeckIds(decks, deck.id);
        for (const sid of siblings) {
          counts.set(sid, siblings.length);
        }
      }
    }
    return counts;
  }, [decks]);

  // Visual drop bar row: when dropping `after` an expanded parent, place the line under its last visible descendant.
  const visualDropIndicator = useMemo(() => {
    if (!dragUi?.active || !dragUi.targetSiblingId || !dragUi.dropPosition) return null;
    if (dragUi.dropPosition === 'before') {
      return { rowId: dragUi.targetSiblingId, position: 'before' as DropPosition };
    }
    const subtree = new Set(collectDeckSubtreeIds(visibleDecks, dragUi.targetSiblingId));
    let lastVisibleId = dragUi.targetSiblingId;
    for (const d of visibleDecks) {
      if (subtree.has(d.id)) {
        lastVisibleId = d.id;
      }
    }
    return { rowId: lastVisibleId, position: 'after' as DropPosition };
  }, [dragUi, visibleDecks]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const findHoveredRow = (clientX: number, clientY: number): { id: string; rect: DOMRect } | null => {
      const hitEl = document.elementFromPoint(clientX, clientY);
      const rowEl = getClosestFromTarget(hitEl, '[data-deck-row-id]') as HTMLElement | null;
      if (rowEl) {
        const id = rowEl.getAttribute('data-deck-row-id');
        if (id) return { id, rect: rowEl.getBoundingClientRect() };
      }
      const container = tableListRef.current;
      if (!container) return null;
      const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-deck-row-id]'));
      for (const el of rows) {
        const rect = el.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          const id = el.getAttribute('data-deck-row-id');
          if (id) return { id, rect };
        }
      }
      return null;
    };

    const clearDrag = () => {
      dragSessionRef.current = null;
      setDragUi(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      if (!sess.active) {
        if (Math.hypot(e.clientX - sess.startX, e.clientY - sess.startY) < 4) {
          return;
        }
        sess.active = true;
      }

      const scrollParent = getClosestFromTarget(tableListRef.current, 'main') as HTMLElement | null;
      if (scrollParent) {
        const sRect = scrollParent.getBoundingClientRect();
        if (e.clientY < sRect.top + 48) {
          scrollParent.scrollTop = Math.max(0, scrollParent.scrollTop - 12);
        } else if (e.clientY > sRect.bottom - 48) {
          scrollParent.scrollTop += 12;
        }
      }

      const hovered = findHoveredRow(e.clientX, e.clientY);
      let nextTargetId: string | null = null;
      let nextPos: DropPosition | null = null;
      if (hovered) {
        const rawPos: DropPosition =
          e.clientY < hovered.rect.top + hovered.rect.height / 2 ? 'before' : 'after';
        const resolved = resolveDropSiblingTarget(
          decksRef.current,
          sess.draggedId,
          hovered.id,
          rawPos
        );
        if (resolved) {
          nextTargetId = resolved.targetSiblingId;
          nextPos = resolved.position;
        }
      }

      sess.targetSiblingId = nextTargetId;
      sess.dropPosition = nextPos;
      setDragUi({
        draggedId: sess.draggedId,
        subtreeIds: sess.subtreeIds,
        active: true,
        targetSiblingId: nextTargetId,
        dropPosition: nextPos,
      });
    };

    const handlePointerUp = async () => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      const { active, draggedId, targetSiblingId, dropPosition } = sess;
      clearDrag();
      if (active && targetSiblingId && dropPosition) {
        const ok = await appActions.reorderDecks(draggedId, targetSiblingId, dropPosition);
        if (ok && typeof window !== 'undefined') {
          window.requestAnimationFrame(() => {
            const movedDeck = decksRef.current.find((d) => d.id === draggedId);
            const siblings = getSiblingDeckIds(decksRef.current, draggedId);
            const pos = Math.max(1, siblings.indexOf(draggedId) + 1);
            if (movedDeck) {
              setReorderAnnouncement(tRef.current('deckReorderedSr', { name: movedDeck.name, pos }));
            }
          });
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragSessionRef.current) {
        e.preventDefault();
        e.stopPropagation();
        clearDrag();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', clearDrag);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', clearDrag);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  const handleStartRowDrag = (e: React.PointerEvent<HTMLButtonElement>, deckId: string) => {
    if (e.button !== 0 || isSyncPending) return;
    if (renamingDeckId === deckId || deletingDeckId === deckId) return;
    if ((siblingCountMap.get(deckId) ?? 0) <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    const subtreeIds = new Set(collectDeckSubtreeIds(decks, deckId));
    dragSessionRef.current = {
      draggedId: deckId,
      subtreeIds,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      targetSiblingId: null,
      dropPosition: null,
    };
    setDragUi({
      draggedId: deckId,
      subtreeIds,
      active: false,
      targetSiblingId: null,
      dropPosition: null,
    });
  };

  const handleDragHandleKeyDown = async (
    e: React.KeyboardEvent<HTMLButtonElement>,
    deck: DeckItem
  ) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    const moved = await appActions.moveDeckByStep(deck.id, e.key === 'ArrowUp' ? -1 : 1);
    if (!moved) return;
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const siblings = getSiblingDeckIds(decksRef.current, deck.id);
        const pos = Math.max(1, siblings.indexOf(deck.id) + 1);
        setReorderAnnouncement(tRef.current('deckReorderedSr', { name: deck.name, pos }));
        if (typeof document !== 'undefined') {
          const btn = document.querySelector<HTMLElement>(`[data-deck-drag-handle-id="${deck.id}"]`);
          btn?.focus();
        }
      });
    }
  };

  const handleCreateDeck = () => {
    if (!newDeckName.trim()) return;
    appActions.createDeck(newDeckName.trim(), parentFullName || undefined);
    setNewDeckName('');
    setParentFullName('');
    setShowCreateModal(false);
  };

  const handleOpenDeckOptions = (deck: DeckItem) => {
    const opts: Partial<DeckOptionsData> = deck.options || {};
    setEditingOptionsDeck(deck);
    setOptNewPerDay(opts.newPerDay ?? 20);
    setOptRevPerDay(opts.revPerDay ?? 200);
    setOptLimitScope('deck');
    setOptDesiredRetention(opts.desiredRetention ?? 0.9);
    setOptLearningSteps(opts.learningSteps || '1m 10m');
    setOptRelearningSteps(opts.relearningSteps || '10m');
    setOptLeechThreshold(opts.leechThreshold ?? 8);
  };

  useEffect(() => {
    if (!pendingDeckOptionsId || decks.length === 0) return;
    const match = decks.find((d) => d.id === pendingDeckOptionsId);
    setAppState({ pendingDeckOptionsId: null });
    if (match) {
      handleOpenDeckOptions(match);
    }
  }, [pendingDeckOptionsId, decks]);

  const handleSaveDeckOptions = async () => {
    if (!editingOptionsDeck) return;
    await appActions.saveDeckOptions({
      deckId: editingOptionsDeck.id,
      newPerDay: optNewPerDay,
      revPerDay: optRevPerDay,
      limitScope: optLimitScope,
      desiredRetention: optDesiredRetention,
      learningSteps: optLearningSteps,
      relearningSteps: optRelearningSteps,
      leechThreshold: optLeechThreshold,
    });
    setEditingOptionsDeck(null);
  };

  return (
    <div className="flex-1 h-screen overflow-y-auto px-8 py-6 space-y-6 select-none">
      {/* Header */}
      <header
        onMouseDown={startWindowDrag}
        onDoubleClick={handleWindowDoubleClick}
        className="flex items-center justify-between select-none cursor-default"
      >
        <div>
          <h1 className="text-[22px] font-bold tracking-tight">
            {t('navDecks')}
          </h1>
          {isSyncPending ? (
            <div className="flex items-center gap-2 mt-1">
              <span className="w-2 h-2 rounded-full bg-[var(--status-warning)] motion-safe:animate-ping" />
              <span className="text-[12px] font-medium text-[var(--status-warning)] tracking-tight">
                {syncing ? t('decksSyncingCloud') : t('decksLoadingLocal')}
              </span>
            </div>
          ) : syncJustFinished ? (
            <div className="flex items-center gap-1.5 mt-1 animate-in fade-in duration-300">
              <CheckIcon className="w-3.5 h-3.5 text-[var(--status-success)]" strokeWidth={2.8} />
              <span className="text-[12px] font-semibold text-[var(--status-success)] tracking-tight">
                {t('syncCompleted')}
              </span>
            </div>
          ) : (
            <p className={`text-[13px] ${subText} mt-0.5`}>
              {t('decksTotalCountSub', { n: decks.length })}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => appActions.openSettings('maintenance')}
            className="btn-secondary !h-10 !px-3.5 flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5 opacity-80 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>{t('importExportMaintBtn')}</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => appActions.openCustomStudyModal('mistakes')}
            className="btn-secondary !h-10 !px-4 flex items-center gap-1.5"
          >
            <CustomStudyIcon className="w-3.5 h-3.5 text-[var(--brand-text)]" strokeWidth={2.1} />
            <span>{t('customStudyEntryBtn')}</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setShowCreateModal((prev) => !prev)}
            className="btn-primary !h-10 !px-4"
          >
            <span>{t('newDeckBtn')}</span>
          </button>
        </div>
      </header>

      {/* Create Deck Drawer / Panel */}
      {showCreateModal && (
        <section className={`rounded-2xl border p-5 space-y-4 ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold">
              {t('createDeckModalTitle')}
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              aria-label={t('close')}
              className={`w-7 h-7 rounded-lg flex items-center justify-center ${subText} hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors`}
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-12 gap-3 items-end">
            <div className="col-span-4">
              <label
                id="create-deck-parent-label"
                htmlFor="create-deck-parent-select"
                className={`block text-[11px] ${subText} mb-1.5`}
              >
                {t('parentDeckLabel')}
              </label>
              <StudioSelect
                id="create-deck-parent-select"
                ariaLabelledBy="create-deck-parent-label"
                size="lg"
                value={parentFullName}
                options={[
                  { value: '', label: t('topLevelDeckOption') },
                  ...decks.map((p) => ({ value: p.fullName, label: p.fullName })),
                ]}
                onChange={setParentFullName}
                searchable="auto"
                className="w-full"
              />
            </div>

            <div className="col-span-5">
              <label className={`block text-[11px] ${subText} mb-1.5`}>
                {t('deckNameInputLabel')}
              </label>
              <input
                type="text"
                value={newDeckName}
                onChange={(e) => setNewDeckName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateDeck();
                }}
                placeholder={t('deckNamePlaceholder')}
                autoFocus
                className={`w-full h-10 px-3.5 rounded-xl border text-[13px] focus:outline-none focus:border-[var(--brand)] ${
                  isDark ? 'bg-[#14141A] border-[#2A2C36]' : 'bg-[#F8F8FA] border-[#E5E5EA]'
                }`}
              />
            </div>

            <div className="col-span-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCreateDeck}
                className="btn-primary !h-10 flex-1"
              >
                {t('confirm')}
              </button>
              <button
                onClick={() => setShowCreateModal(false)}
                className="btn-secondary !h-10 !px-4"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Hierarchical Deck Tree Table */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {reorderAnnouncement}
      </div>
      <section className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
        <div
          className={`px-6 py-3.5 border-b text-[11px] font-medium ${subText} grid grid-cols-12 items-center ${
            isDark ? 'border-[#2A2C36] bg-[#15161C]' : 'border-[#EFEFF4] bg-[#FAFAFC]'
          }`}
        >
          <div className="col-span-4 flex items-center gap-2 min-w-0">
            <span>{t('deckTableColHierarchy')}</span>
            {deckOrderIds.length > 0 && !isSyncPending && (
              <button
                type="button"
                onClick={() => void appActions.resetDeckOrder()}
                className="deck-reset-order-btn"
              >
                {t('deckResetOrderBtn')}
              </button>
            )}
          </div>
          <div className="col-span-2">{t('deckTableColDueNew')}</div>
          <div className="col-span-2">{t('deckTableColLimitsFsrs')}</div>
          <div className="col-span-4 text-end">
            {t('deckTableColActions')}
          </div>
        </div>

        <div
          ref={tableListRef}
          className={`divide-y divide-[#EFEFF4] dark:divide-[#2A2C36] ${
            dragUi?.active ? 'deck-table-dragging' : ''
          }`}
        >
          {isSyncPending ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="px-6 py-4 grid grid-cols-12 items-center">
                <div className="col-span-4 flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-lg animate-skeleton-shimmer" />
                  <div className="w-32 h-4 rounded animate-skeleton-shimmer" />
                </div>
                <div className="col-span-2">
                  <div className="w-16 h-3.5 rounded animate-skeleton-shimmer" />
                </div>
                <div className="col-span-2">
                  <div className="w-20 h-3.5 rounded animate-skeleton-shimmer" />
                </div>
                <div className="col-span-4 flex justify-end">
                  <div className="w-16 h-7 rounded-lg animate-skeleton-shimmer" />
                </div>
              </div>
            ))
          ) : (
            visibleDecks.map((deck, idx) => {
              const hasChildren =
                deck.childrenCount > 0 ||
                decks.some((c) => c.parentId === deck.id || c.fullName.startsWith(`${deck.fullName}::`));
              const isCollapsed = collapsedDeckIds.includes(deck.id);
              const isRenaming = renamingDeckId === deck.id;
              const isConfirmingDelete = deletingDeckId === deck.id;
              const isConfirmingSuspend = suspendingDeckId === deck.id;
              const activeCardsCount =
                typeof deck.activeCards === 'number' ? deck.activeCards : deck.totalCards;
              const suspendedCardsCount = Math.max(0, deck.totalCards - activeCardsCount);
              const isAllSuspended = deck.totalCards > 0 && suspendedCardsCount >= deck.totalCards;
              const isPartiallySuspended = suspendedCardsCount > 0 && activeCardsCount > 0;
              const opts = deck.options;
              const canReorder =
                (siblingCountMap.get(deck.id) ?? 0) > 1 &&
                !isRenaming &&
                !isConfirmingDelete &&
                !isConfirmingSuspend;
              const isDraggedSubtree = Boolean(dragUi?.active && dragUi.subtreeIds.has(deck.id));
              const isDropBefore = Boolean(
                visualDropIndicator?.rowId === deck.id && visualDropIndicator.position === 'before'
              );
              const isDropAfter = Boolean(
                visualDropIndicator?.rowId === deck.id && visualDropIndicator.position === 'after'
              );

              return (
                <div
                  key={deck.id}
                  data-deck-row-id={deck.id}
                  className={`group relative px-6 py-4 grid grid-cols-12 items-center transition-colors ${
                    isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-[#F9F9FC]'
                  } ${syncRevealCards ? 'animate-sync-reveal delay-stagger-1' : ''} ${
                    isDraggedSubtree ? 'deck-row-dragging' : ''
                  } ${isDropBefore ? 'deck-drop-before' : ''} ${isDropAfter ? 'deck-drop-after' : ''}`}
                >
                  {/* Deck Name + Multi-Level Tree Indentation */}
                  <div
                    className="col-span-4 flex items-center gap-2 min-w-0 pe-2"
                    style={{ paddingInlineStart: `${deck.depth * 22}px` }}
                  >
                    {canReorder ? (
                      <Tooltip content={t('deckDragReorderTooltip')} side="top">
                        <button
                          type="button"
                          data-deck-drag-handle-id={deck.id}
                          aria-label={`${deck.name} · ${t('deckDragReorderTooltip')}`}
                          onPointerDown={(e) => handleStartRowDrag(e, deck.id)}
                          onKeyDown={(e) => void handleDragHandleKeyDown(e, deck)}
                          className="deck-drag-handle"
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 12 12"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <circle cx="4" cy="2.5" r="1" />
                            <circle cx="8" cy="2.5" r="1" />
                            <circle cx="4" cy="6" r="1" />
                            <circle cx="8" cy="6" r="1" />
                            <circle cx="4" cy="9.5" r="1" />
                            <circle cx="8" cy="9.5" r="1" />
                          </svg>
                        </button>
                      </Tooltip>
                    ) : (
                      <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                    )}
                    {hasChildren ? (
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => appActions.toggleDeckCollapse(deck.id)}
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs cursor-pointer shrink-0 ${
                          isDark ? 'bg-[#262630] text-white' : 'bg-[#F2F2F7] text-[#3A3A3C]'
                        }`}
                      >
                        <ChevronRightIcon
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${
                            isCollapsed ? 'rtl:rotate-180' : 'rotate-90'
                          }`}
                          strokeWidth={2.3}
                        />
                      </button>
                    ) : (
                      <span className="w-6 text-center text-[#8E8E93] text-xs shrink-0">
                        {deck.isChild ? '└' : '●'}
                      </span>
                    )}

                    {isRenaming ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              appActions.renameDeck(deck.id, renameValue);
                              setRenamingDeckId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingDeckId(null);
                            }
                          }}
                          autoFocus
                          className="h-8 px-2.5 rounded-lg border border-[var(--brand)] text-[13px] bg-transparent focus:outline-none flex-1"
                        />
                        <button
                          onClick={() => {
                            appActions.renameDeck(deck.id, renameValue);
                            setRenamingDeckId(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--brand)] text-white text-[11px] cursor-pointer"
                        >
                          {t('saveNickname')}
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] flex items-center gap-2 truncate">
                          <Tooltip variant="compact" content={deck.name} onlyWhenTruncated>
                            <span className="truncate">{deck.name}</span>
                          </Tooltip>
                          {deck.isChild && (
                            <span className="px-2 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10px] font-medium shrink-0">
                              {t('subdeckBadge')}
                            </span>
                          )}
                          {isAllSuspended && (
                            <span className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[var(--text-secondary)] text-[10px] font-medium shrink-0">
                              {t('statusSuspended')}
                            </span>
                          )}
                        </div>
                        <div className={`text-[11px] ${subText} truncate`}>
                          {deck.totalCards} {t('cardsUnit')} · {t('masteryLabel')} {deck.mastery}%
                          {isPartiallySuspended
                            ? ` · ${t('deckSuspendedCountMeta', { n: suspendedCardsCount })}`
                            : ''}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Due / New Pills */}
                  <div className="col-span-2 flex items-center gap-1.5 text-[12px]">
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] font-medium">
                      {t('dueReviewPill', { n: deck.dueReview })}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--status-warning-soft)] text-[var(--status-warning)] font-medium">
                      {t('dueNewPill', { n: deck.dueNew })}
                    </span>
                  </div>

                  {/* Daily Limits & FSRS Retention Summary Pill */}
                  <div className="col-span-2 pe-3">
                    <Tooltip variant="compact" content={t('deckOptionsTitle')}>
                      <button
                        type="button"
                        onClick={() => handleOpenDeckOptions(deck)}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isDark
                            ? 'bg-[#14151C] border-[#2A2C36] hover:border-[var(--brand-border)] text-[#C8C8D2]'
                            : 'bg-[#F8F8FA] border-[#E5E5EA] hover:border-[var(--brand-border)] text-[#4A4A52]'
                        }`}
                      >
                        <span className="font-mono font-semibold text-[var(--brand-text)]">
                          {opts ? `${opts.newPerDay}/${opts.revPerDay}` : '20/200'}
                        </span>
                        <span className="opacity-40">·</span>
                        <span>
                          FSRS {opts ? `${Math.round(opts.desiredRetention * 100)}%` : '90%'}
                        </span>
                      </button>
                    </Tooltip>
                  </div>

                  {/* Actions */}
                  <div className="col-span-4 flex items-center justify-end gap-1.5">
                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5 animate-in fade-in duration-150">
                        <button
                          type="button"
                          onClick={() => {
                            appActions.deleteDeck(deck.id);
                            setDeletingDeckId(null);
                          }}
                          className="btn-primary !bg-[var(--status-danger)] !h-8 !px-3 !text-[12px]"
                        >
                          {t('confirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingDeckId(null)}
                          className="btn-secondary !h-8 !px-2.5 !text-[12px]"
                        >
                          {t('cancel')}
                        </button>
                      </div>
                    ) : isConfirmingSuspend ? (
                      <div className="flex items-center gap-1.5 flex-wrap justify-end animate-in fade-in duration-150">
                        {(isAllSuspended || isPartiallySuspended) && (
                          <button
                            type="button"
                            onClick={() => {
                              void appActions.setDeckSuspended(deck.id, false);
                              setSuspendingDeckId(null);
                            }}
                            className="btn-primary !h-8 !px-2.5 !text-[11.5px]"
                          >
                            {t('deckConfirmUnsuspendAll', { n: suspendedCardsCount })}
                          </button>
                        )}
                        {!isAllSuspended && (
                          <button
                            type="button"
                            onClick={() => {
                              void appActions.setDeckSuspended(deck.id, true);
                              setSuspendingDeckId(null);
                            }}
                            className="btn-secondary !h-8 !px-2.5 !text-[11.5px]"
                          >
                            {t('deckConfirmSuspendAll', { n: activeCardsCount })}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSuspendingDeckId(null)}
                          className="btn-ghost !h-8 !px-2 !text-[11.5px]"
                        >
                          {t('cancel')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="deck-row-actions flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
                          {deck.totalCards > 0 && (
                            <Tooltip
                              variant="compact"
                              content={
                                isAllSuspended
                                  ? t('deckActionUnsuspendTooltip')
                                  : isPartiallySuspended
                                  ? t('deckActionSuspendToggleTooltip')
                                  : t('deckActionSuspendTooltip')
                              }
                            >
                              <button
                                type="button"
                                data-guide-anchor={idx === 0 ? 'decks.firstRow.suspend' : undefined}
                                onClick={() => {
                                  setDeletingDeckId(null);
                                  setSuspendingDeckId(deck.id);
                                }}
                                className="btn-ghost !border !border-black/10 dark:!border-white/10 !h-8 !px-2.5 !text-[11px]"
                              >
                                {isAllSuspended
                                  ? t('batchUnsuspend')
                                  : isPartiallySuspended
                                  ? t('deckActionSuspendToggle')
                                  : t('batchSuspend')}
                              </button>
                            </Tooltip>
                          )}
                          <Tooltip variant="compact" content={t('customStudyEntryBtn')}>
                            <button
                              type="button"
                              onClick={() => appActions.openCustomStudyModal('mistakes', deck.id)}
                              className="btn-ghost !border !border-black/10 dark:!border-white/10 !h-8 !px-2.5 !text-[11px]"
                            >
                              {t('deckActionCram')}
                            </button>
                          </Tooltip>
                          <Tooltip variant="compact" content={t('deckOptionsTitle')}>
                            <button
                              type="button"
                              onClick={() => handleOpenDeckOptions(deck)}
                              className="btn-ghost !border !border-black/10 dark:!border-white/10 !h-8 !px-2.5 !text-[11px]"
                            >
                              {t('deckActionOptions')}
                            </button>
                          </Tooltip>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingDeckId(null);
                              setSuspendingDeckId(null);
                              setRenamingDeckId(deck.id);
                              setRenameValue(deck.fullName);
                            }}
                            className="btn-ghost !border !border-black/10 dark:!border-white/10 !h-8 !px-2.5 !text-[11px]"
                          >
                            {t('deckActionRename')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSuspendingDeckId(null);
                              setDeletingDeckId(deck.id);
                            }}
                            className="btn-ghost !text-[var(--status-danger)] hover:!bg-[var(--status-danger-soft)] !h-8 !px-2 !text-[11px]"
                          >
                            {t('batchDelete')}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => appActions.startReview(deck.id)}
                          className="btn-primary !h-8 !px-3.5 !text-[12px]"
                        >
                          <PlayTriangleIcon className="w-2.5 h-2.5" />
                          <span>{t('navStudy')}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {!isSyncPending && visibleDecks.length === 0 && (
            <div className="px-6 py-12 text-center space-y-2">
              <EmptyStateIllustration accentColor={accentColor} isDark={isDark} />
              <div className="text-[14px] font-semibold">{t('noDecksTitle')}</div>
              <p className={`text-[12px] ${subText}`}>{t('noDecksSub')}</p>
            </div>
          )}
        </div>
      </section>

      {/* Deck Options & Core Scheduling Parameters Modal */}
      {optionsModalPresence.mounted && activeOptionsDeck && (() => {
        const activePresetId = activeOptionsDeck.options?.presetId || '1';
        const activePresetName = activeOptionsDeck.options?.presetName || 'Default';
        const fallbackSharedCount = decks.filter(
          (d) => (d.options?.presetId || '1') === activePresetId
        ).length;
        const sharedPresetCount = Math.max(
          activeOptionsDeck.options?.sharedPresetDeckCount ?? fallbackSharedCount,
          1
        );
        const sharedOtherCount = Math.max(0, sharedPresetCount - 1);

        return (
        <div
          data-state={optionsModalPresence.state}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/52 p-4 select-none ui-modal-backdrop"
        >
          <div
            data-state={optionsModalPresence.state}
            role="dialog"
            aria-modal="true"
            aria-label={t('deckOptionsTitle')}
            className={`w-[520px] max-w-full rounded-3xl border shadow-2xl overflow-hidden flex flex-col ui-modal-panel ${cardSurface}`}
          >
            <header
              className={`px-6 py-4 border-b flex items-center justify-between ${
                isDark ? 'border-[#2A2C36]' : 'border-[#EFEFF4]'
              }`}
            >
              <div>
                <h2 className="text-[16px] font-bold tracking-tight">
                  {t('deckOptionsTitle')}
                </h2>
                <p className={`text-[11px] ${subText} mt-0.5`}>
                  {activeOptionsDeck.fullName} · {activePresetName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOptionsDeck(null)}
                aria-label={t('close')}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </header>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto modal-contain-scroll">
              {/* 1. Daily New Cards & Maximum Reviews (Per-Deck Isolated by Default) */}
              <div className="space-y-2.5">
                {sharedOtherCount > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                        {t('deckOptLimitScopeLabel')}
                      </span>
                      <div
                        role="radiogroup"
                        aria-label={t('deckOptLimitScopeLabel')}
                        className="inline-flex items-center p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={optLimitScope === 'deck'}
                          onClick={() => setOptLimitScope('deck')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] ${
                            optLimitScope === 'deck'
                              ? 'bg-[var(--bg-card)] text-[var(--brand-text)] font-semibold shadow-2xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {t('deckOptLimitScopeDeck')}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={optLimitScope === 'preset'}
                          onClick={() => setOptLimitScope('preset')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] ${
                            optLimitScope === 'preset'
                              ? 'bg-[var(--bg-card)] text-[var(--status-warning-text)] font-semibold shadow-2xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {t('deckOptLimitScopePreset', { preset: activePresetName })}
                        </button>
                      </div>
                    </div>
                    <p
                      className={`text-[11px] leading-snug ${
                        optLimitScope === 'preset'
                          ? 'text-[var(--status-warning-text)] font-medium'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {optLimitScope === 'deck'
                        ? t('deckOptLimitScopeDeckHint', {
                            n: sharedOtherCount,
                            preset: activePresetName,
                          })
                        : t('deckOptLimitScopePresetHint', {
                            n: sharedPresetCount,
                            preset: activePresetName,
                          })}
                    </p>
                  </div>
                )}

              <div className="grid grid-cols-2 gap-4">
                <div
                  className={`p-4 rounded-2xl border space-y-2.5 ${
                    isDark ? 'bg-[#14151C] border-[#262834]' : 'bg-[#F8F8FA] border-[#EAECEF]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-semibold">
                      {t('deckOptNewPerDayLabel')}
                    </label>
                    <span className={`text-[11px] ${subText}`}>/ {t('daysUnit')}</span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={optNewPerDay}
                    onChange={(e) => setOptNewPerDay(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    className={`w-full h-9 px-3 rounded-xl border font-mono text-[14px] font-bold focus:outline-none focus:border-[var(--brand)] ${
                      isDark ? 'bg-[#1A1B23] border-[#2E303E]' : 'bg-white border-[#E5E5EA]'
                    }`}
                  />
                  <div className="flex items-center gap-1">
                    {[0, 10, 20, 30, 50].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setOptNewPerDay(v)}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-mono cursor-pointer transition-colors ${
                          optNewPerDay === v
                            ? 'bg-[var(--brand)] text-white font-semibold'
                            : 'bg-black/5 dark:bg-white/5 text-[#8E8E93] hover:text-current'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`p-4 rounded-2xl border space-y-2.5 ${
                    isDark ? 'bg-[#14151C] border-[#262834]' : 'bg-[#F8F8FA] border-[#EAECEF]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-semibold">
                      {t('deckOptRevPerDayLabel')}
                    </label>
                    <span className={`text-[11px] ${subText}`}>/ {t('daysUnit')}</span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={optRevPerDay}
                    onChange={(e) => setOptRevPerDay(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    className={`w-full h-9 px-3 rounded-xl border font-mono text-[14px] font-bold focus:outline-none focus:border-[var(--brand)] ${
                      isDark ? 'bg-[#1A1B23] border-[#2E303E]' : 'bg-white border-[#E5E5EA]'
                    }`}
                  />
                  <div className="flex items-center gap-1">
                    {[50, 100, 200, 500, 9999].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setOptRevPerDay(v)}
                        className={`flex-1 py-1 rounded-lg text-[10px] font-mono cursor-pointer transition-colors ${
                          optRevPerDay === v
                            ? 'bg-[var(--brand)] text-white font-semibold'
                            : 'bg-black/5 dark:bg-white/5 text-[#8E8E93] hover:text-current'
                        }`}
                      >
                        {v === 9999 ? '∞' : v}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              </div>

              {/* 2. FSRS Desired Retention Slider */}
              <div
                className={`p-4 rounded-2xl border space-y-3 ${
                  isDark ? 'bg-[#14151C] border-[#262834]' : 'bg-[#F8F8FA] border-[#EAECEF]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12px] font-semibold">
                      {t('deckOptFsrsDesiredRetentionLabel')}
                    </div>
                    <div className={`text-[11px] ${subText} mt-0.5`}>
                      {optDesiredRetention <= 0.85
                        ? t('deckOptRetentionLightSub')
                        : optDesiredRetention >= 0.93
                        ? t('deckOptRetentionHighSub')
                        : t('deckOptRetentionBalancedSub')}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)] font-mono text-[14px] font-bold">
                    {Math.round(optDesiredRetention * 100)}%
                  </span>
                </div>

                <input
                  type="range"
                  min={0.75}
                  max={0.97}
                  step={0.01}
                  value={optDesiredRetention}
                  onChange={(e) => setOptDesiredRetention(parseFloat(e.target.value))}
                  className="w-full accent-[var(--brand)] cursor-pointer"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {[0.85, 0.9, 0.93, 0.95].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOptDesiredRetention(val)}
                      className={`flex-1 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        Math.round(optDesiredRetention * 100) === Math.round(val * 100)
                          ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)] font-semibold'
                          : isDark
                          ? 'bg-[#1A1B23] border-[#2E303E] text-[#8E8E93]'
                          : 'bg-white border-[#E5E5EA] text-[#636366]'
                      }`}
                    >
                      {Math.round(val * 100)}%
                    </button>
                  ))}
                </div>
                {sharedOtherCount > 0 && (
                  <p className="text-[11px] leading-snug text-[var(--text-muted)] pt-0.5">
                    {t('deckOptPresetSharedNote', {
                      preset: activePresetName,
                      n: sharedOtherCount,
                    })}
                  </p>
                )}
              </div>

              {/* 3. Progressive Disclosure: Learning Steps & Leech Threshold */}
              <details
                className={`studio-details rounded-2xl border px-4 py-3 group ${
                  isDark ? 'bg-[#14151C] border-[#262834]' : 'bg-[#F8F8FA] border-[#EAECEF]'
                }`}
              >
                <summary className="text-[12px] font-semibold cursor-pointer flex items-center justify-between list-none">
                  <span>{t('deckOptAdvancedStepsSummary')}</span>
                  <ChevronDownIcon className={`w-3.5 h-3.5 ${subText} studio-details-chevron`} />
                </summary>

                <div className="pt-3.5 mt-3 border-t border-black/5 dark:border-white/5 grid grid-cols-3 gap-3">
                  <div>
                    <label className={`block text-[11px] ${subText} mb-1`}>
                      {t('deckOptLearningStepsLabel')}
                    </label>
                    <input
                      type="text"
                      value={optLearningSteps}
                      onChange={(e) => setOptLearningSteps(e.target.value)}
                      placeholder="1m 10m"
                      className={`w-full h-8 px-2.5 rounded-xl border font-mono text-[12px] focus:outline-none focus:border-[var(--brand)] ${
                        isDark ? 'bg-[#1A1B23] border-[#2E303E]' : 'bg-white border-[#E5E5EA]'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] ${subText} mb-1`}>
                      {t('deckOptRelearningStepsLabel')}
                    </label>
                    <input
                      type="text"
                      value={optRelearningSteps}
                      onChange={(e) => setOptRelearningSteps(e.target.value)}
                      placeholder="10m"
                      className={`w-full h-8 px-2.5 rounded-xl border font-mono text-[12px] focus:outline-none focus:border-[var(--brand)] ${
                        isDark ? 'bg-[#1A1B23] border-[#2E303E]' : 'bg-white border-[#E5E5EA]'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-[11px] ${subText} mb-1`}>
                      {t('deckOptLeechThresholdLabel')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={optLeechThreshold}
                      onChange={(e) =>
                        setOptLeechThreshold(Math.max(1, parseInt(e.target.value || '8', 10)))
                      }
                      className={`w-full h-8 px-2.5 rounded-xl border font-mono text-[12px] focus:outline-none focus:border-[var(--brand)] ${
                        isDark ? 'bg-[#1A1B23] border-[#2E303E]' : 'bg-white border-[#E5E5EA]'
                      }`}
                    />
                  </div>
                </div>
              </details>
            </div>

            <footer
              className={`px-6 py-4 border-t flex items-center justify-between gap-2.5 ${
                isDark ? 'border-[#2A2C36] bg-[#14151C]/60' : 'border-[#EFEFF4] bg-[#FAFAFC]'
              }`}
            >
              {isAnkiNativeEnv() ? (
                <Tooltip variant="compact" content={t('openNativeDeckOptionsTip')} side="top">
                  <button
                    type="button"
                    onClick={() => {
                      const targetDeckId = activeOptionsDeck.id;
                      setEditingOptionsDeck(null);
                      void appActions.openNativeDialog('deck_options', { deckId: targetDeckId });
                    }}
                    className="group h-8 px-2 -ms-2 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
                  >
                    <span className="whitespace-nowrap">{t('openNativeDeckOptionsBtn')}</span>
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
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingOptionsDeck(null)}
                  className="btn-secondary !h-9 !px-4 !text-[12px]"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveDeckOptions}
                  className="btn-primary !h-9 !px-5 !text-[12px]"
                >
                  {t('saveNickname')}
                </button>
              </div>
            </footer>
          </div>
        </div>
        );
      })()}
    </div>
  );
};
