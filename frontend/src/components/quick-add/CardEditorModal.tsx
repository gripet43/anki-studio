import React, { useEffect, useMemo, useRef, useState } from 'react';
import { callAnki, isAnkiNativeEnv, type CardSandboxPreviewData } from '../../bridge/pycmd';
import { SandboxCardFrame } from '../reviewer/SandboxCardFrame';
import { McqReviewCard } from '../reviewer/McqReviewCard';
import { Tooltip } from '../common/Tooltip';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  SpinnerIcon,
} from '../common/Icons';
import { usePresence } from '../../hooks/usePresence';
import { formatShortcut, translate } from '../../i18n/translations';
import { appActions, LibraryCardItem, ReviewCardItem, setAppState, showToast, useAppStore } from '../../stores/useAppStore';
import { renderMathAndRichHtml } from '../../utils/mathRenderer';
import { extractMediaBaseUrlFromHtml, resolveMediaInHtml } from '../../utils/mediaUrl';
import { getAccentScale, resolveThemeMode } from '../../utils/themeTokens';
import {
  IMAGE_OCCLUSION_AUTHORING_ENABLED,
  isImageOcclusionNote,
  isImageOcclusionNoteFields,
  isImageOcclusionNoteType,
} from '../../utils/imageOcclusionPolicy';
import {
  ImageOcclusionEditorModal,
  NativeOcclusionPayload,
  buildImageOcclusionHtml,
} from './ImageOcclusionEditorModal';
import { TowerWysiwygEditor } from './TowerWysiwygEditor';
import {
  type ClozeGroupingMode,
  countTotalClozeSpans,
  getClozeGroupingMode,
  getDistinctClozeOrdinals,
  rewriteClozeModeInFieldMap,
} from '../../utils/clozeMode';
import {
  formatMcqAnswerLetters,
  isAnchoredLastOption,
  parseMcqOptionsInput,
} from '../../utils/mcq';

const FRONT_ALIASES = [
  '正面',
  'Front',
  'Text',
  '文字',
  '问题',
  'Question',
  'Word',
  'Expression',
  '单词',
  'VocabKanji',
  'Mặt trước',
  '中文',
];
const BACK_ALIASES = [
  '背面',
  'Back',
  'Meaning',
  '释义',
  '解释',
  '答案',
  'Back Extra',
  'Answer',
  '背面额外',
  'VocabDefSC',
  'Tiếng Việt',
  'English',
  'Explain1',
  'Notes',
  'Examples',
  '例句',
];
const METADATA_SKIP_FIELDS = new Set([
  'noteid',
  'note id',
  'id',
  'guid',
  'uuid',
  'link',
  'level',
  'suborder',
  'honorific',
  'index',
  'order',
  '序号',
  '编号',
  'audio',
  'vocabaudio',
  'vocabpitch',
  'vocabpos',
  'example type',
  'source url',
  'article title',
]);
const READING_SKIP_FIELDS = new Set([
  '音标',
  'pinyin',
  'phiên âm',
  'vocabfurigana',
  '读音',
  'reading',
  'phonetic',
]);

function pickEditorFrontAndBackKeys(
  fieldKeys: string[],
  allFields: Record<string, string>,
  defaultFront = 'Front',
  defaultBack = 'Back'
): { fKey: string; bKey: string } {
  const fKey =
    fieldKeys.find((k) => FRONT_ALIASES.includes(k) && (allFields[k] || '').trim()) ||
    fieldKeys.find((k) => FRONT_ALIASES.includes(k)) ||
    fieldKeys.find(
      (k) =>
        !METADATA_SKIP_FIELDS.has(k.trim().toLowerCase()) &&
        !READING_SKIP_FIELDS.has(k.trim().toLowerCase()) &&
        Boolean((allFields[k] || '').trim())
    ) ||
    fieldKeys.find((k) => !METADATA_SKIP_FIELDS.has(k.trim().toLowerCase())) ||
    fieldKeys[0] ||
    defaultFront;

  const bKey =
    fieldKeys.find(
      (k) => k !== fKey && BACK_ALIASES.includes(k) && (allFields[k] || '').trim()
    ) ||
    fieldKeys.find((k) => k !== fKey && BACK_ALIASES.includes(k)) ||
    fieldKeys.find(
      (k) =>
        k !== fKey &&
        !METADATA_SKIP_FIELDS.has(k.trim().toLowerCase()) &&
        !READING_SKIP_FIELDS.has(k.trim().toLowerCase()) &&
        Boolean((allFields[k] || '').trim())
    ) ||
    fieldKeys.find(
      (k) =>
        k !== fKey &&
        !METADATA_SKIP_FIELDS.has(k.trim().toLowerCase()) &&
        !READING_SKIP_FIELDS.has(k.trim().toLowerCase())
    ) ||
    fieldKeys.find((k) => k !== fKey) ||
    defaultBack;

  return { fKey, bKey };
}

export type NoteCreationPreset =
  | 'basic'
  | 'reversed'
  | 'cloze'
  | 'mcq_single'
  | 'mcq_multiple'
  | string;

interface NoteTypeOption {
  id: string;
  name: string;
  isCloze: boolean;
  mcqMode?: 'single' | 'multiple' | null;
  fields: string[];
  isReversed?: boolean;
}

function normalizeTextForDup(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\[sound:[^\]]+\]/g, '')
    .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export const CardEditorModal: React.FC = () => {
  const {
    quickAddOpen,
    editingCardData,
    activeDeckId,
    decks,
    libraryCards,
    theme,
    systemDark,
    accentColor,
    resolvedLang,
    envInfo,
    libraryAllTags,
    cmdKCardStyles,
    cmdKFrontCardStyles,
    libraryCardStyles,
    libraryFrontCardStyles,
    continuousCardCreation,
    showShortcutHints,
    compatMode,
  } = useAppStore();

  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const isDark = resolvedTheme === 'dark';
  const t = (key: any, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);
  // 正面输入框的占位提示里带挖空快捷键，必须随平台走（macOS `Cmd` / Windows·Linux `Ctrl`）。
  // 16 个语言包里该文案统一写成 `{shortcut}`，由这里注入，避免任何一端再写死 Cmd。
  const clozeShortcutStr = formatShortcut('Cmd+Shift+C', envInfo.platform);

  const isEditMode = Boolean(editingCardData);

  // 图片遮挡卡在 Studio 里是只读的：不可新建、不可编辑，但仍可预览与复习。
  // 判别必须走结构化信号（字段名 / 原生指令 / .anki-io-wrap），不能靠「看起来像」，
  // 否则一张正文里提到 image occlusion 的普通卡会被误锁成只读。
  const readOnlyImageOcclusion = isEditMode && isImageOcclusionNote(editingCardData);

  // Deck State
  const [selectedDeckId, setSelectedDeckId] = useState<string>('1');
  const [deckDropdownOpen, setDeckDropdownOpen] = useState(false);
  const [deckSearchQuery, setDeckSearchQuery] = useState('');

  // Note Type / Creation Mode Selector State
  const [noteTypeDropdownOpen, setNoteTypeDropdownOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<NoteCreationPreset>('basic');
  const [customNoteTypes, setCustomNoteTypes] = useState<NoteTypeOption[]>([]);

  // Structured MCQ Authoring State (create mode for mcq_single / mcq_multiple)
  const [mcqQuestionText, setMcqQuestionText] = useState('');
  const [mcqOptionsText, setMcqOptionsText] = useState('');
  const [mcqAnswerIndices, setMcqAnswerIndices] = useState<number[]>([]);
  const [mcqExplanationText, setMcqExplanationText] = useState('');
  const [mcqPreviewSelected, setMcqPreviewSelected] = useState<number[]>([]);
  const [mcqPreviewSubmitted, setMcqPreviewSubmitted] = useState(false);

  // Fields State
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [frontFieldName, setFrontFieldName] = useState<string>(() => t('cardFrontLabel'));
  const [backFieldName, setBackFieldName] = useState<string>(() => t('cardBackLabel'));
  const [additionalFields, setAdditionalFields] = useState<Record<string, string>>({});
  const [noteFieldOrder, setNoteFieldOrder] = useState<string[]>([]);
  const [allFieldsMap, setAllFieldsMap] = useState<Record<string, string>>({});
  const [originalFieldsMap, setOriginalFieldsMap] = useState<Record<string, string>>({});
  const [showMoreFields, setShowMoreFields] = useState(false);

  // Real-time Duplicate Detection State
  const [backendDupCount, setBackendDupCount] = useState(0);
  const [backendDupPreview, setBackendDupPreview] = useState('');

  // Tags State
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const nativeOpenPendingRef = useRef(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [confirmDiscardAction, setConfirmDiscardAction] = useState<'close' | 'nativeEditor'>('close');
  const [ioEditorOpen, setIoEditorOpen] = useState(false);
  // 遮挡编辑器产出的原生 Image Occlusion 载荷；有值时正面正文改用摘要展示，
  // 提交时走 quick_add_card 的原生 IO 分支（1 张笔记 = 1 张卡）。
  const [ioPayload, setIoPayload] = useState<NativeOcclusionPayload | null>(null);

  // Interactive Card Preview State ('edit' vs 'preview')
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [frontFocusRequest, setFrontFocusRequest] = useState(0);
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [previewClozeOrd, setPreviewClozeOrd] = useState<number>(1);
  const [previewReverseDir, setPreviewReverseDir] = useState<'forward' | 'reverse'>('forward');
  const [ephemeralPreview, setEphemeralPreview] = useState<CardSandboxPreviewData | null>(null);

  // Track original snapshot for dirty check
  const [originalSnapshot, setOriginalSnapshot] = useState<{
    front: string;
    back: string;
    tags: string[];
    deckId: string;
  }>({
    front: '',
    back: '',
    tags: [],
    deckId: '1',
  });

  const deckDropdownRef = useRef<HTMLDivElement>(null);
  const noteTypeDropdownRef = useRef<HTMLDivElement>(null);

  const applyFormatting = (type: 'bold' | 'italic' | 'cloze' | 'math' | 'code' | 'highlight' | 'list' | 'clear') => {
    if (type === 'cloze') {
      void renderMathAndRichHtml;
    }
  };

  const brandHex = getAccentScale(accentColor, resolvedTheme).brand;
  const effectiveMediaBaseUrl = useMemo(() => {
    if (envInfo.mediaBaseUrl) return envInfo.mediaBaseUrl;
    if (editingCardData) {
      return extractMediaBaseUrlFromHtml(
        editingCardData.frontHtml,
        editingCardData.backHtml
      );
    }
    return '';
  }, [envInfo.mediaBaseUrl, editingCardData]);

  // 词库 / 第三方卡包的模板 CSS 由后端按卡型去重下发（搜索接口的 cardStyles 字段），
  // 存在 store 里而不是塞进每张卡的 HTML——200 条结果里同卡型只占一份。
  // 编辑器预览本身不渲染 Anki 模板，必须按当前卡型把这份样式表取回来，否则
  // 从卡片库 / Cmd+K 打开的卡（尤其柯林斯、蓝宝书这类词库）预览会掉成无样式裸文本。
  const injectedCardStyle = useMemo(() => {
    const notetypeId = editingCardData?.notetypeId
      ? String(editingCardData.notetypeId)
      : '';
    if (!notetypeId) return '';
    return cmdKCardStyles[notetypeId] || libraryCardStyles[notetypeId] || '';
  }, [cmdKCardStyles, libraryCardStyles, editingCardData]);

  // 正面单独一份：保留模板 display:none，避免柯林斯详解/{{hint}} 在预览正面提前露出。
  const injectedFrontCardStyle = useMemo(() => {
    const notetypeId = editingCardData?.notetypeId
      ? String(editingCardData.notetypeId)
      : '';
    if (!notetypeId) return '';
    return (
      cmdKFrontCardStyles[notetypeId] ||
      libraryFrontCardStyles[notetypeId] ||
      cmdKCardStyles[notetypeId] ||
      libraryCardStyles[notetypeId] ||
      ''
    );
  }, [
    cmdKFrontCardStyles,
    libraryFrontCardStyles,
    cmdKCardStyles,
    libraryCardStyles,
    editingCardData,
  ]);

  // Fetch available Note Types from Anki collection when modal opens
  useEffect(() => {
    if (!quickAddOpen || !isAnkiNativeEnv()) return;
    callAnki<{ noteTypes?: NoteTypeOption[] }>('get_note_types', {})
      .then((res) => {
        if (res && Array.isArray(res.noteTypes)) {
          // 关掉遮挡编辑后，原生的「Image Occlusion」卡型不能留在「选择卡型」下拉里。
          // 它是 col.models.all() 带出来的普通卡型，选中它照样能建出一条 IO 笔记
          // —— 等于从侧门绕过了策略常量（2026-11-13 用户截图发现）。
          // 只过滤展示，不改后端返回值：后端那份清单还有别的调用方。
          const visible = IMAGE_OCCLUSION_AUTHORING_ENABLED
            ? res.noteTypes
            : res.noteTypes.filter((m) => !isImageOcclusionNoteType(m.name, m.fields));
          setCustomNoteTypes(visible);
        }
      })
      .catch(() => {});
  }, [quickAddOpen]);

  const latestActiveDeckIdRef = useRef(activeDeckId);
  latestActiveDeckIdRef.current = activeDeckId;
  const latestDecksRef = useRef(decks);
  latestDecksRef.current = decks;

  // Initialize data on modal open or card switch
  useEffect(() => {
    if (!quickAddOpen) return;

    if (editingCardData) {
      const initDeckId = editingCardData.deckId || decks[0]?.id || '1';
      const allFields = editingCardData.fields || {};

      const fieldKeys = editingCardData.fieldOrder || Object.keys(allFields);
      const { fKey, bKey } = pickEditorFrontAndBackKeys(
        fieldKeys,
        allFields,
        t('cardFrontLabel'),
        t('cardBackLabel')
      );

      setFrontFieldName(fKey);
      setBackFieldName(bKey);

      const rawFront = resolveMediaInHtml(
        fKey && allFields[fKey] !== undefined && allFields[fKey] !== ''
          ? allFields[fKey]
          : editingCardData.front || '',
        effectiveMediaBaseUrl
      );

      const rawBack = resolveMediaInHtml(
        bKey && allFields[bKey] !== undefined && allFields[bKey] !== ''
          ? allFields[bKey]
          : (editingCardData as ReviewCardItem).meaning ||
            (editingCardData as LibraryCardItem).back ||
            '',
        effectiveMediaBaseUrl
      );

      const initTags = editingCardData.tags ? [...editingCardData.tags] : [];

      setSelectedDeckId(initDeckId);
      setFront(rawFront);
      setBack(rawBack);
      setTags(initTags);

      const resolvedFields: Record<string, string> = {};
      const orderedKeys: string[] = [];
      for (const k of fieldKeys) {
        if (!orderedKeys.includes(k)) orderedKeys.push(k);
        resolvedFields[k] = resolveMediaInHtml(allFields[k] ?? '', effectiveMediaBaseUrl);
      }
      for (const [k, v] of Object.entries(allFields)) {
        if (!orderedKeys.includes(k)) orderedKeys.push(k);
        if (!(k in resolvedFields)) {
          resolvedFields[k] = resolveMediaInHtml(v ?? '', effectiveMediaBaseUrl);
        }
      }

      setNoteFieldOrder(orderedKeys);
      setAllFieldsMap(resolvedFields);
      setOriginalFieldsMap({ ...resolvedFields });

      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(allFields)) {
        if (k !== fKey && k !== bKey) {
          extra[k] = v;
        }
      }
      setAdditionalFields(extra);
      setShowMoreFields(orderedKeys.length >= 3 ? false : Object.keys(extra).length > 0);

      setOriginalSnapshot({
        front: rawFront,
        back: rawBack,
        tags: initTags,
        deckId: initDeckId,
      });
    } else {
      const targetDeckId = latestActiveDeckIdRef.current;
      const availableDecks = latestDecksRef.current;
      const preferredDeckId =
        targetDeckId &&
        targetDeckId !== 'all' &&
        availableDecks.some((d) => d.id === targetDeckId)
          ? targetDeckId
          : availableDecks[0]?.id || '1';
      setSelectedDeckId(preferredDeckId);
      setSelectedPreset('basic');
      setFrontFieldName(t('cardFrontLabel'));
      setBackFieldName(t('cardBackLabel'));
      setFront('');
      setBack('');
      setMcqQuestionText('');
      setMcqOptionsText('');
      setMcqAnswerIndices([]);
      setMcqExplanationText('');
      setMcqPreviewSelected([]);
      setMcqPreviewSubmitted(false);
      setAdditionalFields({});
      setNoteFieldOrder([]);
      setAllFieldsMap({});
      setOriginalFieldsMap({});
      setTags([]);
      setOriginalSnapshot({
        front: '',
        back: '',
        tags: [],
        deckId: preferredDeckId,
      });
    }

    setDeckDropdownOpen(false);
    setNoteTypeDropdownOpen(false);
    setDeckSearchQuery('');
    setTagInput('');
    setShowTagInput(false);
    submittingRef.current = false;
    setSubmitting(false);
    setConfirmDiscardOpen(false);
    setBackendDupCount(0);
    setBackendDupPreview('');
    // 遮挡卡没有编辑态，直接落在预览态，让用户看到的是卡片而不是一串原生指令。
    setEditorMode(readOnlyImageOcclusion ? 'preview' : 'edit');
    setPreviewFlipped(false);
    setPreviewClozeOrd(1);
    setPreviewReverseDir('forward');
  }, [quickAddOpen, editingCardData, readOnlyImageOcclusion]);

  // Click outside dropdowns to close
  useEffect(() => {
    if (!deckDropdownOpen && !noteTypeDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (deckDropdownRef.current && !deckDropdownRef.current.contains(e.target as Node)) {
        setDeckDropdownOpen(false);
      }
      if (noteTypeDropdownRef.current && !noteTypeDropdownRef.current.contains(e.target as Node)) {
        setNoteTypeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [deckDropdownOpen, noteTypeDropdownOpen]);

  // Real-time Duplicate Detection (pre-indexed by normalized front so keystrokes & cloze toggles stay O(1))
  const libraryDupIndex = useMemo(() => {
    const map = new Map<string, Array<{ noteId: string; front: string }>>();
    for (const c of libraryCards) {
      const k = normalizeTextForDup(c.frontHtml || c.front);
      if (!k) continue;
      let bucket = map.get(k);
      if (!bucket) {
        bucket = [];
        map.set(k, bucket);
      }
      bucket.push({ noteId: c.noteId, front: c.front });
    }
    return map;
  }, [libraryCards]);

  const normalizedFrontForDup = useMemo(() => normalizeTextForDup(front), [front]);
  const latestFrontRef = useRef(front);
  latestFrontRef.current = front;

  const localDuplicateInfo = useMemo(() => {
    if (!normalizedFrontForDup) {
      return { count: 0, matchedTerm: '' };
    }
    const excludeNid = editingCardData?.noteId;
    const bucket = libraryDupIndex.get(normalizedFrontForDup);
    if (!bucket || bucket.length === 0) {
      return { count: 0, matchedTerm: '' };
    }
    const matches = excludeNid ? bucket.filter((c) => c.noteId !== excludeNid) : bucket;
    return {
      count: matches.length,
      matchedTerm: matches[0]?.front || normalizedFrontForDup,
    };
  }, [normalizedFrontForDup, libraryDupIndex, editingCardData?.noteId]);

  useEffect(() => {
    if (!quickAddOpen) return;
    if (!normalizedFrontForDup || !isAnkiNativeEnv()) {
      setBackendDupCount(0);
      setBackendDupPreview('');
      return;
    }
    const excludeNoteId = editingCardData?.noteId || '';
    let cancelled = false;
    const timer = setTimeout(() => {
      callAnki<{
        isDuplicate: boolean;
        duplicateCount: number;
        matchedPreview: string;
      }>('check_duplicate', {
        front: latestFrontRef.current,
        excludeNoteId,
      })
        .then((res) => {
          // 连续制卡重置后，上一张卡的异步查重可能才返回；丢弃过期结果。
          if (!cancelled && res) {
            setBackendDupCount(res.duplicateCount || 0);
            setBackendDupPreview(res.matchedPreview || '');
          }
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [normalizedFrontForDup, quickAddOpen, editingCardData?.noteId]);

  const effectiveDuplicateCount = Math.max(localDuplicateInfo.count, backendDupCount);
  const duplicateSearchTerm = useMemo(() => {
    return (
      backendDupPreview ||
      localDuplicateInfo.matchedTerm ||
      front.replace(/<[^>]+>/g, '').trim().slice(0, 40)
    );
  }, [backendDupPreview, localDuplicateInfo, front]);

  const isMultiFieldEdit = isEditMode && noteFieldOrder.length >= 3;

  const selectedCustomNoteType = useMemo(
    () => customNoteTypes.find((m) => `model:${m.id}` === selectedPreset) || null,
    [customNoteTypes, selectedPreset]
  );

  const activeMcqCreateMode = useMemo<'single' | 'multiple' | null>(() => {
    if (isEditMode) return null;
    if (selectedPreset === 'mcq_single') return 'single';
    if (selectedPreset === 'mcq_multiple') return 'multiple';
    return selectedCustomNoteType?.mcqMode || null;
  }, [isEditMode, selectedPreset, selectedCustomNoteType]);

  const parsedMcqOptions = useMemo(() => parseMcqOptionsInput(mcqOptionsText), [mcqOptionsText]);

  const validMcqAnswerIndices = useMemo(
    () =>
      mcqAnswerIndices
        .filter((idx) => idx >= 0 && idx < parsedMcqOptions.length)
        .sort((a, b) => a - b),
    [mcqAnswerIndices, parsedMcqOptions.length]
  );

  const mcqAnswerFormatted = useMemo(
    () => formatMcqAnswerLetters(validMcqAnswerIndices),
    [validMcqAnswerIndices]
  );

  const mcqValidationError = useMemo(() => {
    if (!activeMcqCreateMode) return null;
    if (!mcqQuestionText.trim()) return t('mcqEditorNeedQuestion');
    if (parsedMcqOptions.length < 2) return t('mcqEditorNeedTwoOptions');
    if (validMcqAnswerIndices.length === 0) return t('mcqEditorNeedAnswer');
    return null;
  }, [
    activeMcqCreateMode,
    mcqQuestionText,
    parsedMcqOptions.length,
    validMcqAnswerIndices.length,
    resolvedLang,
  ]);

  // Dirty state computation
  const hasChanges = useMemo(() => {
    if (!isEditMode) {
      if (front.trim() || back.trim()) return true;
      if (mcqQuestionText.trim() || mcqOptionsText.trim() || mcqExplanationText.trim()) return true;
      if (tags.length !== originalSnapshot.tags.length) return true;
      return tags.some((tItem, idx) => tItem !== originalSnapshot.tags[idx]);
    }
    if (selectedDeckId !== originalSnapshot.deckId) return true;
    if (tags.length !== originalSnapshot.tags.length) return true;
    if (tags.some((tItem, idx) => tItem !== originalSnapshot.tags[idx])) return true;
    if (isMultiFieldEdit) {
      for (const k of noteFieldOrder) {
        if ((allFieldsMap[k] || '').trim() !== (originalFieldsMap[k] || '').trim()) {
          return true;
        }
      }
      return false;
    }
    if (front.trim() !== originalSnapshot.front.trim()) return true;
    if (back.trim() !== originalSnapshot.back.trim()) return true;
    return false;
  }, [
    front,
    back,
    tags,
    selectedDeckId,
    originalSnapshot,
    isEditMode,
    isMultiFieldEdit,
    noteFieldOrder,
    allFieldsMap,
    originalFieldsMap,
    mcqQuestionText,
    mcqOptionsText,
    mcqExplanationText,
  ]);

  // Cloze indicator, span count, distinct ordinals (c1, c2...) & grouping mode ('combined' vs 'split')
  const fieldValuesForCloze = useMemo(() => {
    if (readOnlyImageOcclusion) return [];
    if (isMultiFieldEdit) return Object.values(allFieldsMap);
    return [front, back, ...Object.values(additionalFields)];
  }, [readOnlyImageOcclusion, isMultiFieldEdit, allFieldsMap, front, back, additionalFields]);

  const clozeOrdinals = useMemo(
    () => getDistinctClozeOrdinals(fieldValuesForCloze),
    [fieldValuesForCloze]
  );

  const clozeSpanCount = useMemo(
    () => countTotalClozeSpans(fieldValuesForCloze),
    [fieldValuesForCloze]
  );

  const clozeGroupingMode = useMemo<ClozeGroupingMode>(
    () => getClozeGroupingMode(fieldValuesForCloze),
    [fieldValuesForCloze]
  );

  const nextSplitClozeOrd = useMemo(
    () => (clozeOrdinals.length > 0 ? clozeOrdinals[clozeOrdinals.length - 1] + 1 : 1),
    [clozeOrdinals]
  );

  const handleSwitchClozeMode = (targetMode: ClozeGroupingMode) => {
    if (readOnlyImageOcclusion || clozeSpanCount < 2) return;
    if (targetMode === clozeGroupingMode && !(targetMode === 'combined' && clozeOrdinals.some((o) => o !== 1))) {
      return;
    }

    if (isMultiFieldEdit) {
      const converted = rewriteClozeModeInFieldMap(allFieldsMap, targetMode, noteFieldOrder);
      setAllFieldsMap(converted);
      setFront(converted[frontFieldName] ?? '');
      setBack(converted[backFieldName] ?? '');
      setAdditionalFields((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          if (k in converted) next[k] = converted[k];
        }
        return next;
      });
    } else {
      const extraKeys = Object.keys(additionalFields);
      const inputMap: Record<string, string> = {
        __front__: front,
        __back__: back,
        ...additionalFields,
      };
      const converted = rewriteClozeModeInFieldMap(
        inputMap,
        targetMode,
        ['__front__', '__back__', ...extraKeys]
      );
      setFront(converted.__front__ ?? '');
      setBack(converted.__back__ ?? '');
      if (extraKeys.length > 0) {
        const nextExtra: Record<string, string> = {};
        for (const k of extraKeys) {
          nextExtra[k] = converted[k] ?? '';
        }
        setAdditionalFields(nextExtra);
      }
    }

    setPreviewClozeOrd(1);
    setPreviewFlipped(false);
  };

  const isCloze = useMemo(() => {
    return (
      selectedPreset === 'cloze' ||
      clozeOrdinals.length > 0 ||
      /data-cloze-ord/.test(front) ||
      /data-cloze-ord/.test(back)
    );
  }, [front, back, selectedPreset, clozeOrdinals]);

  const activePreviewClozeOrd = useMemo(() => {
    if (clozeOrdinals.length === 0) return 1;
    return clozeOrdinals.includes(previewClozeOrd) ? previewClozeOrd : clozeOrdinals[0];
  }, [clozeOrdinals, previewClozeOrd]);

  // Number of generated cards for preview badge (e.g., 2 for reversed, K for multi-cloze)
  const generatedCardCount = useMemo(() => {
    if (clozeOrdinals.length > 1) return clozeOrdinals.length;
    if (!isEditMode && selectedPreset === 'reversed') return 2;
    return 1;
  }, [clozeOrdinals, isEditMode, selectedPreset]);

  const editorFieldsPayload = useMemo<Record<string, string>>(() => {
    if (isMultiFieldEdit) return allFieldsMap;
    return {
      ...(frontFieldName ? { [frontFieldName]: front } : {}),
      ...(backFieldName && backFieldName !== frontFieldName ? { [backFieldName]: back } : {}),
      ...additionalFields,
    };
  }, [isMultiFieldEdit, allFieldsMap, frontFieldName, backFieldName, front, back, additionalFields]);

  const hasAnyEditorContent = useMemo(
    () =>
      Boolean(
        activeMcqCreateMode
          ? mcqQuestionText.trim() || mcqOptionsText.trim() || mcqExplanationText.trim()
          : front.trim() ||
              back.trim() ||
              Object.values(editorFieldsPayload).some((v) => Boolean(v && v.trim()))
      ),
    [
      activeMcqCreateMode,
      mcqQuestionText,
      mcqOptionsText,
      mcqExplanationText,
      front,
      back,
      editorFieldsPayload,
    ]
  );

  useEffect(() => {
    if (
      !quickAddOpen ||
      !compatMode ||
      !isAnkiNativeEnv() ||
      readOnlyImageOcclusion ||
      Boolean(activeMcqCreateMode) ||
      ioPayload ||
      !hasAnyEditorContent
    ) {
      setEphemeralPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void callAnki<CardSandboxPreviewData>('render_editor_preview', {
        cardId: isEditMode ? editingCardData?.id : undefined,
        noteId: isEditMode ? editingCardData?.noteId : undefined,
        modelId: selectedPreset.startsWith('model:') ? selectedPreset : undefined,
        preset: selectedPreset,
        fields: editorFieldsPayload,
        front,
        back,
        clozeOrd: activePreviewClozeOrd,
        reverseDir: previewReverseDir,
      }).then((res) => {
        if (cancelled) return;
        if (res && res.available) {
          setEphemeralPreview(res);
        }
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    quickAddOpen,
    compatMode,
    readOnlyImageOcclusion,
    ioPayload,
    hasAnyEditorContent,
    isEditMode,
    editingCardData?.id,
    editingCardData?.noteId,
    selectedPreset,
    editorFieldsPayload,
    front,
    back,
    activePreviewClozeOrd,
    previewReverseDir,
  ]);

  // Resolved Question & Answer HTML for Preview Stage
  const previewCardContent = useMemo(() => {
    const isReverseSecondCard =
      !isEditMode && selectedPreset === 'reversed' && previewReverseDir === 'reverse';
    // 遮挡卡的正文不在 front/back 里 —— 用户什么都没往输入框写，图片与遮罩全在
    // ioPayload 上（Occlusion 指令 + Image 字段）。所以预览必须优先取 previewHtml，
    // 否则正面只剩 placeholder、背面空白，看起来就是「预览是白板」。
    // previewHtml 里带的是 `.anki-io-wrap` + 原始 `{{c1::label}}`，交给下面的
    // renderMathAndRichHtml 才会按「问题=盖住 / 答案=揭晓」渲染成真实色块。
    const ioPreviewHtml = ioPayload ? ioPayload.previewHtml : '';
    const rawQ = resolveMediaInHtml(
      ioPreviewHtml || (isReverseSecondCard ? back : front),
      effectiveMediaBaseUrl
    );
    const rawA = resolveMediaInHtml(isReverseSecondCard ? front : back, effectiveMediaBaseUrl);

    const plainQ = rawQ
      .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '$1')
      .replace(/<[^>]+>/g, '')
      .trim();

    const hasInjectedCardStyle = Boolean(injectedCardStyle.trim());
    const hasInjectedFrontCardStyle = Boolean(injectedFrontCardStyle.trim());
    const hasBlockMarkup = /<(?:img|table|ul|ol|blockquote|pre|h[1-6])\b|anki-io-wrap/i.test(rawQ);
    const questionSizeClass = hasInjectedFrontCardStyle
      ? 'w-full text-start'
      : hasBlockMarkup
      ? 'text-[17px] leading-relaxed font-normal text-start w-full'
      : plainQ.length > 80
      ? 'text-[18px] leading-relaxed font-medium text-start w-full'
      : plainQ.length > 25
      ? 'text-[22px] leading-snug font-semibold text-center'
      : 'text-[28px] sm:text-[30px] leading-tight font-bold tracking-tight text-center';

    // 有模板样式时套上卡包自己的作用域容器：模板 CSS 一律以 `.card` 打底，
    // 少这一层就只剩插件的排版，等于样式注入了也一条都命中不了。
    // 正面/背面各用各的作用域根，两面同时出现时 display 规则不会互相覆盖。
    const wrapWithCardStyle = (html: string, css: string, front: boolean): string => {
      if (!css.trim() || !html || html.includes('anki-native-card')) return html;
      const rootClass = front ? 'anki-native-card anki-native-card-front' : 'anki-native-card';
      return `<div class="${rootClass}"><div class="card">${html}</div></div>`;
    };

    const questionHtml = wrapWithCardStyle(
      renderMathAndRichHtml(
        rawQ,
        !previewFlipped,
        clozeOrdinals.length > 0 ? activePreviewClozeOrd : undefined
      ),
      injectedFrontCardStyle,
      true
    );
    const answerHtml = wrapWithCardStyle(
      renderMathAndRichHtml(
        rawA,
        false,
        clozeOrdinals.length > 0 ? activePreviewClozeOrd : undefined
      ),
      injectedCardStyle,
      false
    );

    const populatedExtras = Object.entries(additionalFields).filter(([fKey, val]) => {
      if (!val || !val.trim()) return false;
      const kLower = fKey.trim().toLowerCase();
      if (
        kLower === 'noteid' ||
        kLower === 'note id' ||
        kLower === 'link' ||
        kLower === 'suborder' ||
        kLower === 'audio' ||
        kLower === 'vocabaudio'
      ) {
        return false;
      }
      const rendered = renderMathAndRichHtml(
        resolveMediaInHtml(val, effectiveMediaBaseUrl),
        false,
        clozeOrdinals.length > 0 ? activePreviewClozeOrd : undefined
      ).trim();
      return Boolean(rendered);
    });

    return {
      rawQ,
      rawA,
      plainQ,
      questionSizeClass,
      questionHtml,
      answerHtml,
      populatedExtras,
      hasInjectedCardStyle,
      hasInjectedFrontCardStyle,
    };
  }, [
    isEditMode,
    selectedPreset,
    previewReverseDir,
    front,
    back,
    effectiveMediaBaseUrl,
    previewFlipped,
    clozeOrdinals,
    activePreviewClozeOrd,
    additionalFields,
    injectedCardStyle,
    injectedFrontCardStyle,
    ioPayload,
  ]);

  const handleSelectNotePreset = (presetId: NoteCreationPreset, customModel?: NoteTypeOption) => {
    setSelectedPreset(presetId);
    setNoteTypeDropdownOpen(false);
    setMcqPreviewSelected([]);
    setMcqPreviewSubmitted(false);
    if (presetId === 'mcq_single' || customModel?.mcqMode === 'single') {
      setFrontFieldName('Question');
      setBackFieldName('Explanation');
      setMcqAnswerIndices((prev) => (prev.length > 1 ? [prev[0]] : prev));
    } else if (presetId === 'mcq_multiple' || customModel?.mcqMode === 'multiple') {
      setFrontFieldName('Question');
      setBackFieldName('Explanation');
    } else if (customModel && customModel.fields.length >= 1) {
      const dummyFields: Record<string, string> = {};
      for (const f of customModel.fields) dummyFields[f] = '';
      const { fKey, bKey } = pickEditorFrontAndBackKeys(
        customModel.fields,
        dummyFields,
        t('cardFrontLabel'),
        t('cardBackLabel')
      );
      setFrontFieldName(fKey || t('cardFrontLabel'));
      setBackFieldName(bKey || t('cardBackLabel'));
      const extra: Record<string, string> = {};
      for (const fName of customModel.fields) {
        if (fName !== fKey && fName !== bKey) {
          extra[fName] = additionalFields[fName] || '';
        }
      }
      setAdditionalFields(extra);
      setShowMoreFields(Object.keys(extra).length > 0);
    } else if (presetId === 'cloze') {
      setFrontFieldName('Text');
      setBackFieldName('Back Extra');
    } else {
      setFrontFieldName(t('cardFrontLabel'));
      setBackFieldName(t('cardBackLabel'));
    }
  };

  // 既有非挖空模板里已经写了 {{c1::...}} 时，真实数据库仍只有 1 张普通卡；
  // 必须明确提示“待保存转挖空”，避免用户误以为已经转换成多张挖空卡。
  const needsClozeSaveConversion = Boolean(
    isEditMode &&
      !readOnlyImageOcclusion &&
      clozeOrdinals.length > 0 &&
      editingCardData?.isCloze === false
  );

  const activePresetLabel = useMemo(() => {
    if (front.includes('anki-io-wrap')) {
      return t('ioButtonLabel');
    }
    if (isEditMode) {
      if (needsClozeSaveConversion) {
        const baseName = editingCardData?.noteTypeName?.trim();
        return baseName
          ? `${baseName} · ${t('pendingClozeConvertBadge')}`
          : t('pendingClozeConvertBadge');
      }
      const actualNoteTypeName = editingCardData?.noteTypeName?.trim();
      if (actualNoteTypeName) {
        return actualNoteTypeName;
      }
      if (isCloze) {
        return t('clozeBadge');
      }
      return t('notePresetBasicTitle');
    }
    if (selectedPreset === 'mcq_single') {
      return t('notePresetMcqSingleTitle');
    }
    if (selectedPreset === 'mcq_multiple') {
      return t('notePresetMcqMultipleTitle');
    }
    if (selectedPreset === 'reversed') {
      return t('notePresetReversedTitle');
    }
    if (isCloze) {
      return t('clozeBadge');
    }
    const foundCustom = customNoteTypes.find((m) => `model:${m.id}` === selectedPreset);
    if (foundCustom) {
      return foundCustom.name;
    }
    return t('notePresetBasicTitle');
  }, [
    front,
    isEditMode,
    selectedPreset,
    needsClozeSaveConversion,
    editingCardData,
    isCloze,
    customNoteTypes,
    resolvedLang,
  ]);

  const filteredDecks = useMemo(() => {
    const q = deckSearchQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) => d.name.toLowerCase().includes(q) || d.fullName.toLowerCase().includes(q)
    );
  }, [decks, deckSearchQuery]);

  const currentDeck = useMemo(() => {
    return decks.find((d) => d.id === selectedDeckId) || decks[0] || { id: '1', name: 'Default', fullName: 'Default' };
  }, [decks, selectedDeckId]);

  const tagAutocompleteMatches = useMemo(() => {
    const q = tagInput.trim().toLowerCase();
    if (!q) return [];
    return libraryAllTags
      .filter((tItem) => tItem.toLowerCase().includes(q) && !tags.includes(tItem))
      .slice(0, 8);
  }, [libraryAllTags, tagInput, tags]);

  // Layered Escape: when the unsaved-changes confirmation dialog is open, Esc dismisses only the confirmation dialog
  useEffect(() => {
    if (!quickAddOpen || !confirmDiscardOpen) return;
    const onConfirmEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setConfirmDiscardOpen(false);
      }
    };
    window.addEventListener('keydown', onConfirmEsc, true);
    return () => window.removeEventListener('keydown', onConfirmEsc, true);
  }, [quickAddOpen, confirmDiscardOpen]);

  // Global keyboard shortcuts inside CardEditorModal (Space to flip in Preview mode, Escape to return to Edit mode)
  useEffect(() => {
    if (!quickAddOpen || ioEditorOpen || confirmDiscardOpen) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (editorMode === 'preview') {
        const target = e.target as HTMLElement | null;
        const isInput =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable);
        if (!isInput && (e.key === ' ' || e.key === 'Enter') && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          setPreviewFlipped((prev) => !prev);
        } else if (!isInput && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          // 遮挡卡没有编辑态，Esc 应该关掉弹窗而不是切到一个不存在的编辑页。
          if (readOnlyImageOcclusion) handleAttemptClose();
          else setEditorMode('edit');
        }
      }
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [quickAddOpen, ioEditorOpen, confirmDiscardOpen, editorMode, readOnlyImageOcclusion]);

  const presence = usePresence(quickAddOpen, 120);
  if (!presence.mounted) return null;

  const handleAttemptClose = () => {
    if (confirmDiscardOpen) {
      setConfirmDiscardOpen(false);
      setConfirmDiscardAction('close');
      return;
    }
    if (hasChanges) {
      setConfirmDiscardAction('close');
      setConfirmDiscardOpen(true);
    } else {
      appActions.closeCardEditor();
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      handleAttemptClose();
    }
  };

  const handleAddTag = () => {
    const clean = tagInput.trim();
    if (clean && !tags.includes(clean)) {
      setTags([...tags, clean]);
      setTagInput('');
      setShowTagInput(false);
    }
  };

  // 摘要里显示真实遮罩数。occlusions 是 Anki 原生指令串，一个遮罩 = 一个
  // `image-occlusion:rect:` 片段；卡数恒为 1 —— 同一 ordinal 的全部遮罩共用一个
  // 挖空组，Anki 只出一张卡（实测，见 edit_service._quick_add_image_occlusion）。
  const ioMaskCount = ioPayload
    ? (ioPayload.occlusions.match(/image-occlusion:rect:/g) || []).length
    : 0;

  // 兜底：即使某个入口漏了过滤（或状态里残留了旧的选中项），也不允许从
  // 「选择卡型」这条路建出 IO 笔记。新建态下当前卡型的字段就是 front/back +
  // additionalFields 三组拼起来的集合，IO 卡型必然同时含 Occlusion 与 Image。
  const isIoModelSelected =
    !isEditMode &&
    !IMAGE_OCCLUSION_AUTHORING_ENABLED &&
    isImageOcclusionNoteFields([
      frontFieldName,
      backFieldName,
      ...Object.keys(additionalFields),
    ]);

  const canSubmit = !readOnlyImageOcclusion && !isIoModelSelected && (
    activeMcqCreateMode
      ? mcqValidationError === null
      : isMultiFieldEdit
      ? noteFieldOrder.some((k) => Boolean((allFieldsMap[k] || '').trim()))
      : (IMAGE_OCCLUSION_AUTHORING_ENABLED && Boolean(ioPayload?.occlusions)) || Boolean(front.trim())
  );

  // 连续制卡：保存成功后保留窗口，清空正文，保留牌组、卡型与标签。
  const resetComposerForNextCard = () => {
    setFront('');
    setBack('');
    setMcqQuestionText('');
    setMcqOptionsText('');
    setMcqAnswerIndices([]);
    setMcqExplanationText('');
    setMcqPreviewSelected([]);
    setMcqPreviewSubmitted(false);
    setAdditionalFields({});
    setAllFieldsMap({});
    setNoteFieldOrder([]);
    setOriginalFieldsMap({});
    setIoPayload(null);
    setEditorMode('edit');
    setPreviewFlipped(false);
    setPreviewClozeOrd(1);
    setPreviewReverseDir('forward');
    setBackendDupCount(0);
    setBackendDupPreview('');
    setTagInput('');
    setShowTagInput(false);
    setConfirmDiscardOpen(false);
    setDeckDropdownOpen(false);
    setNoteTypeDropdownOpen(false);
    setOriginalSnapshot({
      front: '',
      back: '',
      tags,
      deckId: selectedDeckId,
    });
    setFrontFocusRequest((n) => n + 1);
  };

  const handleSubmit = async (): Promise<boolean> => {
    // 双保险：即使某个快捷键/按钮漏了禁用，也绝不能把只读的遮挡卡写回去；
    // 同步 ref 互斥锁防止极速双击或连按 Cmd+Enter 在 React 重渲染前触发重复建卡。
    if (readOnlyImageOcclusion || isIoModelSelected || !canSubmit || submitting) return false;
    if (submittingRef.current) return false;
    submittingRef.current = true;
    setSubmitting(true);
    applyFormatting('cloze');

    // 若标签输入框仍有未按回车的草稿，保存时自动合入本次标签，避免静默丢失。
    const pendingTagTokens = tagInput
      .split(/[\s,，]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const effectiveTags =
      pendingTagTokens.length > 0
        ? Array.from(new Set([...tags, ...pendingTagTokens]))
        : tags;
    if (pendingTagTokens.length > 0) {
      setTags(effectiveTags);
      setTagInput('');
      setShowTagInput(false);
    }

    try {
      if (isEditMode && editingCardData) {
        const mergedFields: Record<string, string> = {};
        if (isMultiFieldEdit) {
          for (const k of noteFieldOrder) {
            mergedFields[k] = (allFieldsMap[k] ?? '').trim();
          }
          for (const [k, v] of Object.entries(allFieldsMap)) {
            if (!(k in mergedFields)) mergedFields[k] = (v ?? '').trim();
          }
        } else {
          for (const [k, v] of Object.entries(additionalFields)) {
            mergedFields[k] = v.trim();
          }
          mergedFields[frontFieldName] = front.trim();
          mergedFields[backFieldName] = back.trim();
        }

        // 原生 Image Occlusion 笔记的 Occlusion/Image 是结构化字段，不能把编辑器里的
        // 文本直接塞回去（那会把 SVG 覆盖层写成一段 HTML）。按字段名精确回填。
        // 遮挡载荷只在 authoring 开关打开时可能存在；关掉时连残留状态都不许写回。
        if (IMAGE_OCCLUSION_AUTHORING_ENABLED && ioPayload) {
          const keyOf = (name: string) =>
            Object.keys(mergedFields).find((k) => k.trim().toLowerCase() === name);
          const occlKey = keyOf('occlusion');
          const imgKey = keyOf('image');
          const headerKey = keyOf('header');
          if (occlKey) mergedFields[occlKey] = ioPayload.occlusions;
          if (imgKey) mergedFields[imgKey] = ioPayload.image;
          if (headerKey) mergedFields[headerKey] = ioPayload.header;
        }

        const formattedFront = (mergedFields[frontFieldName] ?? front).trim();
        const formattedBack = (mergedFields[backFieldName] ?? back).trim();

        const savedOk = await appActions.saveCardEdits({
          cardId: editingCardData.id,
          noteId: editingCardData.noteId,
          deckId: currentDeck.id,
          deckName: currentDeck.name,
          front: formattedFront,
          back: formattedBack,
          tags: effectiveTags,
          fields: mergedFields,
        });
        return savedOk;
      } else if (activeMcqCreateMode) {
        const customModelId = selectedPreset.startsWith('model:')
          ? selectedPreset.slice('model:'.length)
          : undefined;
        const matchedMcqModel = customNoteTypes.find(
          (m) => m.mcqMode === activeMcqCreateMode
        );
        const notePreset =
          activeMcqCreateMode === 'multiple' ? 'mcq_multiple' : 'mcq_single';
        const questionClean = mcqQuestionText.trim();
        const optionsClean = parsedMcqOptions.join('\n');
        const explanationClean = mcqExplanationText.trim();

        const savedOk = await appActions.quickAddCard({
          deckId: currentDeck.id,
          deckName: currentDeck.name,
          front: questionClean,
          back: explanationClean,
          tags: effectiveTags,
          modelId: customModelId || matchedMcqModel?.id || undefined,
          createReverseCard: false,
          notePreset,
          fields: {
            Question: questionClean,
            Options: optionsClean,
            Answer: mcqAnswerFormatted,
            Explanation: explanationClean,
          },
        });

        if (savedOk) {
          if (continuousCardCreation) {
            resetComposerForNextCard();
          } else {
            setAppState({ quickAddOpen: false });
          }
        }
        return savedOk;
      } else {
        const formattedFront = front.trim();
        const formattedBack = back.trim();
        const customModelId = selectedPreset.startsWith('model:')
          ? selectedPreset.slice('model:'.length)
          : undefined;
        const extraClean: Record<string, string> = {};
        for (const [k, v] of Object.entries(additionalFields)) {
          if (v.trim()) extraClean[k] = v.trim();
        }

        const savedOk = await appActions.quickAddCard({
          deckId: currentDeck.id,
          deckName: currentDeck.name,
          front: formattedFront,
          back: formattedBack,
          tags: effectiveTags,
          modelId: customModelId,
          createReverseCard: selectedPreset === 'reversed',
          fields: Object.keys(extraClean).length > 0 ? extraClean : undefined,
          // 有遮挡载荷时后端走原生 Image Occlusion 分支，front/back 不参与建卡。
          imageOcclusion: IMAGE_OCCLUSION_AUTHORING_ENABLED && ioPayload
            ? { ...ioPayload, backExtra: formattedBack }
            : undefined,
        });

        if (savedOk) {
          if (continuousCardCreation) {
            resetComposerForNextCard();
          } else {
            setAppState({ quickAddOpen: false });
          }
        }
        return savedOk;
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOpenInNativeEditor = async () => {
    if (!isEditMode || !editingCardData || submitting || nativeOpenPendingRef.current) return;
    const targetCard = { id: editingCardData.id, noteId: editingCardData.noteId };
    if (!readOnlyImageOcclusion && hasChanges) {
      if (!canSubmit) {
        setConfirmDiscardAction('nativeEditor');
        setConfirmDiscardOpen(true);
        return;
      }
      const savedOk = await handleSubmit();
      if (!savedOk) return;
    }
    nativeOpenPendingRef.current = true;
    setSubmitting(true);
    try {
      await appActions.openNativeCardEditor(targetCard);
    } finally {
      nativeOpenPendingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleJumpToDuplicateInLibrary = () => {
    const queryStr = duplicateSearchTerm;
    setAppState({
      quickAddOpen: false,
      editingCardData: null,
      activeTab: 'library',
      inReviewMode: false,
    });
    appActions.searchLibraryDebounced({
      query: queryStr,
      status: 'all',
      difficulty: 'all',
      flag: 'all',
      tag: 'all',
      deckId: 'all',
    });
  };

  const modalBg = isDark
    ? 'bg-[#171821] border-[#2C2E3C] text-white'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)]';

  const cardBorder = isDark ? 'border-[#2B2D3A]' : 'border-[#EAEAEA]';
  const inputBg = isDark ? 'bg-[#13141C]' : 'bg-[#FAFAFC]';

  return (
    <div
      data-state={presence.state}
      className="fixed inset-0 z-50 bg-black/52 flex items-center justify-center p-3 sm:p-6 select-none ui-modal-backdrop modal-contain-scroll"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-editor-title"
    >
      <div
        data-state={presence.state}
        className={`w-full max-w-[820px] max-h-[90vh] rounded-2xl border shadow-[0_24px_70px_rgba(0,0,0,0.32)] flex flex-col overflow-hidden ui-modal-panel relative ${modalBg}`}
      >
        {/* Header Bar */}
        <div className={`h-14 px-5 border-b flex items-center justify-between gap-2 shrink-0 ${cardBorder}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Modal Title */}
            <span id="card-editor-title" className="font-bold text-[15px] tracking-tight shrink-0 flex items-center gap-2">
              {isEditMode ? (
                <svg className="w-4 h-4 text-[var(--brand-text)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-[var(--brand-text)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
                </svg>
              )}
              <span>{isEditMode ? t('editCardTitle') : t('newCardModalTitle')}</span>
            </span>

            {/* Deck Selector Popover Trigger */}
            <div ref={deckDropdownRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDeckDropdownOpen((prev) => !prev);
                  setNoteTypeDropdownOpen(false);
                }}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isDark
                    ? 'border-[#343644] bg-[#21222E] hover:border-[var(--brand-border)] text-[#D8D8E0]'
                    : 'border-[#E0E0E6] bg-[#F4F4F6] hover:border-[var(--brand-border)] text-[#3A3A3C]'
                }`}
              >
                <svg className="w-3.5 h-3.5 opacity-70 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                </svg>
                <Tooltip variant="compact" content={currentDeck.name} onlyWhenTruncated>
                  <span className="max-w-[125px] truncate">{currentDeck.name}</span>
                </Tooltip>
                <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {/* Deck Selector Popover Menu */}
              {deckDropdownOpen && (
                <div
                  className={`absolute start-0 top-8.5 z-50 w-[240px] rounded-xl border shadow-xl p-1.5 space-y-1 ${
                    isDark ? 'bg-[#1F202A] border-[#343646]' : 'bg-white border-[#E5E5EA]'
                  }`}
                >
                  <div className="px-2 pt-1 pb-1.5">
                    <input
                      type="text"
                      value={deckSearchQuery}
                      onChange={(e) => setDeckSearchQuery(e.target.value)}
                      placeholder={t('searchPlaceholder')}
                      className={`w-full h-7 px-2 rounded-lg border text-[11px] focus:outline-none focus:border-[var(--brand)] ${
                        isDark ? 'bg-[#13141C] border-[#343644]' : 'bg-[#F4F4F6] border-[#E5E5EA]'
                      }`}
                      autoFocus
                    />
                  </div>
                  <div className="max-h-[180px] overflow-y-auto space-y-0.5">
                    {filteredDecks.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSelectedDeckId(d.id);
                          setDeckDropdownOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                          d.id === selectedDeckId
                            ? 'bg-[var(--brand)] text-white font-medium'
                            : isDark
                            ? 'hover:bg-white/5 text-[#D1D1D8]'
                            : 'hover:bg-black/5 text-[#3A3A3C]'
                        }`}
                      >
                        <Tooltip variant="compact" content={d.name} onlyWhenTruncated>
                          <span className="truncate">{d.name}</span>
                        </Tooltip>
                        {d.id === selectedDeckId && (
                          <svg className="w-3 h-3 text-white shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Note Type / Creation Mode Selector Popover */}
            <div ref={noteTypeDropdownRef} className="relative shrink-0">
              <Tooltip variant="compact" content={activePresetLabel} onlyWhenTruncated>
                <button
                  type="button"
                  data-guide-anchor="quickAdd.noteType"
                  onClick={() => {
                    if (!isEditMode) {
                      setNoteTypeDropdownOpen((prev) => !prev);
                      setDeckDropdownOpen(false);
                    }
                  }}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                    isEditMode ? 'cursor-default' : 'cursor-pointer'
                  } ${
                    front.includes('anki-io-wrap') || needsClozeSaveConversion
                      ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35'
                      : isCloze || selectedPreset === 'reversed'
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand-border)]'
                      : isDark
                      ? 'border-[#343644] bg-[#21222E] hover:border-[var(--brand-border)] text-[#D8D8E0]'
                      : 'border-[#E0E0E6] bg-[#F4F4F6] hover:border-[var(--brand-border)] text-[#3A3A3C]'
                  }`}
                >
                  <span className={`${needsClozeSaveConversion ? 'max-w-[220px]' : 'max-w-[140px]'} truncate`}>
                    {activePresetLabel}
                  </span>
                  {!isEditMode && (
                    <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  )}
                </button>
              </Tooltip>

              {!isEditMode && noteTypeDropdownOpen && (
                <div
                  className={`absolute start-0 top-8.5 z-50 w-[265px] rounded-xl border shadow-xl p-1.5 space-y-1 ${
                    isDark ? 'bg-[#1F202A] border-[#343646]' : 'bg-white border-[#E5E5EA]'
                  }`}
                >
                  {(
                    [
                      {
                        id: 'basic',
                        title: t('notePresetBasicTitle'),
                        desc: t('notePresetBasicDesc'),
                      },
                      {
                        id: 'reversed',
                        title: t('notePresetReversedTitle'),
                        desc: t('notePresetReversedDesc'),
                      },
                      {
                        id: 'cloze',
                        title: t('notePresetClozeTitle'),
                        desc: t('notePresetClozeDesc'),
                      },
                      {
                        id: 'mcq_single',
                        title: t('notePresetMcqSingleTitle'),
                        desc: t('notePresetMcqSingleDesc'),
                      },
                      {
                        id: 'mcq_multiple',
                        title: t('notePresetMcqMultipleTitle'),
                        desc: t('notePresetMcqMultipleDesc'),
                      },
                    ] as const
                  ).map((opt) => {
                    const isSel = selectedPreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectNotePreset(opt.id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-start cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-[var(--brand)] text-white'
                            : isDark
                            ? 'hover:bg-white/5 text-[#D1D1D8]'
                            : 'hover:bg-black/5 text-[#3A3A3C]'
                        }`}
                      >
                        <div className="text-[12px] font-semibold flex items-center justify-between">
                          <span>{opt.title}</span>
                          {isSel && <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.4} />}
                        </div>
                        <div className={`text-[10px] mt-0.5 ${isSel ? 'text-white/80' : 'text-[#8E8E93]'}`}>
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}

                  {customNoteTypes.filter((m) => m.fields.length > 2 && !m.mcqMode).length > 0 && (
                    <>
                      <div className="my-1 border-t border-black/5 dark:border-white/5" />
                      {customNoteTypes
                        .filter((m) => m.fields.length > 2 && !m.mcqMode)
                        .map((m) => {
                          const pKey = `model:${m.id}`;
                          const isSel = selectedPreset === pKey;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSelectNotePreset(pKey, m)}
                              className={`w-full px-2.5 py-1.5 rounded-lg text-start cursor-pointer transition-colors ${
                                isSel
                                  ? 'bg-[var(--brand)] text-white'
                                  : isDark
                                  ? 'hover:bg-white/5 text-[#D1D1D8]'
                                  : 'hover:bg-black/5 text-[#3A3A3C]'
                              }`}
                            >
                              <div className="text-[12px] font-semibold flex items-center justify-between">
                                <Tooltip variant="compact" content={m.name} onlyWhenTruncated>
                                  <span className="truncate">{m.name}</span>
                                </Tooltip>
                                <span className={`text-[10px] font-mono ${isSel ? 'text-white/80' : 'text-[#8E8E93]'}`}>
                                  {m.fields.length}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Action & Close Buttons: Single Unified Cycling Button (View <-> Edit) + Close */}
          <div className="flex items-center gap-2 shrink-0">
          {/* 遮挡卡没有编辑态，这个「预览 / 返回编辑」开关对它没有意义 */}
          {!readOnlyImageOcclusion && (
            <button
              type="button"
              onClick={() => {
                setEditorMode((prev) => {
                  const next = prev === 'edit' ? 'preview' : 'edit';
                  if (next === 'preview') setPreviewFlipped(false);
                  return next;
                });
              }}
              className={`h-7 px-3 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                editorMode === 'preview'
                  ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)]'
                  : isDark
                  ? 'border-[#343644] bg-[#21222E] hover:border-[var(--brand-border)] text-[#D8D8E0]'
                  : 'border-[#E0E0E6] bg-[#F4F4F6] hover:border-[var(--brand-border)] text-[#3A3A3C]'
              }`}
            >
              {editorMode === 'preview' ? (
                <>
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  <span>{t('editBtnShort')}</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>{t('previewCardBtn')}</span>
                  {generatedCardCount > 1 && (
                    <span className="px-1 rounded text-[9px] font-mono font-bold bg-[var(--brand-soft-strong)] text-[var(--brand-text)]">
                      ×{generatedCardCount}
                    </span>
                  )}
                </>
              )}
            </button>
            )}

            <Tooltip variant="compact" content={t('close')} shortcut="Esc" side="bottom">
              <button
                type="button"
                onClick={handleAttemptClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 text-xs cursor-pointer transition-colors"
                aria-label={t('close')}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </div>
        </div>

        {/* 图片遮挡卡：只读提示。卡片本体照常走下面的预览态，可翻面，不提供任何写入口。 */}
        {readOnlyImageOcclusion && (
          <div
            className={`mx-4 sm:mx-6 mt-4 px-4 py-3 rounded-xl border flex items-start gap-3 ${
              isDark
                ? 'bg-[#F59E0B]/10 border-[#F59E0B]/35 text-[#F5D08B]'
                : 'bg-[#FFF8E6] border-[#F59E0B]/35 text-[#8A5A00]'
            }`}
            role="status"
          >
            <svg className="w-4 h-4 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16.5v.01" />
            </svg>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold">
                {t('ioEditUnsupportedTitle')}
              </div>
              <div className="text-[11px] leading-relaxed mt-0.5 opacity-80">
                {t('ioEditUnsupportedSub')}
              </div>
            </div>
          </div>
        )}

        {/* Modal Body: Either Two Tower WYSIWYG Editor Blocks OR Reviewer-Grade Live Card Preview */}
        {editorMode === 'edit' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* Real-time Duplicate Warning Banner */}
            {effectiveDuplicateCount > 0 && (
              <div className="px-3.5 py-2.5 rounded-xl border bg-[var(--status-warning-soft)] border-[var(--status-warning)]/40 text-[var(--status-warning)] flex items-center justify-between gap-3 text-[12px] animate-in fade-in duration-150">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangleIcon className="w-4 h-4" />
                  <span className="font-medium truncate">
                    {t('duplicateDetectedBanner', { n: effectiveDuplicateCount })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleJumpToDuplicateInLibrary}
                  className="px-2.5 py-1 rounded-lg bg-[var(--status-warning)] text-white text-[11px] font-semibold shrink-0 cursor-pointer hover:opacity-90"
                >
                  {t('viewInLibraryBtn')}
                </button>
              </div>
            )}

            {!readOnlyImageOcclusion && clozeSpanCount >= 2 && (() => {
              const splitCardCount =
                clozeGroupingMode === 'split' && clozeOrdinals.length > 1
                  ? clozeOrdinals.length
                  : clozeSpanCount;
              return (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    isDark
                      ? 'bg-[#1D1E2A]/85 border-[#2E3040]'
                      : 'bg-[#F7F8FA] border-[#E6E8EF]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold flex items-center gap-1.5">
                      <span>{t('clozeModeLabel')}</span>
                      <span className="text-[11px] font-normal text-[#8E8E93]">
                        · {clozeGroupingMode === 'combined'
                          ? t('clozeModeCombinedHint')
                          : t('clozeModeSplitHint', { n: splitCardCount })}
                      </span>
                    </div>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t('clozeModeLabel')}
                    className={`h-7 p-0.5 rounded-lg border inline-flex items-center gap-0.5 shrink-0 ${
                      isDark ? 'bg-[#14151E] border-[#2E3040]' : 'bg-white border-[#E4E4EA]'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={clozeGroupingMode === 'combined'}
                      onClick={() => handleSwitchClozeMode('combined')}
                      className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                        clozeGroupingMode === 'combined'
                          ? 'bg-[var(--brand)] text-white shadow-2xs'
                          : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                      }`}
                    >
                      {t('clozeModeCombinedOption')}
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={clozeGroupingMode === 'split'}
                      onClick={() => handleSwitchClozeMode('split')}
                      className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                        clozeGroupingMode === 'split'
                          ? 'bg-[var(--brand)] text-white shadow-2xs'
                          : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                      }`}
                    >
                      {t('clozeModeSplitOption', { n: splitCardCount })}
                    </button>
                  </div>
                </div>
              );
            })()}

            {isMultiFieldEdit ? (
              (() => {
                // 按打开弹窗时的字段快照 + 主字段分组，避免编辑过程中因清空/首字符输入而跨区卸载重挂载编辑器
                const isPrimarySectionField = (k: string) =>
                  k === frontFieldName ||
                  k === backFieldName ||
                  Boolean((originalFieldsMap[k] || '').trim());
                const populatedFieldKeys = noteFieldOrder.filter(isPrimarySectionField);
                const emptyFieldKeys = noteFieldOrder.filter((k) => !isPrimarySectionField(k));

                const renderNoteField = (fKey: string) => {
                  const fVal = allFieldsMap[fKey] || '';
                  const isPrimaryRich = fKey === frontFieldName || fKey === backFieldName;
                  if (isPrimaryRich) {
                    const roleLabel =
                      fKey === frontFieldName
                        ? `${fKey} (${t('cardFrontLabel')})`
                        : `${fKey} (${t('cardBackLabel')})`;
                    return (
                      <TowerWysiwygEditor
                        key={fKey}
                        label={roleLabel}
                        badge={fKey === frontFieldName ? t('requiredBadge') : undefined}
                        value={fVal}
                        onChange={(val) => {
                          setAllFieldsMap((prev) => ({ ...prev, [fKey]: val }));
                          if (fKey === frontFieldName) setFront(val);
                          if (fKey === backFieldName) setBack(val);
                        }}
                        placeholder={t('editorBackPlaceholder')}
                        minHeight={115}
                        isDark={isDark}
                        accentColor={brandHex}
                        mediaBaseUrl={effectiveMediaBaseUrl}
                        onPasteImage={appActions.pasteImageFromClipboard}
                        onKeyDownShortcut={handleEditorKeyDown}
                        showCloze={true}
                        clozeMode={clozeGroupingMode}
                        nextClozeOrd={nextSplitClozeOrd}
                        onOpenImageOcclusion={
                          IMAGE_OCCLUSION_AUTHORING_ENABLED && fKey === frontFieldName
                            ? () => setIoEditorOpen(true)
                            : undefined
                        }
                        hasImageOcclusion={
                          fKey === frontFieldName ? fVal.includes('anki-io-wrap') : false
                        }
                      />
                    );
                  }

                  const isMultiLineOrHtml =
                    fVal.length > 80 ||
                    fVal.includes('\n') ||
                    /<(?:table|div|p|ul|ol|img|br)\b/i.test(fVal);

                  return (
                    <div key={fKey} className="space-y-1.5">
                      <label className="block text-[12px] font-semibold text-[#6E6E73] dark:text-[#A0A2B2]">
                        {fKey}
                      </label>
                      {isMultiLineOrHtml ? (
                        <textarea
                          rows={3}
                          value={fVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAllFieldsMap((prev) => ({ ...prev, [fKey]: val }));
                            setAdditionalFields((prev) => ({ ...prev, [fKey]: val }));
                          }}
                          className={`w-full py-2 px-3 rounded-xl border text-[13px] leading-relaxed focus:outline-none focus:border-[var(--brand)] resize-y ${inputBg} ${cardBorder}`}
                        />
                      ) : (
                        <input
                          type="text"
                          value={fVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAllFieldsMap((prev) => ({ ...prev, [fKey]: val }));
                            setAdditionalFields((prev) => ({ ...prev, [fKey]: val }));
                          }}
                          className={`w-full h-9 px-3 rounded-xl border text-[13px] focus:outline-none focus:border-[var(--brand)] ${inputBg} ${cardBorder}`}
                        />
                      )}
                    </div>
                  );
                };

                return (
                  <div className="space-y-4">
                    {populatedFieldKeys.map((fKey) => renderNoteField(fKey))}

                    {emptyFieldKeys.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setShowMoreFields((prev) => !prev)}
                          className="text-[12px] font-semibold text-[var(--brand-text)] hover:underline flex items-center gap-1.5 cursor-pointer"
                        >
                          <ChevronRightIcon
                            className={`w-3.5 h-3.5 transition-transform duration-150 ${
                              showMoreFields ? 'rotate-90' : 'rtl:rotate-180'
                            }`}
                            strokeWidth={2.3}
                          />
                          <span>{t('moreFieldsBtn', { n: emptyFieldKeys.length })}</span>
                        </button>

                        {showMoreFields && (
                          <div className="mt-3 space-y-3 ps-2.5 border-s-2 border-[var(--brand-border)]">
                            {emptyFieldKeys.map((fKey) => renderNoteField(fKey))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : activeMcqCreateMode ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12px] font-semibold text-[#6E6E73] dark:text-[#A0A2B2]">
                      {t('mcqEditorQuestionLabel')}
                    </label>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10px] font-semibold">
                      {t('requiredBadge')}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={mcqQuestionText}
                    onChange={(e) => {
                      setMcqQuestionText(e.target.value);
                      setMcqPreviewSubmitted(false);
                    }}
                    placeholder={t('mcqEditorQuestionPlaceholder')}
                    className={`w-full py-2.5 px-3 rounded-xl border text-[13.5px] leading-relaxed focus:outline-none focus:border-[var(--brand)] resize-y ${inputBg} ${cardBorder}`}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12px] font-semibold text-[#6E6E73] dark:text-[#A0A2B2]">
                      {t('mcqEditorOptionsLabel')}
                    </label>
                    <span className="text-[11px] text-[#8E8E93]">
                      {t('mcqEditorOptionsCountHint', { count: parsedMcqOptions.length })}
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    value={mcqOptionsText}
                    onChange={(e) => {
                      setMcqOptionsText(e.target.value);
                      setMcqPreviewSelected([]);
                      setMcqPreviewSubmitted(false);
                    }}
                    placeholder={t('mcqEditorOptionsPlaceholder')}
                    className={`w-full py-2.5 px-3 rounded-xl border text-[13px] leading-relaxed focus:outline-none focus:border-[var(--brand)] resize-y ${inputBg} ${cardBorder}`}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12px] font-semibold text-[#6E6E73] dark:text-[#A0A2B2]">
                      {t('mcqEditorAnswerLabel')}
                    </label>
                    <span className="text-[11px] font-mono text-[var(--brand-text)]">
                      {mcqAnswerFormatted || t('mcqEditorAnswerUnset')}
                    </span>
                  </div>
                  {parsedMcqOptions.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {parsedMcqOptions.map((optText, idx) => {
                        const letter = String.fromCharCode(65 + (idx % 26));
                        const isChecked = validMcqAnswerIndices.includes(idx);
                        return (
                          <button
                            key={`${idx}-${optText.slice(0, 16)}`}
                            type="button"
                            onClick={() => {
                              setMcqPreviewSubmitted(false);
                              if (activeMcqCreateMode === 'single') {
                                setMcqAnswerIndices([idx]);
                              } else {
                                setMcqAnswerIndices((prev) =>
                                  prev.includes(idx)
                                    ? prev.filter((x) => x !== idx)
                                    : [...prev, idx].sort((a, b) => a - b)
                                );
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-medium flex items-center gap-1.5 max-w-[230px] cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-[var(--status-success-soft)] border-[var(--status-success)] text-[var(--status-success-text)]'
                                : `${inputBg} ${cardBorder} text-[var(--text-secondary)] hover:border-[var(--brand)]`
                            }`}
                          >
                            <span className="font-mono font-bold shrink-0">{letter}</span>
                            <span className="truncate">{optText.replace(/<[^>]+>/g, '')}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[11.5px] text-[#8E8E93]">
                      {t('mcqEditorNeedTwoOptions')}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-semibold text-[#6E6E73] dark:text-[#A0A2B2]">
                    {t('mcqEditorExplanationLabel')}
                  </label>
                  <textarea
                    rows={3}
                    value={mcqExplanationText}
                    onChange={(e) => setMcqExplanationText(e.target.value)}
                    placeholder={t('mcqEditorExplanationPlaceholder')}
                    className={`w-full py-2.5 px-3 rounded-xl border text-[13px] leading-relaxed focus:outline-none focus:border-[var(--brand)] resize-y ${inputBg} ${cardBorder}`}
                  />
                </div>

                {mcqValidationError && hasAnyEditorContent && (
                  <div className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-soft)] px-3 py-2 text-[12px] text-[var(--status-warning-text)]">
                    {mcqValidationError}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Front WYSIWYG Box (Tower Editor — with Image Occlusion integrated in toolbar row) */}
                {IMAGE_OCCLUSION_AUTHORING_ENABLED && ioPayload ? (
                  /* 遮挡模式：正面不再是自由文本，而是对已生成遮挡的摘要。
                     直接展示一张原生 Image Occlusion 笔记的承诺：整图 1 张卡。 */
                  <div className={`rounded-xl border p-3.5 space-y-2.5 ${inputBg} ${cardBorder}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12px] font-semibold flex items-center gap-2">
                        <span>{t('ioButtonLabel')}</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10px] font-semibold">
                          {t('ioNativeBadge')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIoEditorOpen(true)}
                          className="text-[11px] font-semibold text-[var(--brand-text)] hover:underline cursor-pointer"
                        >
                          {t('ioReeditBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIoPayload(null)}
                          className="text-[11px] font-semibold text-[var(--status-danger)] hover:underline cursor-pointer"
                        >
                          {t('ioRemoveBtn')}
                        </button>
                      </div>
                    </div>
                    {ioPayload.header ? (
                      <div className="text-[12px] text-[#6E6E73] dark:text-[#A0A2B2] break-words">
                        {ioPayload.header}
                      </div>
                    ) : null}
                    <div className="text-[11px] text-[#8E8E93]">
                      {t('ioMasksCountSummary', { rects: ioMaskCount, cards: 1 })}
                    </div>
                  </div>
                ) : (
                <TowerWysiwygEditor
                  label={`${frontFieldName} (${t('cardFrontLabel')})`}
                  badge={t('requiredBadge')}
                  value={front}
                  onChange={(val) => setFront(val)}
                  placeholder={t('editorFrontPlaceholder', { shortcut: clozeShortcutStr })}
                  minHeight={130}
                  isDark={isDark}
                  accentColor={brandHex}
                  mediaBaseUrl={effectiveMediaBaseUrl}
                  onPasteImage={appActions.pasteImageFromClipboard}
                  onKeyDownShortcut={handleEditorKeyDown}
                  showCloze={true}
                  clozeMode={clozeGroupingMode}
                  nextClozeOrd={nextSplitClozeOrd}
                  focusRequest={frontFocusRequest}
                  onOpenImageOcclusion={
                    IMAGE_OCCLUSION_AUTHORING_ENABLED ? () => setIoEditorOpen(true) : undefined
                  }
                  hasImageOcclusion={front.includes('anki-io-wrap')}
                />
                )}

                {/* Back WYSIWYG Box (Tower Editor) */}
                <TowerWysiwygEditor
                  label={`${backFieldName} (${t('cardBackLabel')})`}
                  badge={
                    selectedPreset === 'reversed' ? t('notePresetReversedTitle') : undefined
                  }
                  value={back}
                  onChange={(val) => setBack(val)}
                  placeholder={t('editorBackPlaceholder')}
                  minHeight={150}
                  isDark={isDark}
                  accentColor={brandHex}
                  mediaBaseUrl={effectiveMediaBaseUrl}
                  onPasteImage={appActions.pasteImageFromClipboard}
                  onKeyDownShortcut={handleEditorKeyDown}
                  showCloze={true}
                  clozeMode={clozeGroupingMode}
                  nextClozeOrd={nextSplitClozeOrd}
                />

                {/* Additional Fields (New card / 2-field presets) */}
                {Object.keys(additionalFields).length > 0 && (() => {
                  const allEntries = Object.entries(additionalFields);
                  const nonEmptyEntries = allEntries.filter(([, v]) => Boolean(v && v.trim()));
                  const emptyEntries = allEntries.filter(([, v]) => !v || !v.trim());
                  const visibleEntries =
                    allEntries.length > 12
                      ? [...nonEmptyEntries, ...emptyEntries.slice(0, 4)]
                      : [...nonEmptyEntries, ...emptyEntries];
                  return (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowMoreFields((prev) => !prev)}
                        className="text-[12px] font-semibold text-[var(--brand-text)] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronRightIcon
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${
                            showMoreFields ? 'rotate-90' : 'rtl:rotate-180'
                          }`}
                          strokeWidth={2.3}
                        />
                        <span>
                          {t('moreFieldsBtn', { n: nonEmptyEntries.length || allEntries.length })}
                        </span>
                      </button>

                      {showMoreFields && (
                        <div className="mt-3 space-y-3 ps-2 border-s-2 border-[var(--brand-border)]">
                          {visibleEntries.map(([fKey, fVal]) => {
                            const isMultiLineOrHtml =
                              fVal.length > 80 || fVal.includes('\n') || /<(?:table|div|p|ul|ol|img|br)\b/i.test(fVal);
                            return (
                              <div key={fKey} className="space-y-1">
                                <label className="block text-[11px] text-[#8E8E93] font-medium">{fKey}</label>
                                {isMultiLineOrHtml ? (
                                  <textarea
                                    rows={3}
                                    value={fVal}
                                    onChange={(e) =>
                                      setAdditionalFields((prev) => ({
                                        ...prev,
                                        [fKey]: e.target.value,
                                      }))
                                    }
                                    className={`w-full py-2 px-3 rounded-xl border text-[13px] leading-relaxed focus:outline-none focus:border-[var(--brand)] resize-y ${inputBg} ${cardBorder}`}
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={fVal}
                                    onChange={(e) =>
                                      setAdditionalFields((prev) => ({
                                        ...prev,
                                        [fKey]: e.target.value,
                                      }))
                                    }
                                    className={`w-full h-9 px-3 rounded-xl border text-[13px] focus:outline-none focus:border-[var(--brand)] ${inputBg} ${cardBorder}`}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* Tags Section */}
            <div className="space-y-2 pt-1">
              <label className="block text-[12px] font-semibold text-[#8E8E93]">
                {t('tagsLabel')}
              </label>

              {/* Active Tags Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((tg) => (
                  <span
                    key={tg}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-medium border ${
                      isDark
                        ? 'bg-[#22232E] border-[#343644] text-[#D8D8E0]'
                        : 'bg-[#F2F2F5] border-[#E2E2E8] text-[#3A3A3C]'
                    }`}
                  >
                    <span>#{tg}</span>
                    <Tooltip variant="compact" content={t('batchRemoveTag')}>
                      <button
                        type="button"
                        onClick={() => setTags(tags.filter((tItem) => tItem !== tg))}
                        aria-label={`${t('batchRemoveTag')} #${tg}`}
                        className="opacity-50 hover:opacity-100 hover:text-[var(--status-danger)] cursor-pointer ms-0.5"
                      >
                        ×
                      </button>
                    </Tooltip>
                  </span>
                ))}

                {/* Tag Input or Add Button */}
                {showTagInput ? (
                  <div className="relative inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        } else if (e.key === 'Escape') {
                          setShowTagInput(false);
                          setTagInput('');
                        }
                      }}
                      placeholder={t('tagFilterLabel')}
                      className={`h-7 px-2.5 rounded-lg border text-[11px] focus:outline-none focus:border-[var(--brand)] ${
                        isDark ? 'bg-[#1C1D26] border-[#343644]' : 'bg-[#FAFAFC] border-[#E0E0E6]'
                      }`}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="btn-primary !h-7 !px-2.5 !text-[11px]"
                    >
                      {t('addTagBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowTagInput(false);
                        setTagInput('');
                      }}
                      className="h-7 px-1.5 text-[12px] text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer"
                    >
                      {t('cancel')}
                    </button>

                    {/* Smart Tag Autocomplete Dropdown */}
                    {tagAutocompleteMatches.length > 0 && (
                      <div
                        className={`absolute start-0 top-8.5 z-50 w-44 max-h-40 overflow-y-auto rounded-xl border shadow-xl p-1 ${
                          isDark ? 'bg-[#1F202A] border-[#343646]' : 'bg-white border-[#E5E5EA]'
                        }`}
                      >
                        {tagAutocompleteMatches.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              if (!tags.includes(st)) {
                                setTags([...tags, st]);
                              }
                              setTagInput('');
                            }}
                            className={`w-full text-start px-2 py-1 text-[11px] font-medium rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isDark
                                ? 'hover:bg-white/10 text-[#D8D8E0]'
                                : 'hover:bg-black/5 text-[#3A3A3C]'
                            }`}
                          >
                            <span className="text-[var(--brand-text)]">#</span>
                            <span className="truncate">{st}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTagInput(true)}
                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                      isDark
                        ? 'border-dashed border-[#343644] hover:border-[var(--brand)] text-[#8E8E93] hover:text-white'
                        : 'border-dashed border-[#D2D2D8] hover:border-[var(--brand)] text-[#6E6E73] hover:text-black'
                    }`}
                  >
                    <span>{t('addTagBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-4 ${
              isDark ? 'bg-[#12131A]' : 'bg-[#F5F6F9]'
            }`}
          >
            {/* Preview Control Bar: Multi-Cloze / Reversed Selector + Question/Answer Side Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Multi-Cloze / Image Occlusion Card Ordinal Selector */}
                {clozeOrdinals.length > 1 && (
                  <div
                    className={`h-7 p-0.5 rounded-lg border flex items-center gap-0.5 ${
                      isDark ? 'bg-[#1A1B24] border-[#2E3040]' : 'bg-white border-[#E4E4EA]'
                    }`}
                  >
                    {clozeOrdinals.map((ord, idx) => {
                      const active = activePreviewClozeOrd === ord;
                      return (
                        <Tooltip key={ord} variant="compact" content={`c${ord}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewClozeOrd(ord);
                              setPreviewFlipped(false);
                            }}
                            className={`h-5.5 px-2 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                              active
                                ? 'bg-[var(--brand)] text-white shadow-2xs'
                                : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                            }`}
                          >
                            {t('clozeCardIndexLabel', { n: idx + 1 })}
                          </button>
                        </Tooltip>
                      );
                    })}
                  </div>
                )}

                {/* Reversed Card Direction Selector */}
                {!isEditMode && selectedPreset === 'reversed' && (
                  <div
                    className={`h-7 p-0.5 rounded-lg border flex items-center gap-0.5 ${
                      isDark ? 'bg-[#1A1B24] border-[#2E3040]' : 'bg-white border-[#E4E4EA]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewReverseDir('forward');
                        setPreviewFlipped(false);
                      }}
                      className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                        previewReverseDir === 'forward'
                          ? 'bg-[var(--brand)] text-white shadow-2xs'
                          : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                      }`}
                    >
                      1 · {frontFieldName} → {backFieldName}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewReverseDir('reverse');
                        setPreviewFlipped(false);
                      }}
                      className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                        previewReverseDir === 'reverse'
                          ? 'bg-[var(--brand)] text-white shadow-2xs'
                          : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                      }`}
                    >
                      2 · {backFieldName} → {frontFieldName}
                    </button>
                  </div>
                )}

                {clozeOrdinals.length <= 1 && (isEditMode || selectedPreset !== 'reversed') && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E93]">
                    <span className="px-2 py-0.5 rounded-md font-medium bg-black/5 dark:bg-white/5 text-[#6E6E73] dark:text-[#A0A2B2]">
                      {currentDeck.name}
                    </span>
                    <span>·</span>
                    <span>{activePresetLabel}</span>
                  </div>
                )}
              </div>

              {/* Question / Answer Side Segmented Toggle */}
              <div
                className={`h-7 p-0.5 rounded-lg border flex items-center gap-0.5 ${
                  isDark ? 'bg-[#1A1B24] border-[#2E3040]' : 'bg-white border-[#E4E4EA]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPreviewFlipped(false)}
                  className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                    !previewFlipped
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] shadow-2xs'
                      : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                  }`}
                >
                  {t('questionSideBadge')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFlipped(true)}
                  className={`h-5.5 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-[background-color,border-color,color,box-shadow] ${
                    previewFlipped
                      ? 'bg-[var(--status-success-soft)] text-[var(--status-success)] shadow-2xs'
                      : 'text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white'
                  }`}
                >
                  {t('answerSideBadge')}
                </button>
              </div>
            </div>

            {/* Reviewer-Grade Flashcard Simulation Stage */}
            <div
              onClick={() => {
                if (!activeMcqCreateMode) setPreviewFlipped((prev) => !prev);
              }}
              className={`flex-1 min-h-[340px] rounded-2xl border p-6 sm:p-8 flex flex-col justify-between transition-[background-color,border-color,box-shadow] ${
                activeMcqCreateMode ? '' : 'cursor-pointer'
              } select-text ui-card-enter ${
                isDark
                  ? 'bg-[#1A1B25] border-[#2A2C3B] shadow-[0_14px_38px_rgba(0,0,0,0.36)]'
                  : 'bg-white border-[#E6E8EF] shadow-[0_10px_30px_rgba(15,23,42,0.05)]'
              }`}
            >
              {/* Top Meta Strip Inside Flashcard */}
              <div className="flex items-center justify-between gap-2 mb-5">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase ${
                      previewFlipped
                        ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                        : 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    }`}
                  >
                    {previewFlipped ? t('answerSideBadge') : t('questionSideBadge')}
                  </span>

                  {clozeOrdinals.length > 1 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-black/5 dark:bg-white/10 text-[#6E6E73] dark:text-[#A0A2B2]">
                      {t('clozeCardIndexLabel', {
                        n: Math.max(1, clozeOrdinals.indexOf(activePreviewClozeOrd) + 1),
                      })}
                    </span>
                  )}
                </div>

                {/* Tags Pills on Card */}
                {tags.length > 0 && (
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    {tags.slice(0, 4).map((tg) => (
                      <span
                        key={tg}
                        className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/5 dark:bg-white/5 text-[#8E8E93]"
                      >
                        #{tg}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Main Card Body */}
              <div className="my-auto flex flex-col items-center justify-center w-full py-2">
                {activeMcqCreateMode ? (
                  <div
                    className="w-full space-y-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <McqReviewCard
                      previewMode
                      mcq={{
                        mode: activeMcqCreateMode,
                        questionHtml:
                          mcqQuestionText.trim() || t('mcqEditorQuestionPlaceholder'),
                        options: (parsedMcqOptions.length > 0
                          ? parsedMcqOptions
                          : ['Option A', 'Option B']
                        ).map((opt, idx) => ({
                          index: idx,
                          html: opt,
                          plain: opt,
                          anchorLast: isAnchoredLastOption(opt),
                        })),
                        correctIndices:
                          validMcqAnswerIndices.length > 0 ? validMcqAnswerIndices : [0],
                        explanationHtml: mcqExplanationText.trim(),
                      }}
                      cardKey={`preview-${activeMcqCreateMode}`}
                      language={resolvedLang}
                      shuffleOptions={false}
                      showShortcutHints={false}
                      selectedIndices={mcqPreviewSelected}
                      submitted={mcqPreviewSubmitted}
                      onSelectOption={(origIndex) => {
                        if (activeMcqCreateMode === 'single') {
                          setMcqPreviewSelected([origIndex]);
                          setMcqPreviewSubmitted(true);
                        } else {
                          setMcqPreviewSelected((prev) =>
                            prev.includes(origIndex)
                              ? prev.filter((x) => x !== origIndex)
                              : [...prev, origIndex]
                          );
                        }
                      }}
                      onConfirmMultiple={() => {
                        if (mcqPreviewSelected.length > 0) {
                          setMcqPreviewSubmitted(true);
                        }
                      }}
                    />
                    {(mcqPreviewSubmitted || mcqPreviewSelected.length > 0) && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setMcqPreviewSelected([]);
                            setMcqPreviewSubmitted(false);
                          }}
                          className="text-[11.5px] font-medium text-[var(--brand-text)] hover:underline cursor-pointer"
                        >
                          {t('mcqPreviewResetBtn')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : compatMode &&
                hasAnyEditorContent &&
                !readOnlyImageOcclusion &&
                !ioPayload &&
                ephemeralPreview?.available &&
                (ephemeralPreview.sandboxFrontHtml || ephemeralPreview.sandboxBackHtml) ? (
                  <SandboxCardFrame
                    variant="preview"
                    minHeightPx={180}
                    cardId={`editor-preview-${editingCardData?.id || 'new'}-${ephemeralPreview.cardOrd || 1}`}
                    cardOrd={ephemeralPreview.cardOrd}
                    frontHtml={ephemeralPreview.sandboxFrontHtml || ''}
                    backHtml={ephemeralPreview.sandboxBackHtml || ''}
                    cssText={ephemeralPreview.sandboxCss || ''}
                    headHtml={ephemeralPreview.sandboxHeadHtml || ''}
                    sandboxFonts={ephemeralPreview.sandboxFonts}
                    mediaHttpBaseUrl={
                      ephemeralPreview.sandboxMediaBaseUrl ||
                      envInfo.mediaHttpBaseUrl ||
                      effectiveMediaBaseUrl
                    }
                    preloadScripts={ephemeralPreview.sandboxPreloadScripts}
                    isFlipped={previewFlipped}
                    isDark={isDark}
                    platform={envInfo.platform}
                  />
                ) : isEditMode &&
                !hasChanges &&
                (editingCardData?.backHtml || (readOnlyImageOcclusion && editingCardData?.frontHtml)) &&
                (readOnlyImageOcclusion || (!isCloze && clozeOrdinals.length === 0)) ? (
                  (() => {
                    const nativeReplace = Boolean((editingCardData as ReviewCardItem).replaceFrontOnFlip);
                    const rawFrontHtml =
                      previewFlipped && readOnlyImageOcclusion
                        ? (editingCardData as ReviewCardItem).frontAnswerHtml || editingCardData.frontHtml || ''
                        : editingCardData.frontHtml || '';
                    const rawBackHtml = editingCardData.backHtml || '';
                    // 复习卡的正/反 HTML 自带对应的 <style>（后端 wrap_card_with_styles
                    // 的产物，正面是 .anki-native-card-front、背面是 .anki-native-card）；
                    // 卡片库 / Cmd+K 来的词库卡没有——后端按卡型下发 cardStyles（背面，揭开隐藏）
                    // 与 cardFrontStyles（正面，保留 display:none），这里按面分别注入。
                    const frontHasStyle = /<style\b[^>]*>[\s\S]*?<\/style\s*>/i.test(rawFrontHtml);
                    const backHasStyle = /<style\b[^>]*>[\s\S]*?<\/style\s*>/i.test(rawBackHtml);
                    const frontCssToInject = frontHasStyle
                      ? ''
                      : injectedFrontCardStyle || injectedCardStyle;
                    const backCssToInject = backHasStyle ? '' : injectedCardStyle;
                    const wrapWithCardStyle = (html: string, css: string, front: boolean): string => {
                      if (!css.trim() || !html || html.includes('anki-native-card')) return html;
                      const rootClass = front
                        ? 'anki-native-card anki-native-card-front'
                        : 'anki-native-card';
                      return `<div class="${rootClass}"><div class="card">${html}</div></div>`;
                    };
                    const nativeFrontHtml = renderMathAndRichHtml(
                      resolveMediaInHtml(
                        wrapWithCardStyle(rawFrontHtml, frontCssToInject, true),
                        effectiveMediaBaseUrl
                      ),
                      !previewFlipped
                    );
                    const nativeBackHtml = renderMathAndRichHtml(
                      resolveMediaInHtml(
                        wrapWithCardStyle(rawBackHtml, backCssToInject, false),
                        effectiveMediaBaseUrl
                      ),
                      false
                    );
                    return (
                      <>
                        {frontCssToInject ? (
                          <style dangerouslySetInnerHTML={{ __html: frontCssToInject }} />
                        ) : null}
                        {backCssToInject && backCssToInject !== frontCssToInject ? (
                          <style dangerouslySetInnerHTML={{ __html: backCssToInject }} />
                        ) : null}
                        {!(previewFlipped && nativeReplace) && (
                          <div
                            className="w-full select-text break-words text-[17px] leading-relaxed"
                            dangerouslySetInnerHTML={{ __html: nativeFrontHtml }}
                          />
                        )}
                        {previewFlipped && rawBackHtml.trim().length > 0 && (
                          <div
                            className={`w-full select-text break-words text-[16px] leading-relaxed ui-answer-reveal ${
                              nativeReplace ? '' : 'mt-6 pt-6 relative'
                            }`}
                          >
                            {!nativeReplace && (
                              <div
                                aria-hidden="true"
                                className={`absolute inset-x-0 top-0 border-t ${cardBorder} ui-divider-reveal`}
                              />
                            )}
                            <div dangerouslySetInnerHTML={{ __html: nativeBackHtml }} />
                          </div>
                        )}
                      </>
                    );
                  })()
                ) : (
                  <>
                    {previewCardContent.hasInjectedFrontCardStyle ? (
                      <style dangerouslySetInnerHTML={{ __html: injectedFrontCardStyle }} />
                    ) : null}
                    {previewCardContent.hasInjectedCardStyle &&
                    injectedCardStyle !== injectedFrontCardStyle ? (
                      <style dangerouslySetInnerHTML={{ __html: injectedCardStyle }} />
                    ) : null}
                    {previewCardContent.rawQ.trim() ? (
                      <div
                        className={`select-text break-words [&_img]:max-h-64 ${
                          previewCardContent.hasInjectedFrontCardStyle
                            ? ''
                            : '[&_img:not([width]):not([height])]:rounded-xl [&_img:not([width]):not([height])]:mx-auto [&_img:not([width]):not([height])]:my-2 '
                        }[&_blockquote]:border-s-[3px] [&_blockquote]:border-[var(--brand)] [&_blockquote]:ps-3 [&_blockquote]:my-2 [&_blockquote]:text-[#8E8E93] [&_blockquote]:italic [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:my-2 [&_pre]:bg-black/5 dark:[&_pre]:bg-white/5 [&_pre]:p-2.5 [&_pre]:rounded-lg [&_pre]:font-mono [&_pre]:text-[13px] ${previewCardContent.questionSizeClass}`}
                        dangerouslySetInnerHTML={{
                          __html: previewCardContent.questionHtml,
                        }}
                      />
                    ) : (
                      <div className="text-[14px] text-[#8E8E93] italic py-8 text-center">
                        {t('editorFrontPlaceholder', { shortcut: clozeShortcutStr })}
                      </div>
                    )}

                    {/* Answer Reveal Section */}
                    {previewFlipped && (
                      <div className="w-full mt-6 pt-6 relative space-y-4 text-start ui-answer-reveal">
                        <div
                          aria-hidden="true"
                          className={`absolute inset-x-0 top-0 border-t ${cardBorder} ui-divider-reveal`}
                        />

                        {previewCardContent.rawA.trim() ? (
                          <div
                            className={`text-[16px] sm:text-[17px] leading-relaxed font-medium select-text break-words [&_img]:max-h-64 ${
                              previewCardContent.hasInjectedCardStyle
                                ? ''
                                : '[&_img:not([width]):not([height])]:rounded-xl [&_img:not([width]):not([height])]:my-2 '
                            }[&_blockquote]:border-s-[3px] [&_blockquote]:border-[var(--brand)] [&_blockquote]:ps-3 [&_blockquote]:my-2 [&_blockquote]:text-[#8E8E93] [&_blockquote]:italic [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:my-2 [&_pre]:bg-black/5 dark:[&_pre]:bg-white/5 [&_pre]:p-2.5 [&_pre]:rounded-lg [&_pre]:font-mono [&_pre]:text-[13px]`}
                            dangerouslySetInnerHTML={{
                              __html: previewCardContent.answerHtml,
                            }}
                          />
                        ) : !isCloze && !front.includes('anki-io-wrap') && !ioPayload ? (
                          <div className="text-[13px] text-[#8E8E93] italic">
                            {t('noBackContentPlaceholder')}
                          </div>
                        ) : null}

                        {/* Additional Custom Fields (Reading / Etymology / Example / Notes) */}
                        {previewCardContent.populatedExtras.length > 0 && (
                          <div className="grid grid-cols-1 gap-2.5 pt-2">
                            {previewCardContent.populatedExtras.map(([fKey, fVal]) => (
                              <div
                                key={fKey}
                                className={`p-3 rounded-xl border text-[13px] ${
                                  isDark
                                    ? 'bg-[#14151E] border-[#282A38]'
                                    : 'bg-[#F8F9FB] border-[#ECEEF4]'
                                }`}
                              >
                                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-text)] mb-1">
                                  {fKey}
                                </div>
                                <div
                                  className="leading-relaxed text-[#3A3A3C] dark:text-[#D5D6E0]"
                                  dangerouslySetInnerHTML={{
                                    __html: renderMathAndRichHtml(
                                      resolveMediaInHtml(fVal, effectiveMediaBaseUrl),
                                      false,
                                      clozeOrdinals.length > 0 ? activePreviewClozeOrd : undefined
                                    ),
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Bottom Recall Prompt / Flip Action Bar inside Flashcard */}
              <div className={`pt-4 mt-4 border-t border-dashed ${cardBorder} flex items-center justify-between gap-2 text-[11px] text-[#8E8E93]`}>
                <span className="truncate">{t('recallPrompt')}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewFlipped((prev) => !prev);
                  }}
                  className="h-7 px-3 rounded-lg font-semibold text-[11px] bg-[var(--brand-soft)] hover:bg-[var(--brand-soft-strong)] text-[var(--brand-text)] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <span>{previewFlipped ? t('questionSideBadge') : t('showAnswerBtn')}</span>
                  {showShortcutHints && (
                    <kbd className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-black/5 dark:bg-white/10">
                      Space
                    </kbd>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer Action Bar */}
        <div
          className={`h-14 px-5 border-t flex items-center justify-between shrink-0 ${cardBorder} ${
            isDark ? 'bg-[#13141C]' : 'bg-[#FAFAFC]'
          }`}
        >
          {/* Left Status (Unsaved changes or pending cloze conversion hint) */}
          <div className="flex items-center gap-3 text-[11px] text-[#8E8E93] min-w-0">
            {!isEditMode && !readOnlyImageOcclusion && (
              <Tooltip variant="compact" content={t('continuousCardCreationHint')} side="top">
                <button
                  type="button"
                  role="switch"
                  aria-checked={continuousCardCreation}
                  disabled={submitting}
                  onClick={() =>
                    appActions.updatePreferences({
                      continuousCardCreation: !continuousCardCreation,
                    })
                  }
                  className={`inline-flex items-center gap-2 shrink-0 cursor-pointer select-none rounded-lg py-1 pe-1 transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                    submitting ? 'opacity-50 cursor-wait' : ''
                  }`}
                >
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                      continuousCardCreation
                        ? 'bg-[var(--brand)]'
                        : isDark
                        ? 'bg-white/20'
                        : 'bg-black/15'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                        continuousCardCreation
                          ? 'ltr:translate-x-3.5 rtl:-translate-x-3.5'
                          : 'ltr:translate-x-0.5 rtl:-translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span
                    className={`font-medium whitespace-nowrap ${
                      continuousCardCreation ? 'text-[var(--brand-text)]' : ''
                    }`}
                  >
                    {t('continuousCardCreation')}
                  </span>
                </button>
              </Tooltip>
            )}
            {!isEditMode && isAnkiNativeEnv() && (
              <>
                <span aria-hidden="true" className="w-px h-3.5 bg-[var(--border-subtle)] shrink-0" />
                <Tooltip variant="compact" content={t('openNativeAddTip')} side="top">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      const deckId = selectedDeckId;
                      appActions.closeCardEditor();
                      void appActions.openNativeDialog('add', { deckId });
                    }}
                    className={`group h-8 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 shrink-0 text-[var(--text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2 ${submitting ? 'opacity-50 cursor-wait' : ''}`}
                  >
                    <span className="whitespace-nowrap">{t('openNativeAddBtn')}</span>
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
            {isEditMode && editingCardData && isAnkiNativeEnv() && (
              <Tooltip variant="compact" content={t('openInNativeEditorTip')} side="top">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleOpenInNativeEditor()}
                  className={`group h-8 px-2 -ms-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 shrink-0 text-[var(--text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2 ${submitting ? 'opacity-50 cursor-wait' : ''}`}
                >
                  <span className="whitespace-nowrap">{t('openInNativeEditorBtn')}</span>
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
            )}
            {isEditMode && needsClozeSaveConversion ? (
              <span className="text-[var(--status-warning)] font-medium flex items-center gap-1.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] shrink-0" />
                <span className="truncate">{t('pendingClozeConvertHint', { count: clozeOrdinals.length })}</span>
              </span>
            ) : (
              isEditMode &&
              hasChanges && (
                <span className="text-[var(--status-warning)] font-medium flex items-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] shrink-0" />
                  <span className="truncate">{t('unsavedChangesBadge')}</span>
                </span>
              )
            )}
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAttemptClose}
              className="btn-secondary !h-9 !px-3.5"
            >
              {readOnlyImageOcclusion ? t('close') : t('cancel')}
            </button>

            {!readOnlyImageOcclusion && (
              <button
                type="button"
                onClick={() => handleSubmit()}
                disabled={!canSubmit || submitting}
                className="btn-primary !h-9 !px-5"
              >
                {submitting && <SpinnerIcon className="w-3.5 h-3.5 motion-safe:animate-spin" />}
                <span>
                  {isEditMode
                    ? t('saveChangesBtn')
                    : t('addToDeckBtn', { deck: currentDeck.name })}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Visual Image Occlusion Studio Modal */}
        <ImageOcclusionEditorModal
          open={IMAGE_OCCLUSION_AUTHORING_ENABLED && ioEditorOpen}
          initialFrontHtml={ioPayload ? ioPayload.previewHtml : front}
          isDark={isDark}
          brandHex={brandHex}
          mediaBaseUrl={effectiveMediaBaseUrl}
          onSaveImageFile={appActions.pasteImageFromClipboard}
          onClose={() => setIoEditorOpen(false)}
          onApply={(payload, cardCount) => {
            setIoPayload(payload);
            setIoEditorOpen(false);
            showToast(t('ioApplyBtn', { cards: cardCount }));
          }}
        />
      </div>

      {/* Unsaved changes confirmation dialog — rendered as sibling of modal panel so backdrop covers the editor border cleanly */}
      {confirmDiscardOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="discard-unsaved-title"
          aria-describedby="discard-unsaved-desc"
          className="fixed inset-0 z-[60] bg-black/32 flex items-center justify-center p-4 ui-modal-backdrop modal-contain-scroll"
        >
          <div
            className="w-full max-w-[380px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] p-5 shadow-[0_20px_56px_rgba(0,0,0,0.24)] ui-modal-panel"
          >
            <h3
              id="discard-unsaved-title"
              className="font-semibold text-[15px] leading-snug tracking-tight text-[var(--text-primary)]"
            >
              {t('discardUnsavedTitle')}
            </h3>
            <p
              id="discard-unsaved-desc"
              className="mt-2 text-[13px] text-[var(--text-secondary)] leading-relaxed"
            >
              {t('discardUnsavedSub')}
            </p>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  setConfirmDiscardAction('close');
                }}
                className="btn-secondary !h-8 !px-3.5 !rounded-lg !text-[12px] focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
              >
                {t('keepEditingBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDiscardAction;
                  const target = editingCardData
                    ? { id: editingCardData.id, noteId: editingCardData.noteId }
                    : null;
                  setConfirmDiscardOpen(false);
                  setConfirmDiscardAction('close');
                  if (action === 'nativeEditor' && target) {
                    void appActions.openNativeCardEditor(target).then((opened) => {
                      if (!opened) appActions.closeCardEditor();
                    });
                  } else {
                    appActions.closeCardEditor();
                  }
                }}
                className="btn-danger-tinted !h-8 !px-3.5 !rounded-lg !text-[12px]"
              >
                {t('discardBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
