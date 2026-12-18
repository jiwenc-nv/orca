import AsyncStorage from '@react-native-async-storage/async-storage'
import { z } from 'zod'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { ActivityIndicator, Text } from 'react-native'
import { Square, Volume2 } from 'lucide-react-native'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { MobileMessageActionButton } from '../../../components/MobileMessageActionButton'
import { colors, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet } from '../../../theme/themed-styles'
import { useMobileColorScheme } from '../../../theme/use-mobile-color-scheme'
import type { RpcClient } from '../../../transport/rpc-client'
import { playChatNarration, type NarrationSettings, type Narrator } from './mobile-chat-narration'
import { chatSpeechChunks } from './mobile-native-chat-speech'

const nextVoice = { Aiden: 'Ryan', Ryan: 'Kokoro', Kokoro: 'Aiden' } as const
const preferencesKey = 'chat.readAloud.v1'
const preferences = z.object({
  voice: z.enum(['Aiden', 'Ryan', 'Kokoro']),
  rate: z.union([z.literal(1), z.literal(1.15), z.literal(0.9)])
})

type Reading = {
  id: string
  state: 'loading' | 'playing' | 'failed'
  voice?: Narrator
  rate: number
}
const SpeechContext = createContext<{
  reading: Reading | null
  toggle: (id: string, text: string, options?: NarrationSettings) => void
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
  client,
  scope,
  sessionId,
  recording,
  children
}: {
  client?: RpcClient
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
  const host = typeof AudioContext !== 'undefined' ? client : undefined
  const active = useRef<AbortController | null>(null)
  const selection = useRef<NarrationSettings | null>(null)
  useEffect(() => {
    void AsyncStorage.getItem(preferencesKey)
      .then((saved) => {
        if (!saved || selection.current) {
          return
        }
        const result = preferences.safeParse(JSON.parse(saved))
        if (result.success) {
          selection.current = result.data
        }
      })
      .catch(() => {
        /* Private browsing may disable storage. */
      })
  }, [])

  const stop = useCallback(() => {
    active.current?.abort()
    active.current = null
  }, [])

  useLayoutEffect(() => {
    setReading(null)
    speech?.getVoices()
    return stop
  }, [scope, sessionId, recording, speech, stop])

  const toggle = useCallback(
    (id: string, text: string, options?: NarrationSettings) => {
      stop()
      if (!options && reading?.id === id && reading.state !== 'failed') {
        setReading(null)
        return
      }
      if (options) {
        selection.current = options
        void AsyncStorage.setItem(preferencesKey, JSON.stringify(options)).catch(() => {
          /* Keep the selection in memory. */
        })
      }
      const { voice, rate } = selection.current ?? { voice: 'Aiden', rate: 1 }
      const controller = new AbortController()
      const { signal } = controller
      active.current = controller
      const finish = (failed: boolean) => {
        if (signal.aborted) {
          return
        }
        active.current = null
        setReading(failed ? { id, state: 'failed', rate } : null)
      }
      const playing = (narrator?: Narrator) => {
        if (!signal.aborted) {
          setReading({ id, state: 'playing', voice: narrator, rate })
        }
      }
      const continueOnDevice = (passages: string[]) => {
        let index = 0
        if (signal.aborted) {
          return
        }
        if (!passages.length) {
          finish(false)
          return
        }
        const voice = speech && localVoice(speech)
        if (!speech || !voice) {
          finish(true)
          return
        }
        signal.addEventListener('abort', () => speech.cancel(), { once: true })
        playing()
        const next = () => {
          if (signal.aborted) {
            return
          }
          const chunk = passages[index++]
          if (!chunk) {
            finish(false)
            return
          }
          const utterance = new SpeechSynthesisUtterance(chunk)
          utterance.rate = rate
          utterance.voice = voice
          utterance.lang = voice.lang
          utterance.onend = next
          utterance.onerror = () => finish(true)
          speech.speak(utterance)
        }
        next()
      }
      if (
        host &&
        /[a-z]/i.test(text) &&
        !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)
      ) {
        setReading({ id, state: 'loading', voice, rate })
        const passages = [...chatSpeechChunks(text, voice === 'Kokoro' ? 200 : 360)]
        void playChatNarration(host, passages, signal, { voice, rate }, playing).then(
          continueOnDevice
        )
      } else {
        continueOnDevice([...chatSpeechChunks(text)])
      }
    },
    [reading, speech, host, stop]
  )

  const value = useMemo(
    () => ((speech || host) && !recording ? { reading, toggle } : null),
    [speech, host, recording, reading, toggle]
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
  const playing = reading !== null && reading.state !== 'failed'
  const currentVoice = reading?.voice
  const label = playing
    ? t('chat.message.stopReading', 'Stop reading')
    : t('chat.message.readAloud', 'Read aloud')
  return (
    <>
      <MobileMessageActionButton accessibilityLabel={label} onPress={() => speech.toggle(id, text)}>
        {reading?.state === 'loading' ? (
          <ActivityIndicator size="small" color={colors.textPrimary} />
        ) : playing ? (
          <Square size={17} color={colors.textPrimary} fill={colors.textPrimary} />
        ) : (
          <Volume2 size={19} color={colors.textPrimary} />
        )}
      </MobileMessageActionButton>
      {playing && currentVoice ? (
        <>
          <MobileMessageActionButton
            wide
            accessibilityLabel={t('chat.message.changeVoice', 'Change voice')}
            accessibilityValue={{ text: reading.voice }}
            onPress={() =>
              speech.toggle(id, text, {
                voice: nextVoice[currentVoice],
                rate: reading.rate
              })
            }
          >
            <Text style={styles.option}>{reading.voice}</Text>
          </MobileMessageActionButton>
          <MobileMessageActionButton
            wide
            accessibilityLabel={t('chat.message.changeSpeed', 'Change playback speed')}
            accessibilityValue={{ text: `${reading.rate}×` }}
            onPress={() =>
              speech.toggle(id, text, {
                voice: currentVoice,
                rate: reading.rate === 1 ? 1.15 : reading.rate === 1.15 ? 0.9 : 1
              })
            }
          >
            <Text style={styles.option}>{reading.rate}×</Text>
          </MobileMessageActionButton>
        </>
      ) : reading?.state === 'playing' ? (
        <Text style={styles.option}>{t('chat.message.deviceVoice', 'Device')}</Text>
      ) : null}
      {reading?.state === 'failed' ? (
        <Text style={styles.failure} accessibilityLiveRegion="polite">
          {t('chat.message.speechFailed', 'Speech unavailable')}
        </Text>
      ) : null}
    </>
  )
}

const styles = themedStyleSheet(() => ({
  option: { color: colors.textPrimary, fontSize: typography.metaSize, fontWeight: '600' },
  failure: { color: colors.statusRed, fontSize: typography.metaSize }
}))
