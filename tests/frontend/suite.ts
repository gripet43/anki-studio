// ============================================================================
// Anki Studio — Frontend Unit Suite (entry point)
//
// Bundled by tests/frontend/run.mjs with the esbuild copy from
// frontend/node_modules, then executed on Node. Each spec registers its own
// `section` / `test` blocks at import time; `report()` prints the verdict and
// sets a non-zero exit code when anything fails.
//
// Scope: pure logic modules + leaf component render smoke tests. Interactive
// component behaviour still needs a real browser (tests/scenarios + manual runs
// against the built bundle); see tests/frontend/README.md.
// ============================================================================

import './specs/themeTokens.spec';
import './specs/deckPalette.spec';
import './specs/mediaUrl.spec';
import './specs/translations.spec';
import './specs/render.spec';
import './specs/mathRenderer.spec';
import './specs/wysiwygMath.spec';
import './specs/ioRects.spec';
import './specs/nativeOcclusion.spec';
import './specs/occlusionPreview.spec';
import './specs/imageOcclusionPolicy.spec';
import './specs/editorTable.spec';
import './specs/domTarget.spec';
import './specs/windowDrag.spec';
import './specs/cardDebugInfo.spec';
import './specs/learningTips.spec';
import './specs/clozeMode.spec';
import './specs/reviewAudio.spec';
import './specs/dayRollover.spec';
import './specs/cmdkReset.spec';
import './specs/libraryFacetSync.spec';
import './specs/dashboardRing.spec';
import './specs/libraryDefaultSort.spec';
import './specs/libraryLoadMore.spec';
import './specs/editorClearFormat.spec';
import './specs/avatarProfile.spec';
import './specs/reviewUndo.spec';
import './specs/reviewDisplayPopover.spec';
import './specs/zenMode.spec';
import './specs/sandboxCardFrame.spec';
import './specs/reviewSwipeGesture.spec';
import './specs/supportPrompt.spec';
import './specs/auditFixes.spec';
import './specs/datePicker.spec';
import './specs/studyGoals.spec';
import './specs/deckOrder.spec';
import './specs/librarySelection.spec';
import './specs/reviewSnoozeAndLibraryStudy.spec';
import './specs/issue9ReviewStates.spec';
import './specs/whatsNew.spec';
import './specs/onboarding.spec';
import './specs/reviewerScratchpad.spec';
import './specs/statsInsights.spec';
import './specs/statsShareCard.spec';
import './specs/searchHighlight.spec';
import './specs/mcq.spec';
import './specs/cocoInteraction.spec';
import './specs/reviewMilestones.spec';
import './specs/issue13StatsAndReview.spec';
import './specs/quickGuide.spec';
import './specs/easyDaysPreview.spec';
import './specs/cardPaperStyle.spec';
import './specs/overseasPolish.spec';

import { report } from './harness';

report('Anki Studio Frontend Unit Suite');
