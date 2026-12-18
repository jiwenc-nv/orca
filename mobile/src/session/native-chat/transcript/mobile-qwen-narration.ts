import * as z from 'zod'
import type { SpeechPassage } from './mobile-native-chat-speech'
import type { SpeechProgress } from './mobile-speech-progress'
import { decodeCanonicalBase64Bytes } from '../../../transport/encryption/base64-byte-codec'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'

export type QwenVoice = 'Aiden' | 'Ryan'
const frame = z.object({ type: z.literal('audio'), pcm: z.string().min(4).max(96_000) })
const end = z.object({ type: z.literal('end') })

function readPassage(
  client: RpcClient,
  text: string,
  voice: QwenVoice,
  signal: AbortSignal,
  enqueue: (bytes: Uint8Array) => void
): Promise<boolean> {
  return new Promise((resolve) => {
    let closed = false
    let unsubscribe: (() => void) | undefined
    let count = 0
    function finish(ok: boolean) {
      if (closed) {
        return
      }
      closed = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      unsubscribe?.()
      resolve(ok && count > 0)
    }
    const cancel = () => finish(false)
    const timer = setTimeout(cancel, 32_000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      unsubscribe = client.subscribe('speech.narrateStream', { text, voice }, (message) => {
        if (closed) {
          return
        }
        if (end.safeParse(message).success) {
          finish(true)
          return
        }
        const parsed = frame.safeParse(message)
        const bytes = parsed.success && decodeCanonicalBase64Bytes(parsed.data.pcm)
        if (!bytes || !bytes.length || bytes.length % 2 || ++count > 50) {
          cancel()
          return
        }
        try {
          enqueue(bytes)
        } catch {
          cancel()
        }
      })
      // A disconnected client can reject synchronously inside subscribe.
      if (closed) {
        unsubscribe()
      }
    } catch {
      cancel()
    }
  })
}

export async function playQwen(
  client: RpcClient,
  audio: AudioContext,
  passages: SpeechPassage[],
  progress: SpeechProgress,
  voice: QwenVoice,
  rate: number,
  signal: AbortSignal,
  onStart: () => void
): Promise<number> {
  let until = 0
  let index = 0
  let drained = Promise.resolve()
  let unblock: (() => void) | undefined
  const cancel = () => unblock?.()
  signal.addEventListener('abort', cancel, { once: true })
  const enqueue = (bytes: Uint8Array) => {
    const samples = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
    const buffer = audio.createBuffer(1, bytes.length / 2, 24_000)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < channel.length; i++) {
      channel[i] = samples.getInt16(i * 2, true) / 32768
    }
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    source.connect(audio.destination)
    const startAt = until > audio.currentTime ? until : audio.currentTime + 0.1
    source.start(startAt)
    progress.schedule(
      passages[index].sentence,
      () => audio.currentTime,
      startAt,
      buffer.duration / rate
    )
    if (!until) {
      onStart()
    }
    until = startAt + buffer.duration / rate
    drained = new Promise<void>((resolve) => {
      unblock = resolve
      source.onended = () => resolve()
    })
  }
  try {
    while (index < passages.length && !signal.aborted) {
      const passage = passages[index]
      const ok = await readPassage(client, passage.text, voice, signal, enqueue)
      if (!ok) {
        break
      }
      if (passage.last) {
        progress.seal(passage.sentence)
      }
      index++
      // Request the next passage with two seconds left, even if synthesis runs far ahead.
      while (index < passages.length && !signal.aborted) {
        const delay = until - audio.currentTime - 2
        if (audio.state === 'suspended') {
          await new Promise<void>((resolve) => {
            unblock = resolve
            audio.addEventListener('statechange', () => resolve(), { once: true, signal })
          })
          continue
        }
        if (delay <= 0) {
          break
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delay * 1000)
          unblock = () => {
            clearTimeout(timer)
            resolve()
          }
        })
      }
    }
    if (!signal.aborted) {
      await drained
    }
    return index
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
