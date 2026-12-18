import AsyncStorage from '@react-native-async-storage/async-storage'
import * as z from 'zod'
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
import { Pressable, Text, View } from 'react-native'
import { Volume2 } from 'lucide-react-native'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { pressedStyle, radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import {
  playChatNarration,
  prepareDeviceVoice,
  type NarrationSettings,
  type Narrator
} from './mobile-chat-narration'
import { speechSentences, speechPassages, type SpeechPassage } from './mobile-native-chat-speech'
import { SpeechProgress } from './mobile-speech-progress'
import { MobileSpeechProgressButton } from './MobileSpeechProgressButton'
import { usePlaybackWakeLock } from '../../../platform/use-playback-wake-lock'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import { nativeChatMessageCopyText } from '../../../../../src/shared/native-chat/transcript/messages/native-chat-message-copy-text'

const nextVoice = { Aiden: 'Ryan', Ryan: 'Kokoro', Kokoro: 'Aiden' } as const
const preferencesKey = 'chat.readAloud.v1'
const preferences = z.object({
  voice: z.enum(['Aiden', 'Ryan', 'Kokoro']),
  rate: z.union([z.literal(1), z.literal(1.15), z.literal(0.9)])
})

type Bookmark = { id: string; settings: NarrationSettings; sentence: number; paused: boolean }
// Tabs unmount the provider. Keep only positions, never message text or audio.
const bookmarks = new Map<string, Bookmark>()
type Reading = {
  id: string
  state: 'loading' | 'playing' | 'paused' | 'failed'
  progress: SpeechProgress
  voice?: Narrator
  rate: number
}
const SpeechContext = createContext<{
  reading: Reading | null
  toggle: (id: string, text: string, options?: NarrationSettings) => void
} | null>(null)

type SpeechProviderProps = {
  client?: RpcClient
  messages: NativeChatMessage[]
  scope: string
  sessionId: string | null
  recording: boolean
  children: ReactNode
}

// Own playback above virtualized rows so scrolling a reply offscreen doesn't interrupt it.
export function MobileNativeChatSpeechProvider(props: SpeechProviderProps): React.JSX.Element {
  const key = JSON.stringify([props.scope, props.sessionId])
  return <MobileNativeChatSpeechSession key={key} {...props} />
}

function MobileNativeChatSpeechSession({
  client,
  messages,
  scope,
  sessionId,
  recording,
  children
}: SpeechProviderProps): React.JSX.Element {
  const speech =
    typeof window !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'
      ? window.speechSynthesis
      : undefined
  const [reading, setReading] = useState<Reading | null>(null)
  const host = typeof AudioContext !== 'undefined' ? client : undefined
  const active = useRef<{
    id: string
    controller: AbortController
    settings: NarrationSettings
    progress: SpeechProgress
    togglePause: () => void
  } | null>(null)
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

  const key = JSON.stringify([scope, sessionId])
  const stop = useCallback(() => {
    active.current?.controller.abort()
    active.current = null
  }, [])

  usePlaybackWakeLock(reading?.state === 'playing' && !recording)

  const start = useCallback(
    ({ id, settings, sentence: first, paused }: Bookmark, text: string) => {
      const { voice, rate } = settings
      const sentences = speechSentences(text)
      if (first >= sentences.length) {
        return
      }
      const progress = new SpeechProgress(sentences, rate, first)
      const controller = new AbortController()
      const { signal } = controller
      signal.addEventListener('abort', () => setReading(null), { once: true })
      const base = { id, rate, progress }
      const finish = (failed: boolean) => {
        if (signal.aborted) {
          return
        }
        active.current = null
        setReading(failed ? { ...base, state: 'failed' } : null)
      }
      const pauseAtSentence = () => {
        if (signal.aborted) {
          return
        }
        progress.setPaused(true)
        controller.abort()
        setReading({ ...base, voice, state: 'paused' })
      }
      const playback = { id, controller, progress, settings, togglePause: pauseAtSentence }
      active.current = playback
      if (paused) {
        pauseAtSentence()
        return
      }
      const playing = (narrator?: Narrator, audio?: AudioContext) => {
        if (signal.aborted) {
          return
        }
        const update = () =>
          setReading({
            ...base,
            state: progress.paused ? 'paused' : 'playing',
            voice: narrator
          })
        playback.togglePause = () => {
          progress.setPaused(!progress.paused)
          update()
          if (audio) {
            void (progress.paused ? audio.suspend() : audio.resume()).catch(pauseAtSentence)
          } else if (progress.paused) {
            speech?.pause()
          } else {
            speech?.resume()
          }
        }
        update()
      }
      const continueOnDevice = (passages: SpeechPassage[]) => {
        let index = 0
        if (signal.aborted) {
          return
        }
        if (!passages.length) {
          finish(false)
          return
        }
        const device = speech && prepareDeviceVoice(speech, signal)
        if (!speech || !device) {
          finish(true)
          return
        }
        const next = () => {
          if (signal.aborted) {
            return
          }
          if (progress.paused) {
            pauseAtSentence()
            return
          }
          const passage = passages[index++]
          if (!passage) {
            finish(false)
            return
          }
          const utterance = new SpeechSynthesisUtterance(passage.text)
          utterance.rate = rate
          utterance.voice = device
          utterance.lang = device.lang
          utterance.onstart = () => {
            progress.startDevice(passage.sentence)
            playing()
          }
          utterance.onend = () => {
            if (passage.last) {
              progress.finishDevice(passage.sentence)
            }
            next()
          }
          utterance.onerror = (event) =>
            event.error === 'not-allowed' ? pauseAtSentence() : finish(true)
          speech.speak(utterance)
        }
        next()
      }
      setReading({ ...base, state: 'loading', voice })
      if (
        host &&
        /[a-z]/i.test(text) &&
        !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)
      ) {
        const passages = speechPassages(sentences, first, voice === 'Kokoro' ? 200 : 360)
        void playChatNarration(
          host,
          passages,
          progress,
          signal,
          settings,
          playing,
          pauseAtSentence
        ).then(continueOnDevice)
      } else {
        continueOnDevice(speechPassages(sentences, first, 200))
      }
    },
    [speech, host]
  )

  useLayoutEffect(() => {
    speech?.getVoices()
    return () => {
      const previous = active.current
      if (!previous) {
        return
      }
      const { id, settings, progress } = previous
      const { sentence, percent } = progress.snapshot()
      if (scope && percent < 100) {
        bookmarks.set(key, { id, settings, sentence, paused: progress.paused })
        if (bookmarks.size > 32) {
          const oldest = bookmarks.keys().next().value
          if (oldest) {
            bookmarks.delete(oldest)
          }
        }
      }
      previous.controller.abort()
      active.current = null
    }
  }, [key, scope, speech])

  useLayoutEffect(() => {
    if (recording) {
      stop()
      bookmarks.delete(key)
      return
    }
    const saved = bookmarks.get(key)
    if (!saved || active.current) {
      return
    }
    const message = messages.find((item) => item.id === saved.id && item.role === 'assistant')
    if (!message) {
      return
    }
    bookmarks.delete(key)
    start(saved, nativeChatMessageCopyText(message))
  }, [key, messages, recording, start, stop])

  const toggle = useCallback(
    (id: string, text: string, options?: NarrationSettings) => {
      const same = reading?.id === id ? reading : undefined
      bookmarks.delete(key)
      const current = active.current
      if (!options && current?.id === id && !current.controller.signal.aborted) {
        current.togglePause()
        return
      }
      const sentence = same?.progress.snapshot().sentence ?? 0
      stop()
      if (options) {
        selection.current = options
        void AsyncStorage.setItem(preferencesKey, JSON.stringify(options)).catch(() => {
          /* Keep the selection in memory. */
        })
      }
      const settings = options ??
        (same?.state === 'paused' && same.voice
          ? { voice: same.voice, rate: same.rate }
          : selection.current) ?? { voice: 'Aiden', rate: 1 }
      const paused = !!options && same?.state === 'paused'
      start({ id, settings, sentence, paused }, text)
    },
    [key, reading, start, stop]
  )

  const value = useMemo(
    () => ((speech || host) && !recording ? { reading, toggle } : null),
    [speech, host, recording, reading, toggle]
  )
  return <SpeechContext value={value}>{children}</SpeechContext>
}

export function MobileNativeChatSpeechControls({ id, text }: { id: string; text: string }) {
  const speech = useContext(SpeechContext)
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  if (!speech) {
    return null
  }
  const reading = speech.reading?.id === id ? speech.reading : null
  const toggle = () => speech.toggle(id, text)
  if (!reading || reading.state === 'failed') {
    const listen = t('chat.message.readAloud', 'Listen')
    return (
      <Pressable
        style={({ pressed }) => [styles.listen, pressed && pressedStyle]}
        accessibilityRole="button"
        accessibilityLabel={listen}
        onPress={toggle}
      >
        <Volume2 size={18} color={colors.textSecondary} />
        {reading ? (
          <Text style={styles.failure} accessibilityLiveRegion="polite">
            {t('chat.message.speechFailed', 'Speech unavailable')}
          </Text>
        ) : (
          <Text style={styles.listenLabel}>{listen}</Text>
        )}
      </Pressable>
    )
  }

  const { voice, rate, state } = reading
  return (
    <View style={styles.player}>
      <MobileSpeechProgressButton progress={reading.progress} state={state} onPress={toggle} />
      {voice ? (
        <>
          <Pressable
            style={({ pressed }) => [styles.option, pressed && pressedStyle]}
            accessibilityRole="button"
            accessibilityLabel={t('chat.message.changeVoice', 'Change voice')}
            accessibilityValue={{ text: voice }}
            onPress={() => speech.toggle(id, text, { voice: nextVoice[voice], rate })}
          >
            <Text style={styles.optionLabel}>{voice}</Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable
            style={({ pressed }) => [styles.option, pressed && pressedStyle]}
            accessibilityRole="button"
            accessibilityLabel={t('chat.message.changeSpeed', 'Change playback speed')}
            accessibilityValue={{ text: `${rate}×` }}
            onPress={() =>
              speech.toggle(id, text, {
                voice,
                rate: rate === 1 ? 1.15 : rate === 1.15 ? 0.9 : 1
              })
            }
          >
            <Text style={styles.optionLabel}>{rate}×</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.optionLabel}>{t('chat.message.deviceVoice', 'Device')}</Text>
      )}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  listen: {
    marginStart: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingStart: spacing.sm
  },
  listenLabel: { color: colors.textSecondary, fontSize: typography.bodySize, fontWeight: '500' },
  failure: { color: colors.statusRed, fontSize: typography.metaSize },
  player: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radii.surface,
    backgroundColor: colors.composerSurface,
    borderColor: colors.composerBorder,
    borderWidth: 1
  },
  option: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  optionLabel: { color: colors.textPrimary, fontSize: typography.bodySize, fontWeight: '600' },
  divider: { height: spacing.lg, width: 1, backgroundColor: colors.translucentFill }
}))
