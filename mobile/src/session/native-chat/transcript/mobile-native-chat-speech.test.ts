import { expect, it } from 'vitest'
import { speechSentences, speechPassages } from './mobile-native-chat-speech'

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
  expect(speechSentences(reply)).toEqual([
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
  expect(speechPassages(speechSentences(reply), 0, 44).map((p) => p.text)).toEqual([
    'Gravity is 9.81 meters per second squared.',
    'Update the P D controller at 50 hertz.'
  ])
})

it('rewinds to a whole sentence even if the engine split it into several requests', () => {
  const sentences = speechSentences(
    'Take a step. Hold the pose for 2.5 seconds, then jump. Breathe.'
  )
  expect(speechPassages(sentences, 1, 30)).toEqual([
    { text: 'Hold the pose for 2.5 seconds,', sentence: 1, last: false },
    { text: 'then jump.', sentence: 1, last: true },
    { text: 'Breathe.', sentence: 2, last: true }
  ])
})
