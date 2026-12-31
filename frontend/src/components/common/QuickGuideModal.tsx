import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { usePresence } from '../../hooks/usePresence';
import { formatShortcut, translate } from '../../i18n/translations';
import { appActions, useAppStore } from '../../stores/useAppStore';
import {
  filterQuickGuideItems,
  QUICK_GUIDE_CATEGORIES,
  QUICK_GUIDE_ITEMS,
  type QuickGuideIconId,
  type QuickGuideItem,
} from '../../utils/quickGuide';
import { resolveThemeMode } from '../../utils/themeTokens';
import { CloseIcon } from './Icons';
import {
  BacklogReliefIllustration,
  EmptyStateIllustration,
  OnboardingSlideIllustration,
  SearchEmptyIllustration,
  ThanksHeartIllustration,
  VacationNapIllustration,
  WhatsNewSlideIllustration,
} from './ThemeIllustrations';
import { Tooltip } from './Tooltip';
import { StudioSelect } from './StudioSelect';

const QuickGuideGlyph: React.FC<{ icon: QuickGuideIconId; className?: string }> = ({
  icon,
  className = 'w-4 h-4 shrink-0',
}) => {
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.85',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (icon) {
    case 'scratchpad':
      return (
        <svg aria-hidden="true" {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case 'mcq':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="5" width="6" height="6" rx="1.5" />
          <path d="m4.8 8 1 1 2-2.2" />
          <line x1="12" y1="8" x2="21" y2="8" />
          <rect x="3" y="13.5" width="6" height="6" rx="1.5" />
          <line x1="12" y1="16.5" x2="21" y2="16.5" />
        </svg>
      );
    case 'snooze':
      return (
        <svg aria-hidden="true" {...common}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15.5 14" />
        </svg>
      );
    case 'zen':
      return (
        <svg aria-hidden="true" {...common}>
          <path d="M12 3a9 9 0 1 0 8.2 12.7" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
      );
    case 'editor':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M7 9h10M7 13h6" />
        </svg>
      );
    case 'batch_suspend':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </svg>
      );
    case 'library':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="4" width="7" height="7" rx="1.5" />
          <rect x="14" y="4" width="7" height="7" rx="1.5" />
          <rect x="3" y="13" width="7" height="7" rx="1.5" />
          <rect x="14" y="13" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'search':
      return (
        <svg aria-hidden="true" {...common}>
          <circle cx="11" cy="11" r="7.5" />
          <line x1="21" y1="21" x2="16.4" y2="16.4" />
        </svg>
      );
    case 'quick_add':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <line x1="12" y1="8" x2="12" y2="16" />
          <line x1="8" y1="12" x2="16" y2="12" />
        </svg>
      );
    case 'countdown':
      return (
        <svg aria-hidden="true" {...common}>
          <path d="M5 3h14M5 21h14" />
          <path d="M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4" />
        </svg>
      );
    case 'vacation':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'rescue':
      return (
        <svg aria-hidden="true" {...common}>
          <path d="M12 2 2 7l10 5 10-5-10-5Z" />
          <path d="m2 17 10 5 10-5" />
          <path d="m2 12 10 5 10-5" />
        </svg>
      );
    case 'stats':
      return (
        <svg aria-hidden="true" {...common}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      );
    case 'appearance':
      return (
        <svg aria-hidden="true" {...common}>
          <circle cx="13.5" cy="6.5" r=".75" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".75" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".75" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".75" fill="currentColor" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
        </svg>
      );
    case 'layout':
      return (
        <svg aria-hidden="true" {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <line x1="9" y1="4" x2="9" y2="20" />
        </svg>
      );
    case 'native':
      return (
        <svg aria-hidden="true" {...common}>
          <path d="M15 3h6v6" />
          <path d="M10 14 21 3" />
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </svg>
      );
  }
};

export const QuickGuideModal: React.FC = () => {
  const {
    quickGuideOpen,
    quickGuideInitialTab,
    quickGuideHighlightItemId,
    theme,
    systemDark,
    accentColor,
    resolvedLang,
    envInfo,
    dashboard,
  } = useAppStore();

  const presence = usePresence(quickGuideOpen, 150);
  const panelRef = useDialogFocus({
    open: quickGuideOpen,
    confirmPending: false,
    onDismissConfirm: () => {},
    onClose: () => appActions.closeQuickGuide(),
  });
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const titleId = useId();
  const searchInputId = useId();

  const resolveInitialItemId = (): string => {
    if (quickGuideHighlightItemId) {
      const hit = QUICK_GUIDE_ITEMS.find((i) => i.id === quickGuideHighlightItemId);
      if (hit) return hit.id;
    }
    const firstInCat = QUICK_GUIDE_ITEMS.find((i) => i.category === quickGuideInitialTab);
    return firstInCat ? firstInCat.id : QUICK_GUIDE_ITEMS[0].id;
  };

  const [selectedId, setSelectedId] = useState<string>(resolveInitialItemId);
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    if (quickGuideOpen) {
      setSearchQuery('');
      setSelectedId(resolveInitialItemId());
    }
  }, [quickGuideOpen, quickGuideInitialTab, quickGuideHighlightItemId]);

  const isDark = resolveThemeMode(theme, systemDark) === 'dark';
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const filteredItems = useMemo(
    () => filterQuickGuideItems(searchQuery, (k) => translate(resolvedLang, k)),
    [searchQuery, resolvedLang]
  );

  // Keep selected item valid when filtering
  const activeItem: QuickGuideItem = useMemo(() => {
    const found = filteredItems.find((i) => i.id === selectedId);
    if (found) return found;
    if (filteredItems.length > 0) return filteredItems[0];
    return QUICK_GUIDE_ITEMS.find((i) => i.id === selectedId) || QUICK_GUIDE_ITEMS[0];
  }, [filteredItems, selectedId]);

  const groupedItems = useMemo(() => {
    return QUICK_GUIDE_CATEGORIES.map((cat) => ({
      category: cat,
      items: filteredItems.filter((item) => item.category === cat.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  if (!presence.mounted) return null;

  const flatVisibleIds = filteredItems.map((i) => i.id);
  const handleListKeyDown = (e: React.KeyboardEvent, itemId: string) => {
    const idx = flatVisibleIds.indexOf(itemId);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowDown') nextIdx = (idx + 1) % flatVisibleIds.length;
    else if (e.key === 'ArrowUp') nextIdx = (idx - 1 + flatVisibleIds.length) % flatVisibleIds.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = flatVisibleIds.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const nextId = flatVisibleIds[nextIdx];
      setSelectedId(nextId);
      itemRefs.current[nextId]?.focus();
    }
  };

  const formattedShortcut = activeItem.shortcut
    ? formatShortcut(activeItem.shortcut, envInfo.platform)
    : '';
  const hasDueCards = (dashboard.todayStats?.totalPending ?? 0) > 0;

  const renderIllustrationStage = (item: QuickGuideItem) => {
    const stageBg = isDark
      ? 'bg-[#16171E] border-[#252732]'
      : 'bg-[var(--bg-subtle)]/80 border-[var(--border-subtle)]';

    const spec = item.illustration;
    return (
      <div
        className={`h-[124px] rounded-xl border flex items-center justify-center overflow-hidden relative ${stageBg}`}
      >
        {spec.kind === 'whatsNew' ? (
          <div className="scale-[0.76] origin-center pointer-events-none">
            <WhatsNewSlideIllustration variant={spec.variant} accentColor={accentColor} enabled={true} />
          </div>
        ) : spec.kind === 'onboarding' ? (
          <div className="scale-[0.76] origin-center pointer-events-none">
            <OnboardingSlideIllustration variant={spec.variant} accentColor={accentColor} enabled={true} />
          </div>
        ) : spec.kind === 'vacation' ? (
          <div className="scale-[0.76] origin-center pointer-events-none">
            <VacationNapIllustration accentColor={accentColor} enabled={true} />
          </div>
        ) : spec.kind === 'rescue' ? (
          <div className="scale-[0.86] origin-center pointer-events-none">
            <BacklogReliefIllustration accentColor={accentColor} enabled={true} />
          </div>
        ) : spec.kind === 'search' ? (
          <div className="scale-[0.9] origin-center pointer-events-none">
            <SearchEmptyIllustration accentColor={accentColor} enabled={true} />
          </div>
        ) : spec.kind === 'empty' ? (
          <div className="scale-[1.05] origin-center pointer-events-none">
            <EmptyStateIllustration accentColor={accentColor} enabled={true} />
          </div>
        ) : (
          <div className="scale-[0.86] origin-center pointer-events-none">
            <ThanksHeartIllustration accentColor={accentColor} enabled={true} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-state={presence.state}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 select-none ui-modal-backdrop modal-contain-scroll"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-state={presence.state}
        data-quick-guide-layout="master-detail"
        className={`w-full max-w-[780px] h-[590px] max-h-[86vh] rounded-2xl border overflow-hidden ui-modal-panel flex flex-col ${
          isDark
            ? 'bg-[#1A1B21] border-[#2A2C36] text-[#F2F3F7] shadow-[0_24px_72px_rgba(0,0,0,0.65)]'
            : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[#1D1D1F] shadow-[0_24px_72px_rgba(15,23,42,0.16)]'
        }`}
      >
        {/* Header */}
        <header
          className={`flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0 ${
            isDark ? 'border-[#252730]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
              <svg
                aria-hidden="true"
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9.5" />
                <path d="M9.4 9.5a2.7 2.7 0 0 1 5.1 1c0 1.8-2.5 2.2-2.5 3.6" />
                <circle cx="12" cy="17.3" r="0.65" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <h2 id={titleId} className="text-[14.5px] font-bold tracking-tight text-balance truncate min-w-0">
              {t('quickGuideTitle')}
            </h2>
          </div>

          <Tooltip variant="compact" content={t('close')} shortcut="Esc" side="bottom">
            <button
              type="button"
              onClick={() => appActions.closeQuickGuide()}
              aria-label={t('close')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </Tooltip>
        </header>

        {/* Narrow-viewport compact selector (< 640px) */}
        <div
          className={`sm:hidden px-4 py-2.5 border-b shrink-0 ${
            isDark ? 'border-[#252730] bg-[#16171D]' : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60'
          }`}
        >
          <StudioSelect
            ariaLabel={t('quickGuideTitle')}
            size="md"
            value={activeItem.id}
            onChange={(val) => setSelectedId(val)}
            options={QUICK_GUIDE_ITEMS.map((item) => ({
              value: item.id,
              label: t(item.titleKey),
            }))}
          />
        </div>

        {/* Master-Detail Main Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Master List (244px on sm+) */}
          <aside
            className={`hidden sm:flex w-[244px] shrink-0 flex-col border-e min-h-0 ${
              isDark
                ? 'border-[#252730] bg-[#15161B]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55'
            }`}
          >
            {/* Search Box */}
            <div className="p-3 pb-2 shrink-0">
              <label htmlFor={searchInputId} className="sr-only">
                {t('quickGuideSearchPlaceholder')}
              </label>
              <div
                className={`h-8 px-2.5 rounded-lg border flex items-center gap-2 transition-colors focus-within:border-[var(--brand)] ${
                  isDark
                    ? 'bg-[#1D1E26] border-[#2C2E3A]'
                    : 'bg-white border-[var(--border-subtle)]'
                }`}
              >
                <svg
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="7.5" />
                  <line x1="21" y1="21" x2="16.4" y2="16.4" />
                </svg>
                <input
                  id={searchInputId}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('quickGuideSearchPlaceholder')}
                  className="w-full bg-transparent text-[12px] focus:outline-none placeholder:text-[var(--text-secondary)]/70"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('clearSearchBtn')}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Grouped Feature Navigation */}
            <nav
              role="tablist"
              aria-orientation="vertical"
              aria-label={t('quickGuideTitle')}
              className="flex-1 overflow-y-auto px-2 pb-3 space-y-3"
            >
              {groupedItems.length === 0 ? (
                <p className="px-2.5 py-6 text-center text-[12px] text-[var(--text-secondary)]">
                  {t('quickGuideSearchEmpty')}
                </p>
              ) : (
                groupedItems.map(({ category, items }) => (
                  <div key={category.id} className="space-y-0.5">
                    <div className="px-2.5 pt-1 pb-1 text-[10.5px] font-semibold tracking-wider uppercase text-[var(--text-secondary)]/80">
                      {t(category.labelKey)}
                    </div>
                    {items.map((item) => {
                      const selected = activeItem.id === item.id;
                      const highlighted = quickGuideHighlightItemId === item.id;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[item.id] = el;
                          }}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          data-quick-guide-item={item.id}
                          data-highlighted={highlighted ? 'true' : undefined}
                          onClick={() => setSelectedId(item.id)}
                          onKeyDown={(e) => handleListKeyDown(e, item.id)}
                          className={`w-full relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-start text-[12.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 ${
                            selected
                              ? isDark
                                ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                                : 'bg-white text-[var(--brand-text)] font-semibold shadow-2xs ring-1 ring-[var(--brand-border)]'
                              : isDark
                              ? 'text-[#C8CAD4] hover:bg-white/[0.05] hover:text-white'
                              : 'text-[#3A3A3E] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                          }`}
                        >
                          {selected && (
                            <span
                              aria-hidden="true"
                              className="absolute start-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[var(--brand)]"
                            />
                          )}
                          <span
                            className={`shrink-0 ${
                              selected ? 'text-[var(--brand-text)]' : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            <QuickGuideGlyph icon={item.icon} className="w-3.5 h-3.5 shrink-0" />
                          </span>
                          <span className="truncate">{t(item.titleKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </nav>
          </aside>

          {/* Right Detail Panel */}
          <section
            role="tabpanel"
            data-quick-guide-detail={activeItem.id}
            className="flex-1 min-w-0 flex flex-col overflow-hidden"
          >
            <div key={activeItem.id} className="flex-1 overflow-y-auto p-5 space-y-4 ui-tab-enter">
              {/* Illustration Stage */}
              {renderIllustrationStage(activeItem)}

              {/* Title + Value Proposition + Shortcut */}
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-[16.5px] font-bold tracking-tight text-balance">
                    {t(activeItem.titleKey)}
                  </h3>
                  {formattedShortcut && (
                    <kbd
                      className={`px-2 py-0.5 rounded-md border font-mono text-[11px] font-semibold shrink-0 mt-0.5 ${
                        isDark
                          ? 'border-white/[0.12] bg-white/[0.05] text-[#D1D1D8]'
                          : 'border-black/[0.08] bg-black/[0.03] text-[#55555B]'
                      }`}
                    >
                      {formattedShortcut}
                    </kbd>
                  )}
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] text-pretty m-0">
                  {t(activeItem.descKey)}
                </p>
              </div>

              {/* UI Location Breadcrumb Pill */}
              {activeItem.pathKey && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
                    {t('quickGuidePathLabel')}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11.5px] font-medium ${
                      isDark
                        ? 'bg-[#20222B] border-[#2E303E] text-[#DFDFE8]'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[#2C2C30]'
                    }`}
                  >
                    {t(activeItem.pathKey)}
                  </span>
                </div>
              )}

              {/* Numbered How-To Steps */}
              <div className="space-y-2">
                <div className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  {t('quickGuideStepsHeading')}
                </div>
                <ol className="space-y-2 list-none p-0 m-0">
                  {activeItem.stepKeys.map((stepKey, idx) => (
                    <li
                      key={stepKey}
                      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed ${
                        isDark
                          ? 'bg-[#20222A]/60 border-[#2A2C36]'
                          : 'bg-[var(--bg-subtle)]/45 border-[var(--border-subtle)]/80'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="text-[var(--text-primary)] text-pretty">{t(stepKey)}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Optional Tip Callout */}
              {activeItem.tipKey && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2 text-[12px] leading-relaxed ${
                    isDark
                      ? 'bg-[var(--brand-soft)]/50 border-[var(--brand-border)] text-[#E2E3EC]'
                      : 'bg-[var(--brand-soft)]/60 border-[var(--brand-border)] text-[#2C2C30]'
                  }`}
                >
                  <svg
                    aria-hidden="true"
                    className="w-4 h-4 text-[var(--brand-text)] shrink-0 mt-0.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
                    <path d="M9 18h6M10 22h4" />
                  </svg>
                  <p className="m-0 text-pretty">{t(activeItem.tipKey)}</p>
                </div>
              )}
            </div>

            {/* Detail Action Bar */}
            <div
              className={`px-5 py-3 border-t shrink-0 flex items-center justify-between gap-3 flex-wrap ${
                isDark ? 'border-[#252730] bg-[#16171D]' : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => appActions.runQuickGuideAction('open_settings_shortcuts')}
                  className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {t('quickGuideAllShortcutsBtn')}
                </button>
                <span className="text-[var(--text-secondary)]/40" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => appActions.runQuickGuideAction('open_onboarding')}
                  className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {t('onboardingReplayBtn')}
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeItem.reviewerHintId ? (
                  <>
                    {hasDueCards && (
                      <button
                        type="button"
                        data-quick-guide-cta="review-now"
                        onClick={() =>
                          appActions.queueReviewerHint(activeItem.reviewerHintId!, true)
                        }
                        className="btn-secondary !h-8.5 !px-3.5 !text-[12px]"
                      >
                        {t('quickGuideReviewNowBtn')}
                      </button>
                    )}
                    <button
                      type="button"
                      data-quick-guide-cta="remind-review"
                      onClick={() =>
                        appActions.queueReviewerHint(activeItem.reviewerHintId!, false)
                      }
                      className="btn-primary !h-8.5 !px-4 !text-[12px]"
                    >
                      {t('quickGuideRemindReviewBtn')}
                    </button>
                  </>
                ) : activeItem.tourId ? (
                  <button
                    type="button"
                    data-quick-guide-cta="take-me"
                    onClick={() => appActions.startGuideTour(activeItem.tourId!)}
                    className="btn-primary !h-8.5 !px-4 !text-[12px] inline-flex items-center gap-1.5"
                  >
                    <span>
                      {activeItem.tourId === 'zen'
                        ? t('quickGuideActionTryZen')
                        : t('quickGuideTakeMeBtn')}
                    </span>
                    <svg
                      aria-hidden="true"
                      className="w-3.5 h-3.5 rtl:scale-x-[-1]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
