import { spawnProcess } from '@orca/process-host'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const cwd = join(homedir(), '.local', 'share', 'orca', 'chat-speech', 'qwen')
const program = join(cwd, '.venv', 'bin', 'python')

function startWorker() {
  const child = spawnProcess({
    program,
    args: ['-I', 'qwen_stream.py'],
    cwd,
    stdio: 'pipe',
    env: {
      PATH: '/usr/bin:/bin',
      HOME: homedir(),
      HF_HUB_OFFLINE: '1',
      OPENBLAS_NUM_THREADS: '1',
      OMP_NUM_THREADS: '4'
    }
  })
  const lines = createInterface({ input: child.stdout })
  const reader = lines[Symbol.asyncIterator]()
  const stop = () => {
    if (worker?.child === child) {
      worker = undefined
    }
    lines.close()
    if (child.exitCode === null && !child.killed) {
      child.kill('SIGKILL')
    }
  }
  child.stderr.resume()
  for (const stream of [child, child.stdin, child.stdout, child.stderr, lines]) {
    stream.on('error', stop)
  }
  child.once('close', stop)
  return { child, reader, stop }
}

let worker: ReturnType<typeof startWorker> | undefined
let idle: NodeJS.Timeout | undefined
let pending = Promise.resolve()
let requests = 0

/** One GPU graph at a time. Leave room for a replacement tap while Stop drains. */
export async function streamQwenNarration(
  request: { text: string; voice: 'Aiden' | 'Ryan' },
  signal: AbortSignal,
  emit: (pcm: string) => void
): Promise<void> {
  if (process.platform !== 'linux') {
    return
  }
  try {
    await access(program)
  } catch {
    return
  }
  if (requests >= 3) {
    return
  }
  requests++
  const previous = pending
  let release!: () => void
  pending = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await previous
    if (signal.aborted) {
      return
    }
    clearTimeout(idle)
    const current = (worker ??= startWorker())
    const cancel = () => current.child.stdin.write('\n')
    const deadline = setTimeout(current.stop, 30_000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      current.child.stdin.write(`${JSON.stringify(request)}\n`)
      for (let i = 0; i < 50; i++) {
        const { done, value } = await current.reader.next()
        if (done || value.length > 96_000) {
          break
        }
        if (value === '') {
          idle = setTimeout(current.stop, 10 * 60_000)
          idle.unref()
          return
        }
        if (!signal.aborted) {
          emit(value)
        }
      }
      throw new Error('Incomplete Qwen narration')
    } catch (error) {
      current.stop()
      throw error
    } finally {
      clearTimeout(deadline)
      signal.removeEventListener('abort', cancel)
    }
  } finally {
    requests--
    release()
  }
}
