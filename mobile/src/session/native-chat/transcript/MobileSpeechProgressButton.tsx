import { Pause, Play } from 'lucide-react-native'
import { useLayoutEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native'
import { COMPOSER_CONTROL_SIZE } from '../../../components/composer-input/composer-input-styles'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { pressedStyle, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import type { SpeechProgress } from './mobile-speech-progress'

export function MobileSpeechProgressButton({
  progress,
  state,
  onPress
}: {
  progress: SpeechProgress
  state: 'loading' | 'playing' | 'paused'
  onPress: () => void
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const compact = useWindowDimensions().width < 360
  const [position, setPosition] = useState(() => progress.snapshot())
  useLayoutEffect(() => {
    setPosition(progress.snapshot())
    if (state !== 'playing') {
      return
    }
    const timer = setInterval(() => setPosition(progress.snapshot()), 250)
    return () => clearInterval(timer)
  }, [progress, state])
  const { percent, seconds, estimated } = position
  const time = `${estimated ? '~' : ''}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const left = t('chat.message.speechRemaining', '{{time}} left', { time })
  const paused = state === 'paused'
  const Icon = paused ? Play : Pause
  return (
    <Pressable
      style={({ pressed }) => [styles.row, compact && styles.compactRow, pressed && pressedStyle]}
      accessibilityRole="button"
      accessibilityLabel={
        paused
          ? t('chat.message.resumeReading', 'Resume reading')
          : t('chat.message.pauseReading', 'Pause reading')
      }
      accessibilityValue={{ text: `${percent}%, ${left}` }}
      onPress={onPress}
    >
      <View style={styles.control}>
        {state === 'loading' ? (
          <ActivityIndicator size={16} color={colors.bgBase} />
        ) : (
          <Icon size={16} color={colors.bgBase} fill={colors.bgBase} />
        )}
      </View>
      <View style={styles.details}>
        <View style={styles.labels}>
          <Text style={styles.percent}>{percent}%</Text>
          <Text style={styles.time}>{compact ? time : left}</Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
      </View>
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minHeight: 44,
    gap: spacing.md,
    paddingStart: spacing.xs,
    paddingEnd: spacing.sm
  },
  compactRow: { gap: spacing.sm, paddingStart: 0, paddingEnd: spacing.xs },
  control: {
    width: COMPOSER_CONTROL_SIZE,
    height: COMPOSER_CONTROL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceBright
  },
  details: { flex: 1, gap: spacing.xs },
  labels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: spacing.xs
  },
  percent: {
    color: colors.textPrimary,
    fontSize: typography.metaSize,
    fontWeight: '600',
    fontVariant: ['tabular-nums']
  },
  time: {
    color: colors.textSecondary,
    fontSize: typography.metaSize,
    fontVariant: ['tabular-nums']
  },
  track: {
    height: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.inputBorder,
    overflow: 'hidden'
  },
  fill: { height: spacing.xs, borderRadius: radii.pill, backgroundColor: colors.surfaceBright }
}))
