import type { McqOptionItem } from '../bridge/pycmd';

const OPTION_PREFIX_RE = /^(?:[A-Za-z][.)、:]|\d{1,2}[.)、:]|[-•])\s+/;
const ANCHOR_LAST_RES = [
  /^(?:以上皆是|以上全[对對错錯]|以上都不[对對]|以上均[不]?[对對正错確]|全[对對错錯]|皆是|均[正不][确確]|都[对對不]).{0,6}$/,
  /^(?:all|none|both|neither)\s+of\s+the\s+above\b/i,
];

/** 判断选项是否属于"以上皆是 / 以上都不对 / All of the above"等应固定置底的兜底选项。 */
export function isAnchoredLastOption(text: string): boolean {
  const plain = text.replace(/<[^>]+>/g, '').trim();
  if (!plain) return false;
  return ANCHOR_LAST_RES.some((re) => re.test(plain));
}

/** 按行解析选择题选项输入，自动剔除空行与冗余的 A./1)/- 前缀。 */
export function parseMcqOptionsInput(raw: string): string[] {
  if (!raw) return [];
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<\/li>\s*<li[^>]*>/gi, '\n');
  const lines = normalized.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const cleaned = line.replace(OPTION_PREFIX_RE, '').trim();
    if (cleaned) out.push(cleaned);
  }
  return out;
}

/**
 * 解析答案字段（支持字母 A-Z、1 基数字或逗号/空格/分号分隔列表），
 * 返回去重升序排列的 0-based 原始选项索引。
 */
export function parseMcqAnswerInput(raw: string, optionCount: number): number[] {
  if (!raw || optionCount <= 0) return [];
  const plain = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .normalize('NFKC')
    .trim()
    .replace(
      /^(?:correct\s+answers?|correct|answers?|key|正确答案|正確答案|参考答案|參考答案|标准答案|標準答案|答案)\s*[:：=]\s*/i,
      ''
    );
  if (!plain) return [];

  const tokens = plain
    .split(/[\s,;，；、/|]+/)
    .map((t) => t.replace(/^[()（）[\]【】'".,。:：]+|[()（）[\]【】'".,。:：]+$/g, '').trim())
    .filter(Boolean);

  const out = new Set<number>();
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      if (token.length > 1 && optionCount <= 9) {
        for (const ch of token) {
          const idx = parseInt(ch, 10) - 1;
          if (idx >= 0 && idx < optionCount) {
            out.add(idx);
          }
        }
      } else {
        const idx = parseInt(token, 10) - 1;
        if (idx >= 0 && idx < optionCount) {
          out.add(idx);
        }
      }
      continue;
    }
    const upper = token.toUpperCase();
    if (/^[A-H]+$/.test(upper)) {
      for (const ch of upper) {
        const idx = ch.charCodeAt(0) - 65;
        if (idx >= 0 && idx < optionCount) {
          out.add(idx);
        }
      }
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}

/** 将 0-based 索引数组格式化为标准大写字母答案串（如 [0, 2] -> "AC"）。 */
export function formatMcqAnswerLetters(indices: number[]): string {
  return Array.from(new Set(indices))
    .filter((i) => Number.isInteger(i) && i >= 0 && i < 26)
    .sort((a, b) => a - b)
    .map((i) => String.fromCharCode(65 + i))
    .join('');
}

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 确定性洗牌：当 shuffleEnabled 开启时，仅对其余选项按 seed 确定性 Fisher-Yates 洗牌，
 * 并将 anchorLast=true 的选项按原相对顺序固定在末尾。
 */
export function buildShuffledMcqOptions(
  options: McqOptionItem[],
  seed: string,
  shuffleEnabled: boolean
): McqOptionItem[] {
  if (!shuffleEnabled || options.length <= 1) {
    return options.slice();
  }
  const regular: McqOptionItem[] = [];
  const anchored: McqOptionItem[] = [];
  for (const opt of options) {
    if (opt.anchorLast) anchored.push(opt);
    else regular.push(opt);
  }
  if (regular.length <= 1) {
    return [...regular, ...anchored];
  }
  const rng = mulberry32(hashSeed(seed));
  for (let i = regular.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = regular[i];
    regular[i] = regular[j];
    regular[j] = tmp;
  }
  return [...regular, ...anchored];
}

export interface McqEvaluationResult {
  isCorrect: boolean;
  recommendedEase: 1 | 3;
  missedIndices: number[];
  wrongIndices: number[];
}

/**
 * 判题逻辑：
 * - 单选：选中 1 项且命中正确答案集合
 * - 多选：严格全等集合匹配（多选、少选、错选均判错）
 * 返回建议评分：正确推荐 3 (Good)，错误推荐 1 (Again)，永不自动提交。
 */
export function evaluateMcqSelection(
  mode: 'single' | 'multiple',
  selectedOrigIndices: number[],
  correctOrigIndices: number[]
): McqEvaluationResult {
  const selectedSet = new Set(selectedOrigIndices);
  const correctSet = new Set(correctOrigIndices);

  const missedIndices = Array.from(correctSet)
    .filter((i) => !selectedSet.has(i))
    .sort((a, b) => a - b);
  const wrongIndices = Array.from(selectedSet)
    .filter((i) => !correctSet.has(i))
    .sort((a, b) => a - b);

  const isCorrect =
    correctSet.size > 0 &&
    (mode === 'single'
      ? selectedSet.size === 1 && wrongIndices.length === 0 && missedIndices.length === 0
      : wrongIndices.length === 0 && missedIndices.length === 0);

  return {
    isCorrect,
    recommendedEase: isCorrect ? 3 : 1,
    missedIndices,
    wrongIndices,
  };
}

/**
 * 为无法运行本地 Skill CLI 的网页版 AI（ChatGPT / Claude / Gemini 等）生成可一键复制的系统提示词，
 * 输出结构与 Anki Studio Single Choice / Multiple Choice 四字段完全同构，也可直接喂给 build_apkg.py。
 */
export function buildWebChatAiPrompt(lang: string): string {
  const normalized = (lang || '').toLowerCase();
  if (normalized === 'zh-tw') {
    return [
      '請擔任我的 Anki 記憶卡片製作助手，依據我提供的資料產生符合 Anki Studio 四欄位格式的練習題。',
      '',
      '【題型與欄位結構】',
      '每張卡片包含 4 個欄位（支援基礎 HTML 與 $...$ / $$...$$ 數學公式）：',
      '1. type: "single_choice"（單選題）或 "multiple_choice"（多選題）',
      '2. question: 題幹（簡潔清晰，不要洩露答案）',
      '3. options: 字串陣列，共 3–6 個選項，不要自帶 A./B./1. 前綴，干擾項應具合理誘答力',
      '4. answer: 單選題填單一大寫字母如 "B"，多選題填字母陣列如 ["A", "C"]',
      '5. explanation: 答案解析（說明為什麼選對以及常見陷阱）',
      '',
      '【輸出格式要求】',
      '請優先輸出標準 JSON 物件：{"deck": "建議牌組名稱", "cards": [ ... ]}',
      '若我要求匯入 Anki 的純文字檔，則改輸出製表符分隔（TSV）的 4 欄：Question<TAB>Options(用<br>分隔)<TAB>Answer<TAB>Explanation。',
      '請等待我貼上學習材料後再開始製卡。',
    ].join('\n');
  }

  if (normalized === 'zh-cn' || normalized.startsWith('zh')) {
    return [
      '请担任我的 Anki 记忆卡片制作助手，根据我提供的资料生成符合 Anki Studio 四字段格式的练习题。',
      '',
      '【题型与字段规范】',
      '每张卡片必须包含以下内容（支持基础 HTML 与 $...$ / $$...$$ 数学公式）：',
      '1. type: "single_choice"（单选题）或 "multiple_choice"（多选题）',
      '2. question: 题干（聚焦单一知识点，不泄露答案）',
      '3. options: 字符串数组，3–6 个选项，不要自带 A./B./1. 前缀，干扰项应贴合真实误区',
      '4. answer: 单选题填单个大写字母如 "B"，多选题填字母数组如 ["A", "C"]',
      '5. explanation: 答案解析（简明解释正确依据并点破易错干扰项）',
      '',
      '【输出格式要求】',
      '默认输出标准 JSON：{"deck": "建议牌组名", "cards": [ ... ]}（可直接配合 Anki Studio Skill 编译为 .apkg）。',
      '如果我要求纯文本导入，再改输出制表符分隔（TSV）4 列：Question<TAB>Options(用<br>换行)<TAB>Answer<TAB>Explanation。',
      '请回复确认后等待我发送学习资料。',
    ].join('\n');
  }

  return [
    'Act as an Anki Studio flashcard author and convert the study material I provide into high-signal practice questions compatible with Anki Studio Single Choice & Multiple Choice templates.',
    '',
    'Schema per card (supports clean HTML and $...$ / $$...$$ math):',
    '1. type: "single_choice" or "multiple_choice"',
    '2. question: Concise stem testing one clear concept without leaking the answer',
    '3. options: Array of 3–6 option strings without A./1. prefixes, with plausible distractors',
    '4. answer: Uppercase letter like "B" for single_choice, or array like ["A", "C"] for multiple_choice',
    '5. explanation: Crisp rationale covering why the answer is right and why key distractors are wrong',
    '',
    'Output a valid JSON object: {"deck": "Suggested::DeckName", "cards": [ ... ]}',
    '(Or TSV with 4 columns Question<TAB>Options joined with <br><TAB>Answer<TAB>Explanation if I ask for plain text import.)',
    'Confirm ready and wait for my source material.',
  ].join('\n');
}
