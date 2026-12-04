import type { OSPlatform, TranslationKey } from '../i18n/translations';

export type ShortcutGroup = 'workspace' | 'review' | 'editor' | 'zen';

export type ShortcutActionId =
  | 'workspace.toggle_native_ui'
  | 'workspace.toggle_zen'
  | 'workspace.command_palette'
  | 'workspace.toggle_sidebar'
  | 'workspace.open_settings'
  | 'workspace.design_system'
  | 'workspace.quick_add'
  | 'workspace.sync'
  | 'review.flip_or_good'
  | 'review.hint'
  | 'review.replay_audio'
  | 'review.undo'
  | 'review.edit'
  | 'review.skip'
  | 'review.inspector'
  | 'review.rate_again'
  | 'review.rate_hard'
  | 'review.rate_good'
  | 'review.rate_easy'
  | 'review.flag_clear'
  | 'review.flag_1'
  | 'review.flag_2'
  | 'review.flag_3'
  | 'review.flag_4'
  | 'review.flag_5'
  | 'review.flag_6'
  | 'review.flag_7'
  | 'review.zoom_in'
  | 'review.zoom_out'
  | 'review.zoom_reset'
  | 'review.exit'
  | 'review.inline_save'
  | 'review.inline_cloze'
  | 'editor.save'
  | 'editor.cloze'
  | 'editor.bold'
  | 'editor.italic'
  | 'zen.start_review'
  | 'zen.exit';

export interface ShortcutDefinition {
  id: ShortcutActionId;
  labelKey: TranslationKey;
  group: ShortcutGroup;
  defaultKeys: readonly string[];
  nativeAction?: string;
}

export type ShortcutBindings = Partial<Record<ShortcutActionId, string[] | null>>;

export interface NativeShortcut {
  actionId: string;
  label: string;
  shortcuts: string[];
}

export interface ShortcutEventLike {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  { id: 'workspace.toggle_native_ui', labelKey: 'nativeSwitch', group: 'workspace', defaultKeys: ['Mod+Alt+M'] },
  { id: 'workspace.toggle_zen', labelKey: 'zenShortcutLabel', group: 'workspace', defaultKeys: ['Mod+Shift+Z'] },
  { id: 'workspace.command_palette', labelKey: 'cmdPaletteAriaLabel', group: 'workspace', defaultKeys: ['Mod+K'] },
  { id: 'workspace.toggle_sidebar', labelKey: 'sidebarToggleLabel', group: 'workspace', defaultKeys: ['Mod+Backslash'] },
  { id: 'workspace.open_settings', labelKey: 'shortcutActionSettings', group: 'workspace', defaultKeys: ['Mod+P', 'Mod+Comma'], nativeAction: 'actionPreferences' },
  { id: 'workspace.design_system', labelKey: 'settingsCheatsheetTitle', group: 'workspace', defaultKeys: ['Mod+Shift+D'] },
  { id: 'workspace.quick_add', labelKey: 'quickAddBtn', group: 'workspace', defaultKeys: ['N'] },
  { id: 'workspace.sync', labelKey: 'syncNowAction', group: 'workspace', defaultKeys: ['Y'] },
  { id: 'review.flip_or_good', labelKey: 'showAnswerBtn', group: 'review', defaultKeys: ['Space', 'Enter'], nativeAction: 'review.flip_or_good' },
  { id: 'review.hint', labelKey: 'tabRevealHint', group: 'review', defaultKeys: ['Tab'] },
  { id: 'review.replay_audio', labelKey: 'pronounceBtn', group: 'review', defaultKeys: ['R'], nativeAction: 'review.replay_audio' },
  { id: 'review.undo', labelKey: 'undoBtnShort', group: 'review', defaultKeys: ['Mod+Z', 'Backspace'], nativeAction: 'review.undo' },
  { id: 'review.edit', labelKey: 'editCardTitle', group: 'review', defaultKeys: ['E'], nativeAction: 'review.edit' },
  { id: 'review.skip', labelKey: 'skipCard30mShortcutLabel', group: 'review', defaultKeys: ['S'] },
  { id: 'review.inspector', labelKey: 'cardInfoTitle', group: 'review', defaultKeys: ['Mod+I'], nativeAction: 'review.card_info' },
  { id: 'review.rate_again', labelKey: 'rateAgain', group: 'review', defaultKeys: ['1'] },
  { id: 'review.rate_hard', labelKey: 'rateHard', group: 'review', defaultKeys: ['2'] },
  { id: 'review.rate_good', labelKey: 'rateGood', group: 'review', defaultKeys: ['3'] },
  { id: 'review.rate_easy', labelKey: 'rateEasy', group: 'review', defaultKeys: ['4'] },
  { id: 'review.flag_clear', labelKey: 'flagFilterLabel', group: 'review', defaultKeys: ['Mod+0'] },
  { id: 'review.flag_1', labelKey: 'flagLabel_1', group: 'review', defaultKeys: ['Mod+1'] },
  { id: 'review.flag_2', labelKey: 'flagLabel_2', group: 'review', defaultKeys: ['Mod+2'] },
  { id: 'review.flag_3', labelKey: 'flagLabel_3', group: 'review', defaultKeys: ['Mod+3'] },
  { id: 'review.flag_4', labelKey: 'flagLabel_4', group: 'review', defaultKeys: ['Mod+4'] },
  { id: 'review.flag_5', labelKey: 'flagLabel_5', group: 'review', defaultKeys: ['Mod+5'] },
  { id: 'review.flag_6', labelKey: 'flagLabel_6', group: 'review', defaultKeys: ['Mod+6'] },
  { id: 'review.flag_7', labelKey: 'flagLabel_7', group: 'review', defaultKeys: ['Mod+7'] },
  { id: 'review.zoom_in', labelKey: 'reviewScaleTitle', group: 'review', defaultKeys: ['Mod+Equals', 'Mod+Plus', 'Mod+Shift+Plus'] },
  { id: 'review.zoom_out', labelKey: 'reviewScaleTitle', group: 'review', defaultKeys: ['Mod+Minus', 'Mod+Shift+Minus'] },
  { id: 'review.zoom_reset', labelKey: 'reviewScaleTitle', group: 'review', defaultKeys: ['Mod+Shift+0'] },
  { id: 'review.exit', labelKey: 'shortcutActionExit', group: 'review', defaultKeys: ['Escape'] },
  { id: 'review.inline_save', labelKey: 'saveChangesBtn', group: 'review', defaultKeys: ['Mod+Enter'] },
  { id: 'review.inline_cloze', labelKey: 'clozeBadge', group: 'review', defaultKeys: ['Mod+Shift+C'] },
  { id: 'editor.save', labelKey: 'saveChangesBtn', group: 'editor', defaultKeys: ['Mod+Enter'] },
  { id: 'editor.cloze', labelKey: 'clozeBadge', group: 'editor', defaultKeys: ['Mod+Shift+C'] },
  { id: 'editor.bold', labelKey: 'shortcutActionBold', group: 'editor', defaultKeys: ['Mod+B'] },
  { id: 'editor.italic', labelKey: 'shortcutActionItalic', group: 'editor', defaultKeys: ['Mod+I'] },
  { id: 'zen.start_review', labelKey: 'navStudy', group: 'zen', defaultKeys: ['Space', 'Enter'] },
  { id: 'zen.exit', labelKey: 'zenExitBtn', group: 'zen', defaultKeys: ['Escape'] },
];

const DEFINITION_BY_ID = new Map(SHORTCUT_DEFINITIONS.map((definition) => [definition.id, definition]));
const VALID_ACTION_IDS = new Set<string>(SHORTCUT_DEFINITIONS.map((definition) => definition.id));

const KEY_ALIASES: Record<string, string> = {
  esc: 'Escape',
  spacebar: 'Space',
  ' ': 'Space',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  backspace: 'Backspace',
  delete: 'Delete',
  tab: 'Tab',
  enter: 'Enter',
  return: 'Enter',
  escape: 'Escape',
  plus: 'Plus',
  '+': 'Plus',
  equals: 'Equals',
  '=': 'Equals',
  minus: 'Minus',
  '-': 'Minus',
  _: 'Minus',
  ')': '0',
  comma: 'Comma',
  ',': 'Comma',
  backslash: 'Backslash',
  '\\': 'Backslash',
  slash: 'Slash',
  '/': 'Slash',
};

function normalizeKeyToken(token: string): string {
  if (token === ' ') return 'Space';
  const trimmed = token.trim();
  const alias = KEY_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;
  if (trimmed.length === 1) return trimmed.toUpperCase();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function normalizeShortcut(shortcut: string, platform: OSPlatform): string {
  const source = shortcut.trim().replace(/\+\+/g, '+Plus');
  if (!source) return '';
  const parts = source.split('+').map((part) => part.trim()).filter(Boolean);
  const modifiers = new Set<string>();
  const keys: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'mod' || lower === 'primary') {
      modifiers.add(platform === 'mac' ? 'Meta' : 'Ctrl');
    } else if (lower === 'cmd' || lower === 'command' || lower === 'meta' || lower === 'super') {
      modifiers.add('Meta');
    } else if (lower === 'ctrl' || lower === 'control') {
      modifiers.add('Ctrl');
    } else if (lower === 'alt' || lower === 'option' || lower === 'opt') {
      modifiers.add('Alt');
    } else if (lower === 'shift') {
      modifiers.add('Shift');
    } else {
      keys.push(normalizeKeyToken(part));
    }
  }
  return [...['Meta', 'Ctrl', 'Alt', 'Shift'].filter((modifier) => modifiers.has(modifier)), ...keys].join('+');
}

export function eventToShortcut(event: ShortcutEventLike, platform: OSPlatform): string {
  const codeKey = event.code?.startsWith('Key')
    ? event.code.slice(3)
    : event.code?.startsWith('Digit')
      ? event.code.slice(5)
      : '';
  const rawKey = event.key === 'Dead' && codeKey ? codeKey : event.key;
  const parts: string[] = [];
  if (event.metaKey) parts.push('Meta');
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(normalizeKeyToken(rawKey));
  return normalizeShortcut(parts.join('+'), platform);
}

export function matchesShortcut(
  event: ShortcutEventLike,
  shortcut: string,
  platform: OSPlatform
): boolean {
  const expected = normalizeShortcut(shortcut, platform);
  return Boolean(expected) && eventToShortcut(event, platform) === expected;
}

export function getShortcutDefinition(actionId: ShortcutActionId): ShortcutDefinition {
  const definition = DEFINITION_BY_ID.get(actionId);
  if (!definition) throw new Error(`Unknown shortcut action: ${actionId}`);
  return definition;
}

export function getEffectiveShortcuts(
  actionId: ShortcutActionId,
  bindings: ShortcutBindings | undefined,
  followNative: readonly ShortcutActionId[] | undefined,
  nativeShortcuts: readonly NativeShortcut[] | undefined,
  platform: OSPlatform
): string[] {
  const definition = getShortcutDefinition(actionId);
  if (followNative?.includes(actionId) && definition.nativeAction) {
    const native = nativeShortcuts?.find((entry) => entry.actionId === definition.nativeAction);
    return native?.shortcuts || [];
  }
  if (bindings && Object.prototype.hasOwnProperty.call(bindings, actionId)) {
    return bindings[actionId] || [];
  }
  return [...definition.defaultKeys];
}

export function matchesActionShortcut(
  event: ShortcutEventLike,
  actionId: ShortcutActionId,
  bindings: ShortcutBindings | undefined,
  followNative: readonly ShortcutActionId[] | undefined,
  nativeShortcuts: readonly NativeShortcut[] | undefined,
  platform: OSPlatform
): boolean {
  return getEffectiveShortcuts(actionId, bindings, followNative, nativeShortcuts, platform)
    .some((shortcut) => matchesShortcut(event, shortcut, platform));
}

export function normalizeShortcutBindings(value: unknown): ShortcutBindings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const normalized: ShortcutBindings = {};
  for (const [actionId, rawKeys] of Object.entries(value)) {
    if (!VALID_ACTION_IDS.has(actionId) || (rawKeys !== null && !Array.isArray(rawKeys))) continue;
    if (rawKeys === null) {
      normalized[actionId as ShortcutActionId] = null;
      continue;
    }
    const keys = [...new Set((rawKeys as unknown[])
      .filter((key): key is string => typeof key === 'string')
      .map((key) => key.trim())
      .filter(Boolean))];
    normalized[actionId as ShortcutActionId] = keys;
  }
  return normalized;
}

export function normalizeFollowNative(value: unknown): ShortcutActionId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((actionId): actionId is ShortcutActionId =>
    typeof actionId === 'string' && VALID_ACTION_IDS.has(actionId) && Boolean(getShortcutDefinition(actionId as ShortcutActionId).nativeAction)
  ))];
}

export function findShortcutConflicts(
  bindings: ShortcutBindings,
  followNative: readonly ShortcutActionId[],
  nativeShortcuts: readonly NativeShortcut[],
  platform: OSPlatform
): Array<{ actionId: ShortcutActionId; shortcut: string; conflictsWith: ShortcutActionId[] }> {
  const conflicts: Array<{ actionId: ShortcutActionId; shortcut: string; conflictsWith: ShortcutActionId[] }> = [];
  for (const definition of SHORTCUT_DEFINITIONS) {
    const keys = getEffectiveShortcuts(definition.id, bindings, followNative, nativeShortcuts, platform);
    for (const shortcut of keys) {
      const canonical = normalizeShortcut(shortcut, platform);
      const conflictsWith = SHORTCUT_DEFINITIONS
        .filter((other) => other.id !== definition.id && other.group === definition.group)
        .filter((other) => getEffectiveShortcuts(other.id, bindings, followNative, nativeShortcuts, platform)
          .some((otherShortcut) => normalizeShortcut(otherShortcut, platform) === canonical))
        .map((other) => other.id);
      if (conflictsWith.length) conflicts.push({ actionId: definition.id, shortcut, conflictsWith });
    }
  }
  return conflicts;
}

export function findNativeShortcutConflicts(
  actionId: ShortcutActionId,
  shortcut: string,
  nativeShortcuts: readonly NativeShortcut[],
  platform: OSPlatform
): NativeShortcut[] {
  const definition = getShortcutDefinition(actionId);
  const canonical = normalizeShortcut(shortcut, platform);
  return nativeShortcuts.filter((native) =>
    native.actionId !== definition.nativeAction &&
    native.shortcuts.some((nativeShortcut) => normalizeShortcut(nativeShortcut, platform) === canonical)
  );
}
