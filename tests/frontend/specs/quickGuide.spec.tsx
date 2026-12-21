// ============================================================================
// Quick Guide v2: Master-Detail Modal, Guided Spotlight Tours, Reviewer Hints
// & Anchor Integrity Tests
// ============================================================================

import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { doesNotMatch, eq, equal, matches, ok, section, test } from '../harness';
import { QuickGuideModal } from '../../../frontend/src/components/common/QuickGuideModal';
import { GuideSpotlight } from '../../../frontend/src/components/common/GuideSpotlight';
import { Sidebar } from '../../../frontend/src/components/layout/Sidebar';
import { DashboardTipLine } from '../../../frontend/src/components/dashboard/DashboardTipLine';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import {
  filterQuickGuideItems,
  matchQuickGuideQuery,
  QUICK_GUIDE_CATEGORIES,
  QUICK_GUIDE_ITEMS,
} from '../../../frontend/src/utils/quickGuide';
import {
  collectAllTourAnchors,
  GUIDE_TOURS,
  REVIEWER_HINT_TOURS,
} from '../../../frontend/src/utils/guideTours';
import { translate } from '../../../frontend/src/i18n/translations';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('quick guide v2 · smart matching, tours, anchor integrity, spotlight & master-detail');

test('matchQuickGuideQuery & filterQuickGuideItems match Studio features and ignore Anki operators', () => {
  const scratchpad = matchQuickGuideQuery('草稿纸');
  ok(scratchpad !== null, 'Chinese scratchpad query must match');
  equal(scratchpad?.itemId, 'scratchpad');
  equal(scratchpad?.category, 'review');

  const suspend = matchQuickGuideQuery('batch suspend');
  ok(suspend !== null, 'English batch suspend query must match');
  equal(suspend?.itemId, 'deck_batch_suspend');
  equal(suspend?.category, 'organize');

  const coco = matchQuickGuideQuery('illustrations');
  ok(coco !== null, 'English illustrations query must match');
  equal(coco?.itemId, 'appearance_illustrations');
  equal(coco?.category, 'workspace');

  const help = matchQuickGuideQuery('help');
  ok(help !== null, 'General help keyword must match');
  equal(help?.category, 'review');

  // Anki native search operators must never be hijacked
  equal(matchQuickGuideQuery('deck:suspend'), null);
  equal(matchQuickGuideQuery('tag:vacation'), null);
  equal(matchQuickGuideQuery('is:suspended'), null);

  // Unrelated study terms & short queries must return null
  equal(matchQuickGuideQuery(''), null);
  equal(matchQuickGuideQuery('a'), null);
  equal(matchQuickGuideQuery('photosynthesis'), null);
  equal(matchQuickGuideQuery('suspended'), null);

  // In-modal search filtering
  const zhMcqHits = filterQuickGuideItems('选择题', (k) => translate('zh-CN', k));
  ok(zhMcqHits.some((i) => i.id === 'mcq'), 'in-modal search must find MCQ by Chinese title');
  const enAllHits = filterQuickGuideItems('', (k) => translate('en', k));
  equal(enAllHits.length, QUICK_GUIDE_ITEMS.length);
});

test('every guide tour anchor exists in frontend JSX component sources', () => {
  const srcRoot = path.resolve(process.cwd(), 'addons21/anki_modern_os/frontend/src/components');
  const altRoot = path.resolve(process.cwd(), 'frontend/src/components');
  const componentsDir = fs.existsSync(srcRoot) ? srcRoot : altRoot;
  ok(fs.existsSync(componentsDir), `components dir must exist: ${componentsDir}`);

  const allTsxContents: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.tsx')) {
        allTsxContents.push(fs.readFileSync(full, 'utf8'));
      }
    }
  };
  walk(componentsDir);
  const combinedSource = allTsxContents.join('\n');

  const anchors = collectAllTourAnchors();
  ok(anchors.length >= 16, 'must register all tour anchors');
  for (const anchor of anchors) {
    ok(
      combinedSource.includes(anchor),
      `Tour anchor "${anchor}" must be attached via data-guide-anchor in JSX`
    );
  }
});

test('multi-step MCQ tour & deferred reviewer hints transition store state cleanly', () => {
  eq(
    QUICK_GUIDE_CATEGORIES.map((c) => c.id),
    ['review', 'organize', 'rhythm', 'workspace']
  );
  equal(QUICK_GUIDE_ITEMS.length, 16);
  for (const item of QUICK_GUIDE_ITEMS) {
    ok(Boolean(item.illustration), `Quick Guide item "${item.id}" must have a theme-synced illustration`);
  }
  equal(GUIDE_TOURS.mcq.length, 2);
  ok(Boolean(REVIEWER_HINT_TOURS.scratchpad));

  const prev = getAppState();
  const snapshot = {
    quickGuideOpen: prev.quickGuideOpen,
    quickGuideInitialTab: prev.quickGuideInitialTab,
    quickGuideHighlightItemId: prev.quickGuideHighlightItemId,
    quickGuideSeen: prev.quickGuideSeen,
    activeGuideTour: prev.activeGuideTour,
    pendingReviewerHints: prev.pendingReviewerHints,
    settingsOpen: prev.settingsOpen,
    settingsInitialTab: prev.settingsInitialTab,
    quickAddOpen: prev.quickAddOpen,
    activeTab: prev.activeTab,
  };

  try {
    setAppState({
      quickGuideOpen: false,
      quickGuideSeen: false,
      activeGuideTour: null,
      pendingReviewerHints: [],
      settingsOpen: false,
      quickAddOpen: false,
      activeTab: 'dashboard',
    });

    appActions.openQuickGuide({ tab: 'review', highlightItemId: 'mcq' });
    equal(getAppState().quickGuideOpen, true);
    equal(getAppState().quickGuideSeen, true, 'opening Quick Guide marks quickGuideSeen=true');

    // Step 0 of MCQ tour -> Quick Add Drawer directly
    appActions.startGuideTour('mcq');
    equal(getAppState().quickGuideOpen, false);
    equal(getAppState().settingsOpen, false);
    equal(getAppState().quickAddOpen, true);
    equal(getAppState().activeGuideTour?.stepIndex, 0);

    // Step 1 -> Settings › Answer (closes Quick Add)
    appActions.advanceGuideTour();
    equal(getAppState().quickAddOpen, false);
    equal(getAppState().settingsOpen, true);
    equal(getAppState().settingsInitialTab, 'answer');
    equal(getAppState().activeGuideTour?.stepIndex, 1);

    // Step 2 -> completes tour
    appActions.advanceGuideTour();
    equal(getAppState().activeGuideTour, null);

    // Deferred reviewer hint: deduplicated & consumed once
    appActions.queueReviewerHint('scratchpad', false);
    appActions.queueReviewerHint('scratchpad', false);
    eq(getAppState().pendingReviewerHints, ['scratchpad']);

    appActions.consumePendingReviewerHint();
    eq(getAppState().pendingReviewerHints, []);
    equal(getAppState().activeGuideTour?.tourId, 'reviewer_scratchpad');
    equal(getAppState().activeGuideTour?.steps[0].anchor, 'reviewer.scratchpadBtn');

    appActions.dismissGuideTour();
    equal(getAppState().activeGuideTour, null);
  } finally {
    setAppState(snapshot);
  }
});

test('Sidebar unread red dot & DashboardTipLine hover trigger behave as specified', () => {
  const prev = getAppState();
  const snapshot = {
    quickGuideSeen: prev.quickGuideSeen,
    sidebarCollapsed: prev.sidebarCollapsed,
    resolvedLang: prev.resolvedLang,
    showDashboardTips: prev.showDashboardTips,
  };

  try {
    setAppState({ quickGuideSeen: false, sidebarCollapsed: false, resolvedLang: 'zh-CN' });
    const unseenHtml = renderToStaticMarkup(<Sidebar />);
    matches(unseenHtml, /data-quick-guide-trigger="sidebar"/);
    matches(unseenHtml, /data-quick-guide-dot="true"/);

    setAppState({ quickGuideSeen: true, sidebarCollapsed: false, resolvedLang: 'zh-CN' });
    const seenHtml = renderToStaticMarkup(<Sidebar />);
    doesNotMatch(seenHtml, /data-quick-guide-dot="true"/);

    setAppState({ showDashboardTips: true, resolvedLang: 'zh-CN' });
    const tipHtml = renderToStaticMarkup(<DashboardTipLine />);
    matches(tipHtml, /data-quick-guide-trigger="tip-line"/);
    matches(tipHtml, /group-hover\/tip:opacity-100/);
  } finally {
    setAppState(snapshot);
  }
});

test('QuickGuideModal renders master-detail layout & GuideSpotlight renders accessible tour card', () => {
  const prev = getAppState();
  const snapshot = {
    quickGuideOpen: prev.quickGuideOpen,
    quickGuideInitialTab: prev.quickGuideInitialTab,
    quickGuideHighlightItemId: prev.quickGuideHighlightItemId,
    activeGuideTour: prev.activeGuideTour,
    resolvedLang: prev.resolvedLang,
    settingsOpen: prev.settingsOpen,
    settingsInitialTab: prev.settingsInitialTab,
  };

  try {
    // Master-detail modal SSR in zh-CN & en
    for (const langId of ['zh-CN', 'en'] as const) {
      setAppState({
        quickGuideOpen: true,
        quickGuideInitialTab: 'review',
        quickGuideHighlightItemId: 'mcq',
        resolvedLang: langId,
      });
      const modalHtml = renderToStaticMarkup(<QuickGuideModal />);
      matches(modalHtml, /data-quick-guide-layout="master-detail"/);
      matches(modalHtml, /data-quick-guide-detail="mcq"/);
      matches(modalHtml, /data-quick-guide-item="mcq"/);
      matches(modalHtml, /data-highlighted="true"/);
      matches(modalHtml, /data-quick-guide-cta="take-me"/);
      doesNotMatch(modalHtml, /\btitle=/);

      // Reviewer-only feature renders "Remind me in next review" CTA
      setAppState({
        quickGuideOpen: true,
        quickGuideInitialTab: 'review',
        quickGuideHighlightItemId: 'scratchpad',
        resolvedLang: langId,
      });
      const scratchpadHtml = renderToStaticMarkup(<QuickGuideModal />);
      matches(scratchpadHtml, /data-quick-guide-cta="remind-review"/);
    }

    // GuideSpotlight SSR for active multi-step tour
    setAppState({
      quickGuideOpen: false,
      resolvedLang: 'zh-CN',
      activeGuideTour: {
        tourId: 'mcq',
        stepIndex: 0,
        steps: GUIDE_TOURS.mcq,
      },
    });
    const spotlightHtml = renderToStaticMarkup(<GuideSpotlight />);
    matches(spotlightHtml, /data-guide-spotlight="true"/);
    matches(spotlightHtml, /data-guide-spotlight-card="true"/);
    matches(spotlightHtml, /1 \/ 2/);
    doesNotMatch(spotlightHtml, /backdrop-blur/);
    doesNotMatch(spotlightHtml, /\btitle=/);

    // Settings About & Shortcuts triggers
    setAppState({
      activeGuideTour: null,
      settingsOpen: true,
      settingsInitialTab: 'about',
      resolvedLang: 'en',
    });
    matches(renderToStaticMarkup(<SettingsModal />), /data-quick-guide-trigger="settings-about"/);

    setAppState({
      settingsOpen: true,
      settingsInitialTab: 'shortcuts',
      resolvedLang: 'en',
    });
    matches(
      renderToStaticMarkup(<SettingsModal />),
      /data-quick-guide-trigger="settings-shortcuts"/
    );
  } finally {
    setAppState(snapshot);
  }
});
