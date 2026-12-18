import { streamQwenNarration } from '../../../../speech/qwen-narration'
import { narrateChatPassage } from '../../../../speech/chat-narration'
import { defineMethod, defineStreamingMethod } from '../../core'
import {
  CancelNarration,
  StreamNarration,
  ChatNarration,
  DictationChunk,
  DictationHandle,
  DictationSetup,
  DictationStart,
  OpenAiSpeechKeySet,
  SpeechModelAction,
  SpeechModelDelete,
  SpeechSetupRead
} from '../../../../../shared/rpc-contract/speech/speech-params'

function narrationKey(connectionId: string | undefined, requestId: string | undefined): string {
  return `speech:${JSON.stringify([connectionId, requestId])}`
}

export const SPEECH_METHODS = [
  defineStreamingMethod({
    name: 'speech.narrateStream',
    permission: 'workspace',
    share: 'not-shared',
    params: StreamNarration,
    handler: async (params, { runtime, signal, connectionId, requestId }, emit) => {
      if (signal?.aborted) {
        return
      }
      const controller = new AbortController()
      const cancel = () => controller.abort()
      const registration = runtime.registerOwnedSubscriptionCleanup(
        narrationKey(connectionId, requestId),
        cancel,
        connectionId
      )
      signal?.addEventListener('abort', cancel, { once: true })
      try {
        await streamQwenNarration(params, controller.signal, (pcm) => emit({ type: 'audio', pcm }))
        emit({ type: 'end' })
      } finally {
        signal?.removeEventListener('abort', cancel)
        registration.releaseIfCurrent()
      }
    }
  }),
  defineMethod({
    name: 'speech.cancelNarration',
    permission: 'workspace',
    share: 'not-shared',
    params: CancelNarration,
    handler: async ({ requestId }, { runtime, connectionId }) => {
      runtime.cleanupSubscription(narrationKey(connectionId, requestId))
      return { cancelled: true }
    }
  }),
  defineMethod({
    name: 'speech.narrate',
    permission: 'workspace',
    share: 'not-shared',
    params: ChatNarration,
    handler: ({ text }, { signal }) => narrateChatPassage(text, signal)
  }),
  defineMethod({
    name: 'speech.models.list',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechSetupRead,
    handler: async (params, { runtime }) => runtime.listMobileSpeechModels(params ?? {})
  }),
  defineMethod({
    name: 'speech.models.download',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechModelAction,
    handler: async (params, { runtime }) => runtime.downloadMobileSpeechModel(params.modelId)
  }),
  defineMethod({
    name: 'speech.models.delete',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechModelDelete,
    handler: async (params, { runtime }) =>
      runtime.deleteMobileSpeechModel(params.modelId, params.locale)
  }),
  defineMethod({
    name: 'speech.dictation.setup',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationSetup,
    handler: async (params, { runtime }) =>
      runtime.configureMobileDictation({
        ...(params.enabled !== undefined ? { enabled: params.enabled } : {}),
        ...(params.modelId !== undefined ? { modelId: params.modelId } : {}),
        ...(params.dictationMode !== undefined ? { dictationMode: params.dictationMode } : {}),
        ...(params.dictationHoldToRecord !== undefined
          ? { dictationHoldToRecord: params.dictationHoldToRecord }
          : {}),
        locale: params.locale
      })
  }),
  defineMethod({
    name: 'speech.dictation.start',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationStart,
    handler: async (params, { runtime, clientId }) =>
      runtime.startMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.chunk',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationChunk,
    handler: (params, { runtime, clientId }) => runtime.feedMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.finish',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationHandle,
    handler: async (params, { runtime, clientId }) =>
      runtime.finishMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationHandle,
    handler: async (params, { runtime, clientId }) =>
      runtime.cancelMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.openAiKey.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.getOpenAiSpeechKeyStatus()
  }),
  defineMethod({
    name: 'speech.openAiKey.set',
    permission: 'settings-write',
    share: 'not-shared',
    params: OpenAiSpeechKeySet,
    handler: async (params, { runtime }) => runtime.setOpenAiSpeechKey(params.apiKey)
  }),
  defineMethod({
    name: 'speech.openAiKey.clear',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.clearOpenAiSpeechKey()
  })
]
