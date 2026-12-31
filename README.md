# Expressive Speech

Make your 3D character speak using an audio file and its existing facial rig. Expressive Speech is a zero-runtime-dependency TypeScript SDK that produces 52 ARKit-style facial animation weights, plus head and gaze motion.

**Two ways to start:** use any recording locally with estimated mouth movement, or use the built-in ElevenLabs adapter for word-aligned speech and expression. No manual timestamp conversion required. Only the optional provider adapter sends audio or text to ElevenLabs.

[Try the photoreal Alys demo](https://expressive-speech-production.up.railway.app/)

## What do I need?

- A rigged character with ARKit-style facial blendshapes (or a mapping to your own morph target names).
- An audio file, or decoded mono PCM. A microphone, voice service and speech recognition are optional.
- Your existing renderer (e.g. Three.js). This SDK animates a rig rather than supplying a character, renderer or voice.

| Input | What you get |
| --- | --- |
| Audio only | Estimated mouth shapes, speech rhythm, blinks and prosody-driven expression. No words or reliable individual phonemes. |
| ElevenLabs audio + transcript or TTS | Word-aligned estimated phonemes and transcript-based expression, automatically converted. |
| Audio + actual phoneme timings | More precise lip sync, including mouth closures and rounded sounds. |
| Audio + timings + phrase directions | Meaning-aware character expressions, for example concern or delight, based on supplied acting direction or aligned text. |

ElevenLabs supplies word/character timestamps. The SDK estimates phoneme cues within those boundaries using an English pronunciation dictionary. Actual phoneme timings from another aligner remain supported.

## 1. Install locally

This is a private repository and a local package, not yet published on npm. From an authorised checkout (Node 22+, pnpm):

```sh
pnpm install --frozen-lockfile
pnpm pack
```

In your application:

```sh
pnpm add /path/to/expressive-speech-0.4.0.tgz
```

Try the included simple reference rig with `pnpm demo` and open [localhost:4899/demo](http://127.0.0.1:4899/demo/). Open Audio accepts a local recording.

## 2. Best starting point for ElevenLabs voices

On your backend (Node 22+):

```ts
import { speakElevenLabs } from 'expressive-speech/elevenlabs'

const prepared = await speakElevenLabs({
  text: "I'm delighted to meet you!",
  voiceId: process.env.ELEVENLABS_VOICE_ID!,
  apiKey: process.env.ELEVENLABS_API_KEY!
})
// Return this JSON from your authenticated app backend.
```

In your browser, use your existing audio element and ARKit-named face mesh:

```ts
import { connectPreparedSpeech } from 'expressive-speech/browser'

const speech = await connectPreparedSpeech({ prepared, audio, mesh: faceMesh })
playButton.onclick = () => speech.play()
```

That's it. Audio and the animation are driven by the same playback clock. Keep your provider key exclusively on your server. If you already have a recording and its transcript, use `alignElevenLabs({audio, text, apiKey})` on your server instead and pass the returned `timings` to `connectSpeech`. If you already have ElevenLabs timestamps, convert them locally without an API request.

[ElevenLabs quickstart, existing recordings, pronunciation overrides, and data handling](docs/ELEVENLABS.md).

## 3. Browser + existing 3D character (any audio, no provider)

For a Three.js mesh whose morph targets have ARKit-style names (such as `jawOpen` and `mouthSmileLeft`), the browser helper handles audio decoding, playback-clock synchronisation and facial weights for you.

```ts
import { connectSpeech } from 'expressive-speech/browser'

// Your existing HTML audio element, selected audio File and character mesh.
const speech = await connectSpeech({ audio, file, mesh: faceMesh })

// Call from your Play button (browser audio requires a user gesture).
playButton.onclick = () => speech.play()
pauseButton.onclick = () => speech.pause()

// Before replacing the recording or dismantling the character:
const cleanup = () => speech.dispose()
```

Keep your existing renderer and render loop. The helper does not create or replace them. It follows the audio element's playback position (not a frame counter), including pause, seek and playback-speed changes. It also supports an array of meshes.

If your blendshapes have different names, supply a mapping:

```ts
const speech = await connectSpeech({
  audio, file, mesh: faceMesh,
  mapping: {
    jawOpen: { name: 'Jaw_Open', gain: 1 / 0.31 },
    mouthPucker: 'Pucker',
    tongueOut: false
  }
})
```

For a custom renderer, supply `onFrame` instead of `mesh` and apply `frame.weights` to your own 52-channel facial rig. Head and gaze are separate radians; compose them with your rig's existing head and eye transforms if desired.

```ts
const speech = await connectSpeech({
  audio, file,
  onFrame: ({ weights, head, gaze }) => character.applySpeechPose(weights, head, gaze)
})
```

Here `character.applySpeechPose` is your own rig adapter. The SDK cannot infer how your engine's bones are arranged.

For React, call the setup inside an effect and abort it on cleanup. See the [React example](docs/REACT.md).

## 4. Optional: supply exact phoneme timings and expression

Pass the actual phoneme times for the exact recording; samples are at 24,000 per second, with start inclusive/end exclusive. For example, if this recording has an M followed by an AA:

```ts
const speech = await connectSpeech({
  audio, file, mesh: faceMesh,
  timings: {
    cues: [
      { phoneme: 'M', startSample: 2400, endSample: 4800 },
      { phoneme: 'AA', startSample: 4800, endSample: 11040 }
    ]
  }
})
```

Replace these example times with actual aligned timings. The optional ElevenLabs adapter in section 2 automates character/word alignment and pronunciation estimation. The core does not transcribe recordings or guarantee exact phoneme boundaries from a waveform. Actual phoneme timings from any provider can be supplied here.

For expression, provide `phrases` with aligned sample ranges and acting intent. See [the API reference](docs/API.md) for phrase direction, text suggestions and streaming.

## 5. Other platforms (ARKit / custom renderers)

The core API can run outside the browser with decoded mono 24 kHz signed Int16 or normalised Float32 PCM:

```ts
import { Speech } from 'expressive-speech'

const score = new Speech({ pcm: mono24kHz })
const frame = score.at(audioPlaybackSeconds)
applyBlendshapes(frame.weights)
```

Sample the score at your audio player's position on every render tick. `frame.head` and `frame.gaze` are optional additional motion. For a native Swift/ARKit app, use the generated curves output instead of running TypeScript natively. See the [CLI/streaming/curves reference](docs/API.md).

## More details

- [ElevenLabs quickstart](docs/ELEVENLABS.md): two calls from voice to animation, or align existing recordings.
- [Full API reference](docs/API.md): streaming, semantic direction, timing, rig calibration and MCP.
- [Source and distribution notes](PROVENANCE.md).
- `pnpm test` runs the SDK tests. No external service or runtime dependency is required.

The browser helper is optional. The core SDK remains independent of DOM, rendering, audio playback and accounts.
