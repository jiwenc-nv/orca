import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { Pressable, Text } from 'react-native'
import { Square, Volume2 } from 'lucide-react-native'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { colors, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet } from '../../../theme/themed-styles'
import { useMobileColorScheme } from '../../../theme/use-mobile-color-scheme'
import { chatSpeechChunks } from './mobile-native-chat-speech'

type Reading = { id: string; failed: boolean }
const SpeechContext = createContext<{
  reading: Reading | null
  toggle: (id: string, text: string) => void
} | null>(null)

function localVoice(speech: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  const voices = speech.getVoices().filter((voice) => voice.localService)
  const locale = navigator.language.toLowerCase()
  const language = locale.split('-')[0]
  return (
    voices.find((voice) => voice.lang.toLowerCase() === locale) ??
    voices.find((voice) => voice.lang.toLowerCase().split('-')[0] === language) ??
    voices.find((voice) => voice.default) ??
    voices[0]
  )
}

// Own playback above virtualized rows so scrolling a reply offscreen doesn't interrupt it.
export function MobileNativeChatSpeechProvider({
  scope,
  sessionId,
  recording,
  children
}: {
  scope: string
  sessionId: string | null
  recording: boolean
  children: ReactNode
}): React.JSX.Element {
  const speech =
    typeof window !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'
      ? window.speechSynthesis
      : undefined
  const [reading, setReading] = useState<Reading | null>(null)
  const active = useRef<SpeechSynthesisUtterance | null>(null)

  const stop = useCallback(() => {
    if (active.current) {
      active.current = null
      speech?.cancel()
    }
  }, [speech])

  useLayoutEffect(() => {
    setReading(null)
    speech?.getVoices()
    return stop
  }, [scope, sessionId, recording, speech, stop])

  const toggle = useCallback(
    (id: string, text: string) => {
      stop()
      if (!speech || (reading?.id === id && !reading.failed)) {
        setReading(null)
        return
      }
      const voice = localVoice(speech)
      if (!voice) {
        setReading({ id, failed: true })
        return
      }
      const chunks = chatSpeechChunks(text)
      setReading({ id, failed: false })
      const next = () => {
        const chunk = chunks.next()
        if (chunk.done) {
          active.current = null
          setReading(null)
          return
        }
        const utterance = new SpeechSynthesisUtterance(chunk.value)
        active.current = utterance
        utterance.voice = voice
        utterance.lang = voice.lang
        utterance.onend = () => {
          if (active.current === utterance) {
            next()
          }
        }
        utterance.onerror = () => {
          if (active.current === utterance) {
            active.current = null
            setReading({ id, failed: true })
          }
        }
        speech.speak(utterance)
      }
      next()
    },
    [reading, speech, stop]
  )

  const value = useMemo(
    () => (speech && !recording ? { reading, toggle } : null),
    [speech, recording, reading, toggle]
  )
  return <SpeechContext value={value}>{children}</SpeechContext>
}

export function MobileNativeChatSpeechButton({ id, text }: { id: string; text: string }) {
  const speech = useContext(SpeechContext)
  useMobileColorScheme()
  const t = useMobileTranslation()
  if (!speech) {
    return null
  }
  const reading = speech.reading?.id === id ? speech.reading : null
  const playing = reading !== null && !reading.failed
  const label = playing
    ? t('chat.message.stopReading', 'Stop reading')
    : t('chat.message.readAloud', 'Read aloud')
  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => speech.toggle(id, text)}
      >
        {playing ? (
          <Square size={14} color={colors.textPrimary} fill={colors.textPrimary} />
        ) : (
          <Volume2 size={16} color={colors.textMuted} />
        )}
      </Pressable>
      {reading?.failed ? (
        <Text style={styles.failure} accessibilityLiveRegion="polite">
          {t('chat.message.speechFailed', 'Speech unavailable')}
        </Text>
      ) : null}
    </>
  )
}

const styles = themedStyleSheet(() => ({
  button: {
    width: 32,
    height: 24,
    marginLeft: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.control
  },
  pressed: { backgroundColor: colors.bgRaised },
  failure: { color: colors.statusRed, fontSize: typography.metaSize }
}))
