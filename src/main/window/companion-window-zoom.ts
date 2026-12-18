import { applyCtrlCmdSwapToInput, isCtrlCmdSwapActive } from '../../shared/modifier-remap'
import type { NativeSettingsProjection } from '../core-desktop/native-settings-projection'
import type { BrowserWindow } from 'electron'
import {
  stepUIZoomLevel,
  type UIZoomDirection
} from '../../shared/app-lifecycle/windows/ui-zoom-level'
import { nativeZoomCommandMatchesKeybindings } from '../../shared/keybindings/window-shortcut-policy'
import { resolveZoomShortcutDirection as resolvePlatformZoomShortcutDirection } from '../../shared/keybindings/zoom-shortcut-direction'
import type {
  KeybindingInput,
  KeybindingMatchOptions,
  KeybindingOverrides
} from '../../shared/keybindings/types'

export function resolveZoomShortcutDirection(
  input: KeybindingInput,
  keybindings: KeybindingOverrides | undefined,
  options: KeybindingMatchOptions = { context: 'app' }
): UIZoomDirection | null {
  return resolvePlatformZoomShortcutDirection(input, process.platform, keybindings, options)
}

export function zoomCompanionWindow(window: BrowserWindow, direction: UIZoomDirection): void {
  const contents = window.webContents
  contents.setZoomLevel(stepUIZoomLevel(contents.getZoomLevel(), direction))
}

/** Popout and Space windows have no renderer shortcut routing, so zoom chords are handled here. */
export function installCompanionWindowZoom(
  window: BrowserWindow,
  getKeybindings?: () => KeybindingOverrides | undefined,
  nativeSettings?: NativeSettingsProjection | null
): void {
  window.webContents.on('before-input-event', (event, rawInput) => {
    const input = applyCtrlCmdSwapToInput(
      rawInput,
      isCtrlCmdSwapActive(nativeSettings?.getSettings().modifierRemap, process.platform)
    )
    // An earlier listener (the popout's Cmd+V paste) already took this input.
    if (event.defaultPrevented || input.type !== 'keyDown') {
      return
    }
    const direction = resolveZoomShortcutDirection(input, getKeybindings?.())
    if (direction) {
      event.preventDefault()
      zoomCompanionWindow(window, direction)
    }
  })
  window.webContents.on('zoom-changed', (event, direction) => {
    // Ctrl/Cmd+wheel arrives outside keyboard input routing.
    if (
      (direction === 'in' || direction === 'out') &&
      nativeZoomCommandMatchesKeybindings(direction, process.platform, getKeybindings?.(), {
        context: 'app'
      })
    ) {
      event.preventDefault()
      zoomCompanionWindow(window, direction)
    }
  })
}
