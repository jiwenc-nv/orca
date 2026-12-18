import { useEffect } from 'react'

/** The OS can revoke a lock whenever the page is hidden or power is low. */
export function usePlaybackWakeLock(playing: boolean): void {
  useEffect(() => {
    if (!playing || typeof document === 'undefined' || !navigator.wakeLock) {
      return
    }
    let lock: WakeLockSentinel | undefined
    let generation = 0
    function release() {
      generation++
      void lock?.release().catch(() => {})
      lock = undefined
    }
    function sync() {
      release()
      if (document.visibilityState !== 'visible') {
        return
      }
      const current = generation
      void navigator.wakeLock
        .request('screen')
        .then((acquired) => {
          if (current === generation) {
            lock = acquired
          } else {
            return acquired.release()
          }
        })
        .catch(() => {
          // Power policy or an embedded browser can deny the request without blocking playback.
        })
    }
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      document.removeEventListener('visibilitychange', sync)
      release()
    }
  }, [playing])
}
