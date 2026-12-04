import { section, test, equal, ok } from '../harness';
import {
  eventToShortcut,
  findNativeShortcutConflicts,
  findShortcutConflicts,
  getEffectiveShortcuts,
  matchesActionShortcut,
  normalizeFollowNative,
  normalizeShortcut,
  normalizeShortcutBindings,
} from '../../../frontend/src/utils/shortcuts';

const event = (key: string, modifiers: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  key,
  code: '',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

section('shortcuts · normalization and matching');

test('Mod and named keys normalize per platform', () => {
  equal(normalizeShortcut('Mod+Alt+M', 'mac'), 'Meta+Alt+M');
  equal(normalizeShortcut('Cmd+Option+Comma', 'win'), 'Meta+Alt+Comma');
  equal(normalizeShortcut('Control++', 'linux'), 'Ctrl+Plus');
  equal(eventToShortcut(event('z', { ctrlKey: true }), 'win'), 'Ctrl+Z');
});

test('matching compares normalized signatures', () => {
  ok(matchesActionShortcut(event('z', { ctrlKey: true }), 'review.undo', {}, [], [], 'win'), 'Ctrl+Z should match undo');
  ok(!matchesActionShortcut(event('z', { ctrlKey: true, shiftKey: true }), 'review.undo', {}, [], [], 'win'), 'Ctrl+Shift+Z should not match undo');
  ok(matchesActionShortcut(event(' ', {}), 'review.flip_or_good', {}, [], [], 'mac'), 'Space should match flip/good');
});

section('shortcuts · configuration precedence');

test('explicit empty bindings disable defaults and removing them restores defaults', () => {
  equal(getEffectiveShortcuts('review.hint', { 'review.hint': null }, [], [], 'mac').length, 0);
  equal(getEffectiveShortcuts('review.hint', { 'review.hint': [] }, [], [], 'mac').length, 0);
  equal(getEffectiveShortcuts('review.hint', {}, [], [], 'mac')[0], 'Tab');
});

test('clear stores an explicit disable while restore removes the override', () => {
  const cleared = normalizeShortcutBindings({ 'review.rate_good': null });
  equal(getEffectiveShortcuts('review.rate_good', cleared, [], [], 'mac').length, 0);

  const restored = { ...cleared };
  delete restored['review.rate_good'];
  equal(getEffectiveShortcuts('review.rate_good', restored, [], [], 'mac').join(','), '3');
});

test('follow-native uses the current native snapshot, including an empty shortcut', () => {
  const native = [{ actionId: 'review.replay_audio', label: 'Replay', shortcuts: ['F8'] }];
  equal(getEffectiveShortcuts('review.replay_audio', {}, ['review.replay_audio'], native, 'mac')[0], 'F8');
  equal(getEffectiveShortcuts('review.replay_audio', {}, ['review.replay_audio'], [{ ...native[0], shortcuts: [] }], 'mac').length, 0);
});

test('binding normalization rejects unknown actions and unsupported follow targets', () => {
  equal(normalizeShortcutBindings({ 'review.hint': [' Tab ', 'Tab'], unknown: ['X'] })['review.hint']?.length, 1);
  equal(normalizeShortcutBindings({ 'review.hint': null })['review.hint'], null);
  equal(normalizeFollowNative(['review.hint', 'review.undo', 'review.undo']).join(','), 'review.undo');
});

section('shortcuts · conflicts');

test('detects internal duplicates and native conflicts', () => {
  const bindings = { 'review.hint': ['Space'] };
  const conflicts = findShortcutConflicts(bindings, [], [], 'mac');
  ok(conflicts.some((conflict) => conflict.actionId === 'review.hint' && conflict.conflictsWith.includes('review.flip_or_good')));
  const native = [{ actionId: 'actionBold', label: 'Bold', shortcuts: ['Ctrl+B'] }];
  equal(findNativeShortcutConflicts('review.hint', 'Mod+B', native, 'win').length, 1);
  equal(findNativeShortcutConflicts('review.undo', 'Mod+B', native, 'win').length, 1);
});
