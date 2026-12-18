import { runProcess } from '@orca/process-host'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

let activeRenders = 0

/** The optional Kokoro installation lives on the paired Linux host. */
export async function narrateChatPassage(text: string, signal?: AbortSignal) {
  const cwd = join(homedir(), '.local', 'share', 'orca', 'chat-speech')
  const program = join(cwd, '.venv', 'bin', 'python')
  if (process.platform !== 'linux') {
    return null
  }
  try {
    await access(program)
  } catch {
    return null
  }
  if (activeRenders >= 2) {
    return null
  }
  activeRenders++
  try {
    // Keep conversation text off the command line and credentials out of the child.
    const result = await runProcess({
      program,
      args: ['-I', 'narrate.py'],
      cwd,
      env: { OPENBLAS_NUM_THREADS: '1' },
      input: text,
      signal,
      timeoutMs: 12_000,
      captureStdoutAsBytes: true,
      maxOutputBytes: 512 * 1024,
      killOnOutputLimit: true
    })
    if (result.code !== 0 || result.outputTruncated || !result.stdoutBytes?.length) {
      throw new Error('Chat speech synthesis failed')
    }
    return { mp3: result.stdoutBytes.toString('base64') }
  } finally {
    activeRenders--
  }
}
