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
    '2 s, 3 meters per second'
  ])
})

it('keeps a sentence with its units and expands acceleration before splitting', () => {
  const reply = 'Gravity is 9.81 m/s². Update the PD controller at 50 Hz.'
  expect([...chatSpeechChunks(reply, 44)]).toEqual([
    'Gravity is 9.81 meters per second squared.',
    'Update the P D controller at 50 hertz.'
  ])
})
