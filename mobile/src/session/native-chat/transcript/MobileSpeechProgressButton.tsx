import { Play, Square } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { MobileMessageActionButton } from '../../../components/MobileMessageActionButton'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { colors, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet } from '../../../theme/themed-styles'
import { useMobileColorScheme } from '../../../theme/use-mobile-color-scheme'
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
  useMobileColorScheme()
  const t = useMobileTranslation()
  const [position, setPosition] = useState(() => progress.snapshot())
  useEffect(() => {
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
  const Icon = paused ? Play : Square
  return (
    <MobileMessageActionButton
      wide
      accessibilityLabel={
        paused
          ? t('chat.message.resumeReading', 'Resume reading')
          : t('chat.message.stopReading', 'Stop reading')
      }
      accessibilityValue={{ text: `${percent}%, ${left}` }}
      onPress={onPress}
    >
      <View style={styles.row}>
        {state === 'loading' ? (
          <ActivityIndicator size={14} color={colors.textPrimary} />
        ) : (
          <Icon size={14} color={colors.textPrimary} fill={colors.textPrimary} />
        )}
        <View style={styles.details}>
          <View style={styles.labels}>
            <Text style={styles.percent}>{percent}%</Text>
            <Text style={styles.time}>{left}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        </View>
      </View>
    </MobileMessageActionButton>
  )
}

const styles = themedStyleSheet(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs
  },
  details: { minWidth: 92, gap: spacing.xs },
  labels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm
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
    height: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.inputBorder,
    overflow: 'hidden'
  },
  fill: { height: 3, borderRadius: radii.pill, backgroundColor: colors.surfaceBright }
}))
