import { Pressable, View, type PressableProps } from 'react-native'
import {
  COMPOSER_CONTROL_HIT_SLOP,
  COMPOSER_CONTROL_SIZE,
  composerInputStyles as inputStyles
} from './composer-input/composer-input-styles'
import { spacing } from '../theme/mobile-theme'
import { useMobileColorScheme } from '../theme/use-mobile-color-scheme'

// Real padding keeps the full touch target in the web shell, where hitSlop alone has no effect.
export function MobileMessageActionButton({
  children,
  wide,
  ...props
}: PressableProps & { wide?: boolean }) {
  useMobileColorScheme()
  return (
    <Pressable accessibilityRole="button" {...props} style={{ padding: COMPOSER_CONTROL_HIT_SLOP }}>
      {(state) => (
        <View
          pointerEvents="none"
          style={[
            inputStyles.controlButton,
            wide && {
              width: 'auto',
              minWidth: COMPOSER_CONTROL_SIZE,
              paddingHorizontal: spacing.sm
            },
            state.pressed && inputStyles.pressed,
            props.disabled && inputStyles.disabled
          ]}
        >
          {typeof children === 'function' ? children(state) : children}
        </View>
      )}
    </Pressable>
  )
}
