import * as z from 'zod'
import type { SpeechProgress } from './mobile-speech-progress'
import { splitForSpeech, type SpeechPassage } from './mobile-native-chat-speech'
import { playQwen, type QwenVoice } from './mobile-qwen-narration'

import { decodeBase64Bytes } from '../../../transport/encryption/base64-byte-codec'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../../transport/rpc/rpc-operation-result-reader'

export type Narrator = QwenVoice | 'Kokoro'
export type NarrationSettings = { voice: Narrator; rate: number }

const narration = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'speech.chat-narration',
    method: 'speech.narrate',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('narrated-passage', z.object({ mp3: z.string().min(1).max(700_000) }))
  })
)

export function prepareDeviceVoice(speech: SpeechSynthesis, signal: AbortSignal) {
  const cancel = () => {
    speech.cancel()
    if (speech.paused) {
      speech.resume()
    }
  }
  signal.addEventListener('abort', cancel, { once: true })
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

async function loadPassage(
  client: RpcClient,
  context: AudioContext,
  text: string,
  signal: AbortSignal
) {
  const response = await narration.request(
    client,
    { text },
    { timeoutMs: 15000, budgetSpansConnect: true }
  )
  const clip = narration.interpret(response)
  if (signal.aborted || !clip) {
    return null
  }
  return context.decodeAudioData(decodeBase64Bytes(clip.mp3).slice().buffer)
}

/** Return unread passages so the phone can continue if the host or decoder fails. */
export async function playChatNarration(
  client: RpcClient,
  passages: SpeechPassage[],
  progress: SpeechProgress,
  signal: AbortSignal,
  { voice, rate }: NarrationSettings,
  onStart: (voice: Narrator, audio: AudioContext) => void,
  onBlocked: () => void
): Promise<SpeechPassage[]> {
  let index = 0
  let remaining = passages
  let context: AudioContext | undefined
  let settlePlayback: (() => void) | undefined
  const close = () => {
    settlePlayback?.()
    if (context && context.state !== 'closed') {
      void context.close()
    }
  }
  try {
    // iOS needs resume inside the tap, before the first RPC.
    const audio = new AudioContext()
    context = audio
    signal.addEventListener('abort', close, { once: true })
    // Some iPhones require another tap to resume after navigating back.
    const pendingResume = setTimeout(() => {
      if (!signal.aborted && audio.state === 'suspended') {
        onBlocked()
      }
    }, 1500)
    try {
      await audio.resume()
    } catch {
      if (!signal.aborted) {
        onBlocked()
      }
      return []
    } finally {
      clearTimeout(pendingResume)
    }
    const load = (text: string) => loadPassage(client, audio, text, signal).catch(() => null)
    if (signal.aborted || !passages[0]) {
      return []
    }
    if (voice !== 'Kokoro') {
      const played = await playQwen(client, audio, passages, progress, voice, rate, signal, () =>
        onStart(voice, audio)
      )
      remaining = passages.slice(played).flatMap((passage) => splitForSpeech(passage, 200))
      if (signal.aborted || !remaining.length) {
        return []
      }
    }
    let pending = load(remaining[0].text)
    while (!signal.aborted) {
      const buffer = await pending
      if (signal.aborted || !buffer) {
        break
      }
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate
      source.connect(audio.destination)
      const ended = new Promise<void>((resolve) => {
        settlePlayback = resolve
        source.onended = () => resolve()
      })
      const passage = remaining[index]
      const at = audio.currentTime
      source.start(at)
      progress.schedule(passage.sentence, () => audio.currentTime, at, buffer.duration / rate)
      if (passage.last) {
        progress.seal(passage.sentence)
      }
      if (index === 0) {
        onStart('Kokoro', audio)
      }
      // Bound prefetch to one passage while playback is paused.
      const next = remaining[index + 1]
      if (next) {
        pending = load(next.text)
      }
      await ended
      settlePlayback = undefined
      index++
      if (!next) {
        break
      }
    }
  } catch {
    // The device voice can take over when Web Audio is unavailable.
    return remaining.slice(index)
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
  return remaining.slice(index)
}
