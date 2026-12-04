import { useAppStore } from '../stores/useAppStore';
import { formatShortcut } from '../i18n/translations';
import { getEffectiveShortcuts, type ShortcutActionId } from '../utils/shortcuts';

export function useShortcutLabel(actionId: ShortcutActionId): string {
  const { shortcuts, followNativeShortcuts, nativeShortcuts, envInfo } = useAppStore();
  return getEffectiveShortcuts(
    actionId,
    shortcuts,
    followNativeShortcuts,
    nativeShortcuts,
    envInfo.platform
  )
    .map((shortcut) => formatShortcut(shortcut, envInfo.platform))
    .join(' / ');
}
