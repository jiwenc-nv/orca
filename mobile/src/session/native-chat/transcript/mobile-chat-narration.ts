import { z } from 'zod'
import { decodeBase64Bytes } from '../../../transport/base64-byte-codec'
import type { RpcClient } from '../../../transport/rpc-client'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../../transport/rpc-operation'
import { rpcResultVariant } from '../../../transport/rpc-operation-result-reader'

const narration = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'speech.chat-narration',
    method: 'speech.narrate',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('narrated-passage', z.object({ mp3: z.string().min(1).max(700_000) }))
  })
)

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

/** Return the first unread passage so the phone can continue if the host or decoder fails. */
export async function playChatNarration(
  client: RpcClient,
  passages: string[],
  signal: AbortSignal,
  onStart: () => void
): Promise<number> {
  let index = 0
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
    await audio.resume()
    const load = (text: string) => loadPassage(client, audio, text, signal).catch(() => null)
    if (signal.aborted || !passages[0]) {
      return 0
    }
    let pending = load(passages[0])
    while (!signal.aborted) {
      const buffer = await pending
      if (signal.aborted || !buffer) {
        break
      }
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(audio.destination)
      const ended = new Promise<void>((resolve) => {
        settlePlayback = resolve
        source.onended = () => resolve()
      })
      source.start()
      if (index === 0) {
        onStart()
      }
      // Bound prefetch to one passage. A stop never queues the rest of the reply.
      const next = passages[index + 1]
      if (next) {
        pending = load(next)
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
    return index
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
  return index
}
