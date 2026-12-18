type Timing = {
  now: () => number
  start: number
  duration: number
  complete: boolean
}

function estimate(text: string, rate: number): number {
  const words = text.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\p{N}]+|[^\s\p{P}]/gu
  )
  return Math.max(0.7, (words?.length ?? 1) / 2.7) / rate
}

// Playback follows the audio clock. Qwen can already be sending the next sentence.
export class SpeechProgress {
  private readonly estimates: number[]
  private readonly timings = new Map<number, Timing>()
  private percent = 0
  private pausedAt?: number
  private pausedDuration = 0

  constructor(
    sentences: string[],
    rate: number,
    readonly start: number
  ) {
    this.estimates = sentences.map((sentence) => estimate(sentence, rate))
  }

  schedule(sentence: number, now: () => number, at: number, seconds: number) {
    const previous = this.timings.get(sentence)?.duration ?? 0
    this.timings.set(sentence, {
      now,
      start: at - previous,
      duration: previous + seconds,
      complete: false
    })
  }

  seal(sentence: number) {
    const timing = this.timings.get(sentence)
    if (timing) {
      timing.complete = true
    }
  }

  get paused() {
    return this.pausedAt !== undefined
  }

  setPaused(paused: boolean) {
    if (paused) {
      this.pausedAt ??= performance.now()
    } else if (this.pausedAt !== undefined) {
      this.pausedDuration += performance.now() - this.pausedAt
      this.pausedAt = undefined
    }
  }

  startDevice(sentence: number) {
    // Web Audio freezes its own clock on suspend. Device speech uses wall time.
    const now = () => ((this.pausedAt ?? performance.now()) - this.pausedDuration) / 1000
    if (!this.timings.has(sentence)) {
      this.schedule(sentence, now, now(), this.estimates[sentence])
    }
  }

  finishDevice(sentence: number) {
    const timing = this.timings.get(sentence)
    if (timing) {
      timing.duration = Math.max(0, timing.now() - timing.start)
      timing.complete = true
    }
  }

  snapshot() {
    let position = this.estimates.length
    let played = 0
    let remaining = 0
    let estimated = false
    for (const [index, weight] of this.estimates.entries()) {
      if (index < this.start) {
        played += weight
        continue
      }
      const timing = this.timings.get(index)
      const elapsed = timing
        ? Math.max(0, Math.min(timing.duration, timing.now() - timing.start))
        : 0
      if (timing?.complete && elapsed >= timing.duration) {
        played += timing.duration
        continue
      }
      position = Math.min(position, index)
      const duration = timing?.complete
        ? timing.duration
        : Math.max(weight, timing?.duration ?? 0, elapsed + 0.3)
      estimated ||= !timing?.complete
      played += elapsed
      remaining += duration - elapsed
    }
    // Refining a duration while streaming should never move the bar backwards.
    this.percent = Math.max(
      this.percent,
      position === this.estimates.length
        ? 100
        : Math.min(99, Math.floor((played / (played + remaining)) * 100))
    )
    return { sentence: position, percent: this.percent, seconds: Math.ceil(remaining), estimated }
  }
}
