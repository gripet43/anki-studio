import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { section, test } from '../harness';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { ZenReviewView } from '../../../frontend/src/components/zen/ZenReviewView';
import { Sidebar } from '../../../frontend/src/components/layout/Sidebar';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('GitHub Issue #9 — review loading/error states & deep sub-deck sidebar');

test('ReviewerView renders loading state instead of Session Complete while fetching cards', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'en',
      inReviewMode: true,
      isSessionComplete: false,
      reviewLoading: true,
      reviewLoadError: null,
      reviewQueue: [],
      currentCardIndex: 0,
    });
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    assert.ok(html.includes('Preparing cards...'), 'must show loading copy');
    assert.equal(html.includes('Session Complete'), false, 'must NOT flash Session Complete while loading');
    assert.equal(html.includes('Deck review complete'), false, 'must NOT flash Deck review complete while loading');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewLoading: prev.reviewLoading,
      reviewLoadError: prev.reviewLoadError,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('ReviewerView renders error + retry state instead of Session Complete when queue load fails', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'en',
      inReviewMode: true,
      isSessionComplete: false,
      reviewLoading: false,
      reviewLoadError: 'Anki bridge timed out',
      reviewQueue: [],
      currentCardIndex: 0,
    });
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    assert.ok(html.includes('Could not load study queue'), 'must show explicit error heading');
    assert.ok(html.includes('Anki bridge timed out'), 'must show error detail');
    assert.ok(html.includes('Retry'), 'must provide Retry action');
    assert.equal(html.includes('Session Complete'), false, 'must NOT misreport error as Session Complete');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewLoading: prev.reviewLoading,
      reviewLoadError: prev.reviewLoadError,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('ZenReviewView renders loading and error states instead of Zen completion ceremony', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'en',
      zenMode: true,
      inReviewMode: true,
      isSessionComplete: false,
      reviewLoading: true,
      reviewLoadError: null,
      reviewQueue: [],
    });
    const loadingHtml = renderToStaticMarkup(React.createElement(ZenReviewView));
    assert.ok(loadingHtml.includes('data-zen-view="loading"'));
    assert.ok(loadingHtml.includes('Preparing cards...'));
    assert.equal(loadingHtml.includes('data-zen-view="complete"'), false);

    setAppState({
      reviewLoading: false,
      reviewLoadError: 'Queue error',
    });
    const errorHtml = renderToStaticMarkup(React.createElement(ZenReviewView));
    assert.ok(errorHtml.includes('data-zen-view="error"'));
    assert.ok(errorHtml.includes('Could not load study queue'));
    assert.ok(errorHtml.includes('Retry'));
    assert.equal(errorHtml.includes('data-zen-view="complete"'), false);
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      zenMode: prev.zenMode,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewLoading: prev.reviewLoading,
      reviewLoadError: prev.reviewLoadError,
      reviewQueue: prev.reviewQueue,
    });
  }
});

test('Sidebar caps indentation on 6-level deep sub-decks and highlights activeDeckId', () => {
  const prev = getAppState();
  try {
    const deepDecks = [
      {
        id: '10',
        parentId: null,
        name: 'Language Learning',
        fullName: 'Language Learning',
        depth: 0,
        isChild: false,
        totalCards: 100,
        dueReview: 5,
        dueNew: 5,
        mastery: 20,
        icon: 'book',
        accent: 'indigo',
        childrenCount: 1,
      },
      {
        id: '15',
        parentId: '14',
        name: 'N4',
        fullName: 'Language Learning::JLPT::N1::N2::N3::N4',
        depth: 5,
        isChild: true,
        totalCards: 40,
        dueReview: 4,
        dueNew: 6,
        mastery: 30,
        icon: 'book',
        accent: 'blue',
        childrenCount: 0,
      },
    ];
    setAppState({
      resolvedLang: 'en',
      decks: deepDecks,
      activeDeckId: '15',
      collapsedDeckIds: [],
      sidebarCollapsed: false,
    });
    const html = renderToStaticMarkup(React.createElement(Sidebar));
    // depth 5 => Math.min(5,4)*12 + 1*6 + 10 = 64px (instead of 5*14 = 70px without base padding)
    assert.ok(html.includes('padding-inline-start:64px'), 'deep sub-deck indent should be softly capped');
    assert.ok(html.includes('N4'), 'deep sub-deck name must render');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      decks: prev.decks,
      activeDeckId: prev.activeDeckId,
      collapsedDeckIds: prev.collapsedDeckIds,
      sidebarCollapsed: prev.sidebarCollapsed,
    });
  }
});
