import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { getShortcutPlatform } from '../../../lib/keyboard/shortcut-platform'
import { matchesSettingsSearch } from '../search/settings-search'
import { getModifierRemapSearchEntry } from './shortcuts-search'
import React from 'react'
import { normalizeModifierRemap } from '../../../../../shared/modifier-remap'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'

export function ModifierRemapControl(): React.JSX.Element | null {
  const t = useTranslate()
  const modifierRemap = useAppStoreKey('settings', (settings) => settings?.modifierRemap ?? 'none')
  const searchQuery = useAppStoreKey('settingsSearchQuery')
  const searchEntry = getModifierRemapSearchEntry()
  if (getShortcutPlatform() !== 'darwin' || !matchesSettingsSearch(searchQuery, searchEntry)) {
    return null
  }
  return (
    <SearchableSetting
      id="modifier-remap"
      title={t('settings.modifierRemap.title', 'Modifier Keys')}
      description={t(
        'settings.modifierRemap.description',
        'Swap Ctrl and Command so app shortcuts fire from Ctrl and Command reaches the terminal as a control character. Native menu shortcuts such as ⌘Q stay on Command.'
      )}
      keywords={searchEntry.keywords}
      className="max-w-none"
    >
      <SettingsRow
        label={t('settings.modifierRemap.rowLabel', 'Ctrl / Command')}
        description={t(
          'settings.modifierRemap.rowDescription',
          'Applies to every key event, including terminal panes'
        )}
        control={
          <Select
            value={modifierRemap}
            onValueChange={(value) =>
              void appStoreActions.updateSettings({ modifierRemap: normalizeModifierRemap(value) })
            }
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {t('settings.modifierRemap.option.none', 'Default')}
              </SelectItem>
              <SelectItem value="swap-ctrl-cmd">
                {t('settings.modifierRemap.option.swap', 'Swap Ctrl and Command')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}
