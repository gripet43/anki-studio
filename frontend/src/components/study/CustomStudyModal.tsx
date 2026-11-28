import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ANKI_FLAG_PALETTE,
  callAnki,
  CardFlagColor,
  CustomStudyBreakdown,
  CustomStudyParams,
  isAnkiNativeEnv,
} from '../../bridge/pycmd';
import { usePresence } from '../../hooks/usePresence';
import { StudioSelect } from '../common/StudioSelect';
import { Tooltip } from '../common/Tooltip';
import { ChevronDownIcon, CloseIcon } from '../common/Icons';
import { translate } from '../../i18n/translations';
import { appActions, useAppStore, useAppStoreSelector } from '../../stores/useAppStore';
import { expandSelectedLibraryCardIds } from '../../utils/libraryCustomStudy';
import { resolveThemeMode } from '../../utils/themeTokens';

export const CustomStudyModal: React.FC = () => {
  const customStudyModalOpen = useAppStoreSelector((s) => s.customStudyModalOpen);
  const presence = usePresence(customStudyModalOpen, 120);
  if (!presence.mounted) return null;
  return <CustomStudyModalContent presenceState={presence.state} />;
};

const CustomStudyModalContent: React.FC<{
  presenceState: 'entering' | 'entered' | 'leaving';
}> = ({ presenceState }) => {
  const {
    customStudyModalOpen,
    customStudyInitialPreset,
    customStudyInitialDeckId,
    customStudyLibraryContext,
    decks,
    libraryAllTags,
    libraryCards,
    selectedCardIds,
    libraryExpandedSelectedCardIds,
    theme,
    systemDark,
    resolvedLang,
  } = useAppStore();

  const previewSwitchId = useId();
  const supportsNativeSwitch =
    typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
  const t = (key: any, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);
  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const isDark = resolvedTheme === 'dark';

  const hasLibraryContext = Boolean(customStudyLibraryContext);
  const initialPresetValue: CustomStudyParams['preset'] =
    hasLibraryContext && customStudyInitialPreset === 'library'
      ? 'library'
      : customStudyInitialPreset === 'library'
      ? 'mistakes'
      : customStudyInitialPreset || 'mistakes';

  const [preset, setPreset] = useState<CustomStudyParams['preset']>(initialPresetValue);
  const [deckId, setDeckId] = useState<string>(customStudyInitialDeckId || 'all');
  const [days, setDays] = useState<number>(
    initialPresetValue === 'ahead' ? 3 : 7
  );
  const [flag, setFlag] = useState<string>(
    initialPresetValue === 'flagged' ? 'flagged' : 'all'
  );
  const [tag, setTag] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<CustomStudyParams['sortOrder']>(
    initialPresetValue === 'library'
      ? 'keep_order'
      : initialPresetValue === 'flagged'
      ? 'ivl_asc'
      : initialPresetValue === 'ahead' || initialPresetValue === 'extra_new'
      ? 'due_asc'
      : 'lapses_desc'
  );
  const [limit, setLimit] = useState<number | 'all'>(
    initialPresetValue === 'library' ? 'all' : 30
  );
  const [isPreviewOnly, setIsPreviewOnly] = useState<boolean>(
    initialPresetValue !== 'extra_new' && initialPresetValue !== 'library'
  );
  const [matchedCount, setMatchedCount] = useState<number | null>(
    initialPresetValue === 'library' && customStudyLibraryContext?.estimatedCount !== undefined
      ? customStudyLibraryContext.estimatedCount
      : null
  );
  const [breakdown, setBreakdown] = useState<CustomStudyBreakdown | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);

  useEffect(() => {
    if (customStudyModalOpen) {
      const nextPreset: CustomStudyParams['preset'] =
        customStudyLibraryContext && customStudyInitialPreset === 'library'
          ? 'library'
          : customStudyInitialPreset === 'library'
          ? 'mistakes'
          : customStudyInitialPreset || 'mistakes';
      setPreset(nextPreset);
      setDeckId(customStudyInitialDeckId || 'all');
      setTag('all');
      setBreakdown(null);
      if (nextPreset === 'library') {
        setFlag('all');
        setSortOrder('keep_order');
        setLimit('all');
        setIsPreviewOnly(false);
        setMatchedCount(customStudyLibraryContext?.estimatedCount ?? null);
      } else if (nextPreset === 'mistakes') {
        setDays(7);
        setSortOrder('lapses_desc');
        setFlag('all');
        setLimit(30);
        setIsPreviewOnly(true);
      } else if (nextPreset === 'flagged') {
        setFlag('flagged');
        setSortOrder('ivl_asc');
        setLimit(30);
        setIsPreviewOnly(true);
      } else if (nextPreset === 'ahead') {
        setDays(3);
        setSortOrder('due_asc');
        setFlag('all');
        setLimit(30);
        setIsPreviewOnly(true);
      } else if (nextPreset === 'extra_new') {
        setSortOrder('due_asc');
        setFlag('all');
        setLimit(30);
        setIsPreviewOnly(false);
      }
    }
  }, [
    customStudyModalOpen,
    customStudyInitialPreset,
    customStudyInitialDeckId,
    customStudyLibraryContext,
  ]);

  // Escape key dismissal (WCAG 2.1.1 Keyboard Accessible)
  useEffect(() => {
    if (!customStudyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        appActions.closeCustomStudyModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customStudyModalOpen]);

  const availableTags = useMemo(() => {
    const s = new Set<string>(libraryAllTags);
    for (const c of libraryCards) {
      for (const tg of c.tags) s.add(tg);
    }
    return Array.from(s);
  }, [libraryAllTags, libraryCards]);

  // Live preview of matched cards count — only re-query when actual filter criteria change
  // (limit, sortOrder, and isPreviewOnly do not affect totalMatched).
  const effectiveDays = preset === 'mistakes' || preset === 'ahead' ? days : 0;
  useEffect(() => {
    if (!customStudyModalOpen) return;
    let cancelled = false;

    const fetchPreview = async () => {
      if (isAnkiNativeEnv()) {
        setPreviewLoading(true);
        try {
          const payload =
            preset === 'library' && customStudyLibraryContext
              ? {
                  preset: 'library',
                  limit: 'all',
                  ...(customStudyLibraryContext.mode === 'selection'
                    ? { cardIds: customStudyLibraryContext.cardIds || [] }
                    : { libraryFilter: customStudyLibraryContext.libraryFilter || {} }),
                }
              : {
                  preset,
                  deckId,
                  days: effectiveDays || 7,
                  flag,
                  tag,
                };
          const res = await callAnki<{
            totalMatched?: number;
            count?: number;
            breakdown?: CustomStudyBreakdown;
          }>('preview_custom_study', payload);
          if (!cancelled && res && typeof res.totalMatched === 'number') {
            setMatchedCount(res.totalMatched);
            setBreakdown(res.breakdown ?? null);
          }
        } catch {
          if (!cancelled) {
            setMatchedCount(null);
            setBreakdown(null);
          }
        } finally {
          if (!cancelled) setPreviewLoading(false);
        }
      } else {
        if (preset === 'library' && customStudyLibraryContext) {
          let source = libraryCards;
          if (
            customStudyLibraryContext.mode === 'selection' &&
            Array.isArray(customStudyLibraryContext.cardIds)
          ) {
            const wanted = new Set(customStudyLibraryContext.cardIds);
            source = libraryCards.filter(
              (c) =>
                wanted.has(c.id) ||
                Boolean(c.siblingCardIds?.some((sid) => wanted.has(sid)))
            );
          }
          const skippedSuspended = source.filter((c) => c.suspended).length;
          const active = source.filter((c) => !c.suspended);
          const localBreakdown: CustomStudyBreakdown = {
            new: active.filter((c) => c.status === 'new').length,
            learning: 0,
            dueReview: active.filter((c) => c.status === 'due').length,
            aheadReview: active.filter((c) => c.status !== 'new' && c.status !== 'due').length,
            skippedSuspended,
          };
          setMatchedCount(active.length);
          setBreakdown(localBreakdown);
          return;
        }
        setBreakdown(null);
        let list = libraryCards.filter((c) => !c.suspended);
        if (deckId !== 'all') list = list.filter((c) => c.deckId === deckId);
        if (flag === 'flagged') list = list.filter((c) => (c.flags || 0) > 0);
        else if (flag !== 'all') list = list.filter((c) => (c.flags || 0) === Number(flag));
        if (tag !== 'all') list = list.filter((c) => c.tags.includes(tag));
        if (preset === 'extra_new') {
          list = list.filter((c) => c.status === 'new');
        } else if (preset === 'mistakes') {
          const lapsed = list.filter(
            (c) => (c.lapses || 0) > 0 || c.difficultyLevel === 'high'
          );
          if (lapsed.length > 0) list = lapsed;
        } else if (preset === 'ahead') {
          list = list.filter((c) => c.status === 'review' || c.status === 'due');
        }
        setMatchedCount(list.length);
      }
    };

    const timer = setTimeout(fetchPreview, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    customStudyModalOpen,
    preset,
    deckId,
    effectiveDays,
    flag,
    tag,
    customStudyLibraryContext,
    libraryCards,
  ]);

  const modalBg = isDark
    ? 'bg-[#181920] border-[#2C2E3A] text-[#F2F3F7]'
    : 'bg-[#FFFFFF] border-[#E5E5EA] text-[#1D1D1F]';

  const cardSurface = isDark
    ? 'bg-[#1F212A] border-[#2E303D]'
    : 'bg-[#F9F9FB] border-[#ECECF2]';

  const controlBg = isDark
    ? 'bg-[#16171F] border-[#2C2E3B] text-[#F2F3F7]'
    : 'bg-white border-[#E4E5EC] text-[#1D1D1F]';

  const subText = 'text-[#6E6E73] dark:text-[#A4A6B4]';

  const presets: Array<{
    id: CustomStudyParams['preset'];
    titleKey: string;
    descKey: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'mistakes',
      titleKey: 'customStudyPresetMistakesTitle',
      descKey: 'customStudyPresetMistakesDesc',
      icon: (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      ),
    },
    {
      id: 'flagged',
      titleKey: 'customStudyPresetFlaggedTitle',
      descKey: 'customStudyPresetFlaggedDesc',
      icon: (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
          <line x1="4" y1="22" x2="4" y2="15" />
        </svg>
      ),
    },
    {
      id: 'ahead',
      titleKey: 'customStudyPresetAheadTitle',
      descKey: 'customStudyPresetAheadDesc',
      icon: (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      ),
    },
    {
      id: 'extra_new',
      titleKey: 'customStudyPresetExtraNewTitle',
      descKey: 'customStudyPresetExtraNewDesc',
      icon: (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      ),
    },
  ];

  const handleSelectPreset = (next: CustomStudyParams['preset']) => {
    setPreset(next);
    if (next === 'library') {
      setFlag('all');
      setSortOrder('keep_order');
      setLimit('all');
      setIsPreviewOnly(false);
    } else if (next === 'mistakes') {
      setDays(7);
      setFlag('all');
      setSortOrder('lapses_desc');
      if (limit === 'all') setLimit(30);
      setIsPreviewOnly(true);
    } else if (next === 'flagged') {
      if (flag === 'all' && tag === 'all') setFlag('flagged');
      setSortOrder('ivl_asc');
      if (limit === 'all') setLimit(30);
      setIsPreviewOnly(true);
    } else if (next === 'ahead') {
      setDays(3);
      setFlag('all');
      setSortOrder('due_asc');
      if (limit === 'all') setLimit(30);
      setIsPreviewOnly(true);
    } else if (next === 'extra_new') {
      setFlag('all');
      setSortOrder('due_asc');
      if (limit === 'all') setLimit(30);
      // Extra new cards are typically studied to advance today's new queue,
      // while still allowing the user to toggle cram preview if desired.
      setIsPreviewOnly(false);
    }
  };

  const handleStart = () => {
    if (preset === 'library' && customStudyLibraryContext) {
      appActions.startCustomStudySession({
        preset: 'library',
        deckId: customStudyLibraryContext.libraryFilter?.deckId || 'all',
        sortOrder: sortOrder || 'keep_order',
        limit,
        isPreviewOnly,
        ...(customStudyLibraryContext.mode === 'selection'
          ? { cardIds: customStudyLibraryContext.cardIds || [] }
          : { libraryFilter: customStudyLibraryContext.libraryFilter || {} }),
      });
      return;
    }
    const numericLimit = limit === 'all' ? 500 : limit;
    appActions.startCustomStudySession({
      preset,
      deckId,
      days,
      flag,
      tag,
      sortOrder: sortOrder === 'keep_order' ? 'due_asc' : sortOrder,
      limit: numericLimit,
      isPreviewOnly,
    });
  };

  const hasSecondaryFilters = flag !== 'all' || tag !== 'all';
  const numericLimitCap = limit === 'all' ? 500 : limit;
  const effectiveDrawCount =
    matchedCount !== null ? Math.min(numericLimitCap, matchedCount) : numericLimitCap;

  const renderFlagSelector = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className={`text-[11.5px] font-medium ${subText}`}>
          {t('customStudyFilterByFlagLabel')}
        </label>
        {flag !== 'all' && (
          <button
            type="button"
            onClick={() => setFlag('all')}
            className="text-[11px] text-[var(--brand-text)] hover:underline cursor-pointer"
          >
            {t('resetFilters')}
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => setFlag('all')}
          className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-[background-color,border-color,color,opacity] ${
            flag === 'all'
              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand)] font-semibold'
              : `${controlBg} opacity-80 hover:opacity-100 hover:border-[var(--brand-border)]`
          }`}
        >
          {t('filterAll')}
        </button>

        <button
          type="button"
          onClick={() => setFlag('flagged')}
          className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-[background-color,border-color,color,opacity] ${
            flag === 'flagged'
              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand)] font-semibold'
              : `${controlBg} opacity-80 hover:opacity-100 hover:border-[var(--brand-border)]`
          }`}
        >
          {t('anyFlaggedOption')}
        </button>

        {([1, 2, 3, 4, 5, 6, 7] as Array<Exclude<CardFlagColor, 0>>).map((fNum) => {
          const meta = ANKI_FLAG_PALETTE[fNum];
          const isSel = flag === String(fNum);
          return (
            <Tooltip key={fNum} variant="compact" content={t(`flagLabel_${fNum}` as any)}>
              <button
                type="button"
                onClick={() => setFlag(isSel ? 'all' : String(fNum))}
              className={`h-7 px-2 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-[background-color,border-color,color,box-shadow,opacity] ${
                isSel
                  ? 'font-semibold shadow-2xs'
                  : `${controlBg} opacity-85 hover:opacity-100`
              }`}
              style={
                isSel
                  ? {
                      backgroundColor: meta.bgSoft,
                      borderColor: meta.hex,
                      color: meta.hex,
                    }
                  : undefined
              }
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: meta.hex }}
              />
              <span>{t(`flagShort_${fNum}` as any)}</span>
            </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );

  const renderTagSelector = () => (
    <div>
      <label
        id="custom-study-tag-label"
        htmlFor="custom-study-tag-select"
        className={`block text-[11.5px] font-medium ${subText} mb-1.5`}
      >
        {t('customStudyFilterByTagLabel')}
      </label>
      <StudioSelect
        id="custom-study-tag-select"
        ariaLabelledBy="custom-study-tag-label"
        size="sm"
        value={tag}
        options={[
          { value: 'all', label: t('anyTagOption') },
          ...availableTags.map((tg) => ({ value: tg, label: `#${tg}` })),
        ]}
        onChange={setTag}
        searchable="auto"
        className="w-full"
      />
    </div>
  );

  return (
    <div
      data-state={presenceState}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 select-none ui-modal-backdrop modal-contain-scroll"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-study-modal-title"
    >
      <div
        data-state={presenceState}
        className={`w-full max-w-[560px] rounded-2xl border shadow-[0_24px_70px_rgba(0,0,0,0.32)] overflow-hidden flex flex-col max-h-[86vh] ui-modal-panel ${modalBg}`}
      >
        {/* Top Header — Clean Studio Title + Global Target Deck Selector */}
        <header className="px-5 py-3.5 border-b border-black/5 dark:border-white/8 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <circle cx="12" cy="12" r="5.5" />
                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
              </svg>
            </div>
            <h2 id="custom-study-modal-title" className="text-[15px] font-bold tracking-tight truncate">
              {t('customStudyModalTitle')}
            </h2>
          </div>

          {/* Global Target Deck Scope (hidden when Library context defines explicit scope) + Close Button */}
          <div className="flex items-center gap-2 shrink-0">
            {preset !== 'library' && (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="custom-study-deck-select"
                  className={`text-[11px] font-medium hidden sm:inline ${subText}`}
                >
                  {t('customStudyTargetDeckLabel')}
                </label>
                <StudioSelect
                  id="custom-study-deck-select"
                  size="sm"
                  align="end"
                  value={deckId}
                  options={[
                    { value: 'all', label: t('allDecksOption') },
                    ...decks.map((d) => ({
                      value: d.id,
                      label: d.fullName || d.name,
                    })),
                  ]}
                  onChange={setDeckId}
                  ariaLabel={t('customStudyTargetDeckLabel')}
                  searchable="auto"
                  className="w-[164px] max-w-[180px] !rounded-lg font-medium"
                  menuClassName="min-w-[200px]"
                />
              </div>
            )}

            <Tooltip variant="compact" content={t('close')} shortcut="Esc" side="bottom">
              <button
                type="button"
                onClick={() => appActions.closeCustomStudyModal()}
                aria-label={t('close')}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-current hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </div>
        </header>

        {/* Scrollable Body — 3-Tier Information Hierarchy */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Tier 1: Contextual Library Scope Card (when opened from Library) + 4 Standard Mode Cards */}
          <div
            role="radiogroup"
            aria-label={t('customStudyModalTitle')}
            className="grid grid-cols-2 gap-2.5"
          >
            {customStudyLibraryContext && (
              <button
                type="button"
                role="radio"
                aria-checked={preset === 'library'}
                onClick={() => handleSelectPreset('library')}
                className={`col-span-2 relative p-3.5 rounded-xl border text-start transition-[background-color,border-color,box-shadow] cursor-pointer flex items-start gap-3 ${
                  preset === 'library'
                    ? 'bg-[var(--brand-soft)]/65 border-[var(--brand)] ring-1 ring-[var(--brand)]/35 shadow-2xs'
                    : `${cardSurface} hover:border-[var(--brand-border)]`
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                    preset === 'library'
                      ? 'bg-[var(--brand-soft-strong)] text-[var(--brand-text)]'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A4A6B4]'
                  }`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="3" />
                    <path d="m8 12 2.5 2.5L16 9" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1 pe-4">
                  <div
                    className={`text-[13px] font-semibold leading-tight ${
                      preset === 'library' ? 'text-[var(--brand-text)]' : ''
                    }`}
                  >
                    {customStudyLibraryContext.mode === 'selection'
                      ? t('customStudyPresetLibrarySelectedTitle')
                      : t('customStudyPresetLibraryFilterTitle')}
                  </div>
                  <div className={`text-[11px] ${subText} mt-1 leading-snug tabular-nums`}>
                    {customStudyLibraryContext.mode === 'selection'
                      ? t('customStudyPresetLibrarySelectedDesc', {
                          notes:
                            customStudyLibraryContext.selectedNoteCount ||
                            customStudyLibraryContext.cardIds?.length ||
                            0,
                          cards: customStudyLibraryContext.cardIds?.length || 0,
                        })
                      : t('customStudyPresetLibraryFilterDesc')}
                  </div>
                </div>
                {preset === 'library' && (
                  <span
                    aria-hidden="true"
                    className="absolute top-3 end-3 w-2 h-2 rounded-full bg-[var(--brand)]"
                  />
                )}
              </button>
            )}

            {presets.map((item) => {
              const active = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectPreset(item.id)}
                  className={`relative p-3.5 rounded-xl border text-start transition-[background-color,border-color,box-shadow] cursor-pointer flex items-start gap-3 ${
                    active
                      ? 'bg-[var(--brand-soft)]/65 border-[var(--brand)] ring-1 ring-[var(--brand)]/35 shadow-2xs'
                      : `${cardSurface} hover:border-[var(--brand-border)]`
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      active
                        ? 'bg-[var(--brand-soft-strong)] text-[var(--brand-text)]'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A4A6B4]'
                    }`}
                  >
                    {item.icon}
                  </div>
                  <div className="min-w-0 flex-1 pe-3">
                    <div
                      className={`text-[13px] font-semibold leading-tight ${
                        active ? 'text-[var(--brand-text)]' : ''
                      }`}
                    >
                      {t(item.titleKey)}
                    </div>
                    <div className={`text-[11px] ${subText} mt-1 leading-snug line-clamp-2`}>
                      {t(item.descKey)}
                    </div>
                  </div>
                  {active && (
                    <span
                      aria-hidden="true"
                      className=" absolute top-3 end-3 w-2 h-2 rounded-full bg-[var(--brand)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Contextual Relay Strip — Bridge from Dashboard/Decks Custom Study Hub to Visual Card Picking in Library */}
          {!customStudyLibraryContext && (
            <button
              type="button"
              onClick={() => {
                if (selectedCardIds.length > 0) {
                  const expandedIds = expandSelectedLibraryCardIds(
                    selectedCardIds,
                    libraryCards,
                    libraryExpandedSelectedCardIds
                  );
                  appActions.openCustomStudyModal(
                    'library',
                    deckId !== 'all' ? deckId : undefined,
                    {
                      mode: 'selection',
                      cardIds: expandedIds,
                      selectedNoteCount: selectedCardIds.length,
                      estimatedCount: expandedIds.length,
                    }
                  );
                } else {
                  appActions.openLibraryForCustomStudy(deckId);
                }
              }}
              className={`group w-full px-3.5 py-2.5 rounded-xl border border-dashed text-start flex items-center justify-between gap-3 cursor-pointer transition-[background-color,border-color] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                isDark
                  ? 'bg-white/[0.02] border-white/[0.14] hover:border-[var(--brand-border)] hover:bg-[var(--brand-soft)]/25'
                  : 'bg-[#FAFAFC] border-[#DCDCE4] hover:border-[var(--brand-border)] hover:bg-[var(--brand-soft)]/35'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[var(--brand-soft)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="16" rx="3" />
                    <path d="m8 12 2.5 2.5L16 9" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold leading-tight">
                    {t('customStudyPickFromLibraryTitle')}
                  </div>
                  <div className={`text-[11px] ${subText} mt-0.5 leading-snug`}>
                    {t('customStudyPickFromLibraryDesc')}
                  </div>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--brand-text)] whitespace-nowrap shrink-0 tabular-nums">
                <span>
                  {selectedCardIds.length > 0
                    ? t('customStudyUseSelectedFromLibraryAction', { n: selectedCardIds.length })
                    : t('customStudyPickFromLibraryAction')}
                </span>
                <svg
                  className="w-3.5 h-3.5 shrink-0 rtl:rotate-180 transition-transform motion-safe:group-hover:translate-x-0.5 rtl:motion-safe:group-hover:-translate-x-0.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </span>
            </button>
          )}

          {/* Tier 2: Mode-Specific Core Parameters + Session Limit & Order */}
          <div className={`rounded-xl border p-4 space-y-4 ${cardSurface}`}>
            {/* Contextual Primary Control per Mode */}
            {(preset === 'mistakes' || preset === 'ahead') && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12px] font-semibold">
                    {preset === 'mistakes'
                      ? t('customStudyMistakeWindowLabel')
                      : t('customStudyAheadDaysLabel')}
                  </label>
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)]">
                    {days} {t('daysUnit')}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {(preset === 'mistakes' ? [1, 3, 7, 14, 30] : [1, 3, 5, 7, 14]).map((dVal) => {
                    const active = days === dVal;
                    return (
                      <button
                        key={dVal}
                        type="button"
                        onClick={() => setDays(dVal)}
                        className={`h-8 rounded-lg border text-[12px] font-medium cursor-pointer transition-[background-color,border-color,color] ${
                          active
                            ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                            : `${controlBg} hover:border-[var(--brand-border)]`
                        }`}
                      >
                        {dVal}d
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {preset === 'flagged' && (
              <div className="space-y-3.5">
                {renderFlagSelector()}
                {renderTagSelector()}
              </div>
            )}

            {preset === 'extra_new' && renderTagSelector()}

            {preset === 'library' && customStudyLibraryContext && (
              <div className="space-y-2.5">
                {customStudyLibraryContext.filterSummaryChips &&
                  customStudyLibraryContext.filterSummaryChips.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {customStudyLibraryContext.filterSummaryChips.map((chip, idx) => (
                        <span
                          key={`${chip}-${idx}`}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-black/[0.045] dark:bg-white/[0.07] text-current"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}

                {breakdown && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums">
                    {breakdown.new > 0 && (
                      <span className="px-2 py-0.5 rounded-md font-medium bg-[var(--brand-soft)] text-[var(--brand-text)]">
                        {t('customStudyBreakdownNew', { n: breakdown.new })}
                      </span>
                    )}
                    {breakdown.learning > 0 && (
                      <span className="px-2 py-0.5 rounded-md font-medium bg-[var(--status-warning-soft)] text-[var(--status-warning)]">
                        {t('customStudyBreakdownLearning', { n: breakdown.learning })}
                      </span>
                    )}
                    {breakdown.dueReview > 0 && (
                      <span className="px-2 py-0.5 rounded-md font-medium bg-[var(--status-success-soft)] text-[var(--status-success)]">
                        {t('customStudyBreakdownDue', { n: breakdown.dueReview })}
                      </span>
                    )}
                    {breakdown.aheadReview > 0 && (
                      <span className="px-2 py-0.5 rounded-md font-medium bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6E73] dark:text-[#A4A6B4]">
                        {t('customStudyBreakdownAhead', { n: breakdown.aheadReview })}
                      </span>
                    )}
                  </div>
                )}

                {breakdown && breakdown.skippedSuspended > 0 && (
                  <p className="text-[11px] text-[var(--status-warning)] tabular-nums leading-snug">
                    {t('customStudySkippedSuspendedHint', { n: breakdown.skippedSuspended })}
                  </p>
                )}
              </div>
            )}

            {/* Unified Session Limit (Segmented Track) & Sort Order Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-black/5 dark:border-white/6">
              {/* Session Card Limit — Segmented Track */}
              <div>
                <label className={`block text-[11.5px] font-medium ${subText} mb-1.5`}>
                  {t('customStudySessionLimitLabel')}
                </label>
                <div
                  className={`grid ${
                    preset === 'library' ? 'grid-cols-5' : 'grid-cols-4'
                  } gap-1 p-0.5 h-8 rounded-xl bg-black/[0.045] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.05]`}
                >
                  {(preset === 'library'
                    ? ([15, 30, 50, 100, 'all'] as Array<number | 'all'>)
                    : ([15, 30, 50, 100] as Array<number | 'all'>)
                  ).map((cnt) => {
                    const active = limit === cnt;
                    return (
                      <button
                        key={String(cnt)}
                        type="button"
                        onClick={() => setLimit(cnt)}
                        className={`rounded-lg text-[11.5px] ${
                          cnt === 'all' ? 'font-medium' : 'font-mono tabular-nums'
                        } transition-[background-color,color,box-shadow] cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#2A2C38] text-[var(--brand-text)] font-semibold shadow-2xs'
                            : `${subText} hover:text-current`
                        }`}
                      >
                        {cnt === 'all' ? t('customStudyLimitAllOption') : cnt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Card Sort Order */}
              <div>
                <label
                  id="custom-study-sort-label"
                  htmlFor="custom-study-sort-select"
                  className={`block text-[11.5px] font-medium ${subText} mb-1.5`}
                >
                  {t('customStudyCardOrderLabel')}
                </label>
                <StudioSelect
                  id="custom-study-sort-select"
                  ariaLabelledBy="custom-study-sort-label"
                  size="sm"
                  value={
                    preset === 'extra_new' &&
                    sortOrder !== 'due_asc' &&
                    sortOrder !== 'random'
                      ? 'due_asc'
                      : preset !== 'library' && sortOrder === 'keep_order'
                      ? 'due_asc'
                      : sortOrder ?? (preset === 'library' ? 'keep_order' : 'due_asc')
                  }
                  options={[
                    ...(preset === 'library'
                      ? [{ value: 'keep_order', label: t('sortKeepOrder') }]
                      : []),
                    ...(preset !== 'extra_new'
                      ? [
                          { value: 'lapses_desc', label: t('sortLapsesDesc') },
                          { value: 'ivl_asc', label: t('sortIvlAsc') },
                        ]
                      : []),
                    { value: 'due_asc', label: t('sortDueAsc') },
                    { value: 'random', label: t('sortRandom') },
                  ]}
                  onChange={(val) =>
                    setSortOrder(val as CustomStudyParams['sortOrder'])
                  }
                  searchable={false}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* Tier 3A: Progressive Disclosure (<details>/<summary>) for Optional Flag/Tag Narrowing when not in 'flagged' or 'library' preset */}
          {preset !== 'flagged' && preset !== 'library' && (
            <details
              open={hasSecondaryFilters || undefined}
              className={`studio-details rounded-xl border px-4 py-2.5 text-[12px] group ${cardSurface}`}
            >
              <summary className="flex items-center justify-between cursor-pointer list-none select-none">
                <div className="flex items-center gap-2 min-w-0">
                  <svg
                    className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                  </svg>
                  <span className={`font-medium ${subText} group-hover:text-current transition-colors truncate`}>
                    {preset === 'extra_new'
                      ? t('customStudyFilterByFlagLabel')
                      : `${t('customStudyFilterByFlagLabel')} / ${t('customStudyFilterByTagLabel')}`}
                  </span>
                  {hasSecondaryFilters && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-text)]">
                      {flag !== 'all' && tag !== 'all' ? '2' : '1'}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[var(--brand-text)] font-medium shrink-0 ms-2 inline-flex items-center gap-1">
                  <span>{t('customizeLabel')}</span>
                  <ChevronDownIcon className="w-3.5 h-3.5 studio-details-chevron" />
                </span>
              </summary>

              <div className="pt-3 mt-2.5 border-t border-black/5 dark:border-white/6 space-y-3">
                {renderFlagSelector()}
                {preset !== 'extra_new' && renderTagSelector()}
              </div>
            </details>
          )}

          {/* Tier 3B: FSRS Schedule Safeguard Switch */}
          <label
            htmlFor={previewSwitchId}
            className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${cardSurface}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                  isPreviewOnly
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    : 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                }`}
              >
                {isPreviewOnly ? (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                ) : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold leading-snug">
                  {t('customStudyCramPreviewTitle')}
                </div>
                <div className={`text-[11px] ${subText} mt-0.5 leading-snug`}>
                  {isPreviewOnly
                    ? t('customStudyCramPreviewOnSub')
                    : t('customStudyCramPreviewOffSub')}
                </div>
              </div>
            </div>

            <input
              id={previewSwitchId}
              type="checkbox"
              checked={isPreviewOnly}
              onChange={(e) => setIsPreviewOnly(e.target.checked)}
              {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              {...(supportsNativeSwitch
                ? {}
                : { role: 'switch', 'aria-checked': isPreviewOnly })}
              data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
              className="anki-switch anki-switch-sm shrink-0"
            />
          </label>
        </div>

        {/* Footer — Live Match Status + Sole Level-1 Solid Primary CTA */}
        <footer className="px-5 py-3.5 border-t border-black/5 dark:border-white/8 bg-black/[0.015] dark:bg-white/[0.015] flex items-center justify-between gap-3 shrink-0">
          <div className="text-[12px] min-w-0 truncate">
            {previewLoading ? (
              <span className={`inline-flex items-center gap-1.5 ${subText}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] motion-safe:animate-pulse" />
                <span>{t('searchingShort')}</span>
              </span>
            ) : matchedCount !== null ? (
              <span
                className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                  matchedCount > 0 ? '' : 'text-[var(--status-warning)]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    matchedCount > 0 ? 'bg-[var(--status-success)]' : 'bg-[var(--status-warning)]'
                  }`}
                />
                <Tooltip
                  variant="compact"
                  content={t('customStudyMatchedSummary', {
                    matched: matchedCount,
                    limit: effectiveDrawCount,
                  })}
                  onlyWhenTruncated
                >
                  <span className="truncate">
                    {t('customStudyMatchedSummary', {
                      matched: matchedCount,
                      limit: effectiveDrawCount,
                    })}
                  </span>
                </Tooltip>
              </span>
            ) : (
              <Tooltip variant="compact" content={t('customStudyModalSub')} onlyWhenTruncated>
                <span className={`truncate ${subText}`}>{t('customStudyModalSub')}</span>
              </Tooltip>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => appActions.closeCustomStudyModal()}
              className="btn-secondary !h-9 !px-4 !text-[12px]"
            >
              {t('cancel')}
            </button>

            <button
              type="button"
              disabled={matchedCount === 0}
              onClick={handleStart}
              className="btn-primary !h-9 !px-5 !text-[12px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <svg className="w-3 h-3 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4" />
              </svg>
              <span>
                {t('customStudyStartSessionBtn')}
                {matchedCount ? ` (${effectiveDrawCount})` : ''}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
