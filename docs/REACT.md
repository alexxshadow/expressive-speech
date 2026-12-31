# React integration (optional)

The SDK has no React dependency. You can use this effect in an existing React or React Three Fiber app. Supply your already-loaded face mesh and a selected voice File. The audio element owns playback; `connectSpeech` owns the local object URL and stops updating the rig on cleanup.

```tsx
import { useEffect, useState } from 'react'
import { connectSpeech, type SpeechConnection } from 'expressive-speech/browser'
import type { MorphTarget } from 'expressive-speech'

export function useExpressiveSpeech(
  audio: HTMLAudioElement | null,
  file: File | null,
  mesh: MorphTarget | null
) {
  const [speech, setSpeech] = useState<SpeechConnection | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSpeech(null)
    setError(null)
    if (!audio || !file || !mesh) return
    const controller = new AbortController()
    connectSpeech({ audio, file, mesh, signal: controller.signal })
      .then(session => {
        if (!controller.signal.aborted) setSpeech(session)
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(String(error))
      })
    return () => controller.abort()
  }, [audio, file, mesh])

  return { speech, error }
}
```

Pass `speech?.play()` to your Play button or provide native `<audio controls>`. The audio element, file and mesh should be stable values, rather than recreating them every render. Use `onFrame` if you also want to drive head and eye transforms. A native Swift character can use the 57-value-per-frame curves output instead; see the [API reference](API.md).
