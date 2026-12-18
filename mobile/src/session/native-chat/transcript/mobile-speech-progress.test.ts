import { expect, it, vi } from 'vitest'
import { SpeechProgress } from './mobile-speech-progress'

it('bookmarks audible speech even when both sentences are already synthesized', () => {
  let clock = 11
  const progress = new SpeechProgress(['Take off.', 'Land softly.'], 1, 0)
  progress.schedule(0, () => clock, 10, 2)
  progress.seal(0)
  progress.schedule(1, () => clock, 12, 3)
  progress.seal(1)
  expect(progress.snapshot()).toEqual({ sentence: 0, percent: 20, seconds: 4, estimated: false })
  clock = 12
  expect(progress.snapshot()).toEqual({ sentence: 1, percent: 40, seconds: 3, estimated: false })
  clock = 15
  expect(progress.snapshot()).toEqual({ sentence: 2, percent: 100, seconds: 0, estimated: false })
})

it('excludes loading and buffering time and keeps the sentence until its final frame plays', () => {
  let clock = 0
  const progress = new SpeechProgress(['Take off.', 'Land softly.'], 1, 1)
  progress.schedule(1, () => clock, 4, 0.5)
  expect(progress.snapshot()).toMatchObject({ sentence: 1, percent: 50, estimated: true })
  clock = 10
  expect(progress.snapshot().sentence).toBe(1)
  progress.schedule(1, () => clock, 10, 2)
  progress.seal(1)
  expect(progress.snapshot()).toMatchObject({ sentence: 1, seconds: 2, estimated: false })
})

it('excludes time spent paused from device speech and its completed duration', () => {
  vi.useFakeTimers()
  try {
    const progress = new SpeechProgress(['Catch the landing.', 'Stand up.'], 1, 0)
    progress.startDevice(0)
    vi.advanceTimersByTime(500)
    progress.setPaused(true)
    vi.advanceTimersByTime(60_000)
    expect(progress.snapshot().sentence).toBe(0)
    progress.setPaused(false)
    vi.advanceTimersByTime(500)
    progress.finishDevice(0)
    progress.schedule(1, () => 0, 0, 1)
    progress.seal(1)
    expect(progress.snapshot()).toEqual({ sentence: 1, percent: 50, seconds: 1, estimated: false })
  } finally {
    vi.useRealTimers()
  }
})
