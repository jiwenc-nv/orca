import { expect, it } from 'vitest'
import { chatSpeechChunks } from './mobile-native-chat-speech'

it('reads labels and separates paragraphs, list items and cells in a spoken reply', () => {
  const reply = [
    '## Landing',
    'Check **speed** in the [paper](https://example.org/paper).',
    '',
    '- Predict touchdown',
    '- Check `v` again',
    '',
    '| Time | Speed |',
    '| --- | --- |',
    '| 2 s | 3 m/s |'
  ].join('\n')
  expect([...chatSpeechChunks(reply)]).toEqual([
    'Landing',
    'Check speed in the paper.',
    'Predict touchdown',
    'Check v again',
    'Time, Speed',
    '2 s, 3 m/s'
  ])
})
