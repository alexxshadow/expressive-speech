# ElevenLabs integration

Use the optional **server-only** adapter from `expressive-speech/elevenlabs` with Node 22+.
The rest of the SDK works independently. There is no need to manually convert provider cues.

## 1. Generate voice and align it (one server call)

```ts
import { speakElevenLabs } from 'expressive-speech/elevenlabs'

const prepared = await speakElevenLabs({
  text: "I'm delighted to meet you!",
  voiceId: process.env.ELEVENLABS_VOICE_ID!,
  apiKey: process.env.ELEVENLABS_API_KEY!
})
// Return prepared as JSON from your authenticated application backend.
// It contains the exact generated 24 kHz PCM WAV, 24 kHz sample-clock cues and expression spans.
```

Keep the key in your server environment. Never put it in client code, a public demo, or a `VITE_*` variable. Your app must authenticate callers, limit request sizes and usage, and handle provider errors before making a paid call. Use your approved ElevenLabs voice. The adapter does not publish or host an API endpoint or make hidden requests.

On the browser:
```ts
import { connectPreparedSpeech } from 'expressive-speech/browser'

// prepared is the payload from your own backend.
const connection = await connectPreparedSpeech({ prepared, audio, mesh: faceMesh })
playButton.onclick = () => connection.play()
```
Replace the mesh or provide an `onFrame` callback for another rendering engine. Call `connection.dispose()` before replacing the clip. See [React](REACT.md).

## 2. Align an existing recording

Any provider or recording works when you have its exact transcript:

```ts
import { alignElevenLabs } from 'expressive-speech/elevenlabs'

const aligned = await alignElevenLabs({
  audio: recordingBlob,
  text: transcript,
  apiKey: process.env.ELEVENLABS_API_KEY!
})
// Send aligned.timings to your client; retain the same recording.
```
```ts
const connection = await connectSpeech({ audio, file: recording, mesh: faceMesh,
  timings: aligned.timings })
```

This explicitly sends the audio and transcript to ElevenLabs; only send recordings you have permission to process. If you already have a TTS timestamp response, avoid another provider call:
```ts
import { fromElevenLabsTimestamps } from 'expressive-speech/elevenlabs'
const aligned = fromElevenLabsTimestamps(response.normalized_alignment ?? response.alignment)
```
For a forced-alignment response you already have, use `fromElevenLabsForcedAlignment(response)`.

## What is aligned?

ElevenLabs provides character/word timestamps, not exact phoneme boundaries. This adapter normalises those into the SDK's 24 kHz clock, uses the bundled CMU English pronunciation dictionary, allocates estimated phone durations within each word, and adds conservative transcript-based acting hints. It's not a phoneme recogniser or guaranteed forced phoneme alignment. No timing estimates are invented for unknown words: acoustic fallback is used and the unmatched words are returned. For higher accuracy, pass an actual phoneme aligner's output directly to the existing SDK.

Use English text for automatic dictionary pronunciation, and override regional pronunciations, names or ambiguous words explicitly, e.g. `pronunciation: { "read": ["R", "EH", "D"] }`. Other languages need their own phoneme timing provider or use acoustic-only fallback. Expression suggestions are heuristic, not reliable sentiment classification; override with authored phrase directions as needed.

Provider calls may incur charges and data retention under the customer's ElevenLabs account; only the optional server adapter transmits anything. The offline core and browser helper never contact the service. The normal SDK limits recordings to three minutes.

## Native ARKit / Unity / other renderers

For a native ARKit-based character, export the ready-to-play WAV and the 52 facial channels, three head values and two gaze values in one call:

```ts
import { speakElevenLabs, prepareNativeSpeech } from 'expressive-speech/elevenlabs'
const prepared = await speakElevenLabs({ text, voiceId, apiKey })
const native = prepareNativeSpeech(prepared)
// native.audioBase64 = WAV, native.curves.data = little-endian float32 frames (base64)
```

Play that WAV using AVAudioPlayer, AVAudioEngine or your engine's audio player. Take `currentTime * curves.rate / curves.step`, interpolate the two adjacent frames, and apply the first 52 values by `curves.channels` name to your rig. There are 57 float32 values per frame. Head and gaze are the remaining five. No browser or JavaScript runtime is needed in your native app. [Full curve format](API.md).

Official provider documentation: [Generate with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps), [Forced alignment](https://elevenlabs.io/docs/api-reference/forced-alignment/create).
