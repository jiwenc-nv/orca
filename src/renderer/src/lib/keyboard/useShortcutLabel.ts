import { useAppStateValue } from '@/store/retained-views/app-state-view'
import { formatKeybinding, formatKeybindingList } from '../../../../shared/keybindings/formatting'
import { getEffectiveKeybindingsForAction } from '../../../../shared/keybindings/effective'
import { isDoubleTapBinding } from '../../../../shared/keybindings/normalization'
import type { KeybindingActionId, KeybindingOverrides } from '../../../../shared/keybindings/types'
import { getShortcutPlatform } from './shortcut-platform'
import { localizeUnassignedDisplay } from '@/i18n/unassigned-label'

import { isCtrlCmdSwapActive } from '../../../../shared/modifier-remap'
import { isCtrlCmdSwapEnabled } from '../install-modifier-remap'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export type ShortcutKeyComboDetails = {
  keys: string[]
  doubleTap: boolean
}

// Cache by overrides identity to avoid repeated keybinding parses during render; edits replace the object and invalidate exactly.
const cachesByOverrides = new WeakMap<KeybindingOverrides, Map<string, unknown>>()
const defaultOverridesCache = new Map<string, unknown>()

function labelCache(overrides: KeybindingOverrides | undefined): Map<string, unknown> {
  if (!overrides) {
    return defaultOverridesCache
  }
  let cache = cachesByOverrides.get(overrides)
  if (!cache) {
    cache = new Map()
    cachesByOverrides.set(overrides, cache)
  }
  return cache
}

function memoizeShortcut<T>(
  kind: string,
  actionId: KeybindingActionId,
  platform: NodeJS.Platform,
  overrides: KeybindingOverrides | undefined,
  swapCtrlCmd: boolean,
  compute: () => T
): T {
  const cache = labelCache(overrides)
  const key = `${platform}\u0000${swapCtrlCmd}\u0000${kind}\u0000${actionId}`
  if (cache.has(key)) {
    return cache.get(key) as T
  }
  const value = compute()
  cache.set(key, value)
  return value
}

export function formatShortcutLabel(
  actionId: KeybindingActionId,
  overrides?: KeybindingOverrides,
  swapCtrlCmd: boolean = isCtrlCmdSwapEnabled()
): string {
  const platform = getShortcutPlatform()
  return localizeUnassignedDisplay(
    memoizeShortcut('label', actionId, platform, overrides, swapCtrlCmd, () =>
      formatKeybindingList(
        getEffectiveKeybindingsForAction(actionId, platform, overrides),
        platform,
        { swapCtrlCmd }
      )
    )
  )
}

export function formatPrimaryShortcutLabel(
  actionId: KeybindingActionId,
  overrides?: KeybindingOverrides,
  swapCtrlCmd: boolean = isCtrlCmdSwapEnabled()
): string {
  const platform = getShortcutPlatform()
  return localizeUnassignedDisplay(
    memoizeShortcut('primary', actionId, platform, overrides, swapCtrlCmd, () => {
      const [binding] = getEffectiveKeybindingsForAction(actionId, platform, overrides)
      return binding ? formatKeybindingList([binding], platform, { swapCtrlCmd }) : 'Unassigned'
    })
  )
}

export function useShortcutLabel(actionId: KeybindingActionId): string {
  const keybindings = useAppStateValue((state) => state.keybindings)
  return formatShortcutLabel(actionId, keybindings, useSwapCtrlCmd())
}

// Return null for unbound actions so callers never depend on localized display copy.
export function formatOptionalShortcutLabel(
  actionId: KeybindingActionId,
  overrides?: KeybindingOverrides,
  swapCtrlCmd: boolean = isCtrlCmdSwapEnabled()
): string | null {
  const platform = getShortcutPlatform()
  return memoizeShortcut('optional', actionId, platform, overrides, swapCtrlCmd, () => {
    const bindings = getEffectiveKeybindingsForAction(actionId, platform, overrides)
    if (bindings.length === 0) {
      return null
    }
    return formatKeybindingList(bindings, platform, { swapCtrlCmd })
  })
}

export function formatOptionalPrimaryShortcutLabel(
  actionId: KeybindingActionId,
  overrides?: KeybindingOverrides,
  swapCtrlCmd: boolean = isCtrlCmdSwapEnabled()
): string | null {
  const platform = getShortcutPlatform()
  return memoizeShortcut('optionalPrimary', actionId, platform, overrides, swapCtrlCmd, () => {
    const [binding] = getEffectiveKeybindingsForAction(actionId, platform, overrides)
    return binding ? formatKeybindingList([binding], platform, { swapCtrlCmd }) : null
  })
}

export function useOptionalShortcutLabel(actionId: KeybindingActionId): string | null {
  const keybindings = useAppStateValue((state) => state.keybindings)
  return formatOptionalShortcutLabel(actionId, keybindings, useSwapCtrlCmd())
}

export function formatShortcutKeyComboDetails(
  actionId: KeybindingActionId,
  overrides?: KeybindingOverrides,
  swapCtrlCmd: boolean = isCtrlCmdSwapEnabled()
): ShortcutKeyComboDetails[] {
  const platform = getShortcutPlatform()
  // Shared across callers; treat this array as read-only.
  return memoizeShortcut('combo', actionId, platform, overrides, swapCtrlCmd, () =>
    getEffectiveKeybindingsForAction(actionId, platform, overrides).map((binding) => ({
      keys: formatKeybinding(binding, platform, { swapCtrlCmd }),
      doubleTap: isDoubleTapBinding(binding)
    }))
  )
}

export function useShortcutKeyComboDetails(
  actionId: KeybindingActionId
): ShortcutKeyComboDetails[] {
  const keybindings = useAppStateValue((state) => state.keybindings)
  return formatShortcutKeyComboDetails(actionId, keybindings, useSwapCtrlCmd())
}

export function useShortcutKeyDetails(actionId: KeybindingActionId): ShortcutKeyComboDetails {
  return useShortcutKeyComboDetails(actionId)[0] ?? { keys: [], doubleTap: false }
}

function useSwapCtrlCmd(): boolean {
  const modifierRemap = useAppStoreKey('settings', (settings) => settings?.modifierRemap)
  return isCtrlCmdSwapActive(modifierRemap, getShortcutPlatform())
}
