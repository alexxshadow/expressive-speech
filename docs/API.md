# Expressive speech — API reference

Turn a mono recording and optional timed phonemes into a face pose at any audio sample. The TypeScript library has no runtime dependencies, renderer, account, network connection or audio-device access. It works with ESM and CommonJS.

## Performance 0.2

Use `Speech` from this package for both recorded and live lines. It consumes mono 24 kHz signed Int16 or normalised Float32 and absolute source samples. Existing untimed, cue-only and beat-only calls retain the acoustic score. A version 2 direction consists of sorted nonoverlapping `phrases` in SpeechOptions. Use the installed declarations for exact members.

```ts
import { Speech, bindWords, direct, curves, suggest, Stream } from 'expressive-speech'

// words come from verified alignment against the spoken line, including any TTS normalisation
const bounds = bindWords(words, firstWord, lastWord, accentWord)
const phrase = direct(pcm, { text: clause, scores, ...bounds, provenance: 'producer' })
const voice = new Speech({ pcm, cues, phrases: [phrase] })
const frame = voice.sample(mixerPosition)
const binary = curves(voice)
```

Before synthesis, a producer can plan delivery using `suggest(text, scores)` or explicit acting direction. Keep the character or word range until corresponding audio boundaries are available. Call bindWords with zero-based inclusive first, last and accent indices in an ordered, verified token list. Times are half-open samples. If only a phrase interval is verified, pass it to direct and omit focusSample to use an acoustic peak. The SDK never invents a timed word. Split spans longer than five seconds on verified boundaries. At most 256 spans per 180 seconds. Each span requires a focus inside its interval, intensity 0–1, and provenance authored, producer or transcript. A producer override wins. Transcript direction cannot supply an explicit intent to direct. Never treat a dictionary or fallback phone as proof of a word. Unknown timing or absent text means omit the phrase and keep the existing sound-based layer. Use an explicit neutral span for ambiguous aligned delivery.

Allowed intentions are pleased, question, concern, reflective, contrast, surprise and neutral. The default English heuristic checks negation, attribution, mixed clauses and competing labels. Scores are optional label probabilities from a trusted local speaker-text provider. Analyse one clause at a time. The phrase dynamics use short-time RMS, autocorrelation and stress. Pitch doubling, background noise, irony, reported speech and mixed feelings can defeat these heuristics. The output is a suggested delivery for a character. This API does not diagnose a person or transcribe audio.

For timed letters, use the existing matched alignment and source clock. Start from a verified producer or transcript span. If the provider has no boundary, do not spread text over elapsed time. The generic SDK trusts caller-provided provenance. The application authenticates the producer and binds timing to the right utterance. Source text need not accompany curves. Keep caller-selected blinks and gaze under the host's ownership.

```ts
const stream = new Stream()
const generation = stream.start({ phrases, cues })
const exclusive = stream.append(generation, 0, packet)
// Release PCM [0,exclusive) to the player. Continue with contiguous source offsets.
const pose = stream.sample(generation, mixerPosition)
const total = stream.finish(generation)
// Allow the remaining PCM through total, then release the face on null.
stream.cancel()
```

Stream accepts cues and additional spans with each append. Queue the timing through each packet end first. The 7440 sample holdback covers semantic lead, mouth preparation, DSP and the end fade. The host owns PCM playback and draining. At a buffer boundary pause both, respecting null at the exclusive edge. Seek only within committed audio, hold the cursor while paused, cancel the old player and start a fresh generation on interruption. For low-level Speech.appendPhrases pass the committed source cursor. New spans need 6000 samples of lead after playback has begun. The live Residence adapter accepts optional phrases on speech.started and speech.cues before the corresponding audio. It keeps the worklet's existing onPcm-before-transfer path. The independent Stream buffer is for hosts wanting offline parity. The v1 server can continue sending ordinary cues.

### Private local tool

Run `node bin/perform.mjs` with one JSON line on stdin. Use `--mcp` for stdio MCP with tools/list and tools/call named perform. The maximum input is 120000 signed PCM16 numbers, one aligned clause and optional phonemes. Use startSample and endSample relative to that buffer. A minimal timing example with silence is below. Replace the numbers with the recording's actual samples and bounds.

```json
{"text":"Is it ready?","startSample":0,"endSample":4,"pcm":[0,0,0,0],"provenance":"producer"}
```

The local tool accepts optional scores, intent, intensity, focusSample and cues. It returns the alys.curves.v2 channel order, 120-sample stride, 24 kHz source count, direction, metrics and base64 interleaved Float32 data. Use a little-endian host. One pose contains the 52 weights followed by head nod, turn and tilt then gaze horizontal and down in radians. Native consumers can interpolate at the source cursor. The browser library and CLI need no model or internet access. No media files, model weights, service keys or network client ship with the SDK.

## Local use

From the repository root, use Node 22 or newer and pnpm. To run from this prepared checkout, skip installation if the build tools are already present.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm demo
```

Open [the example](http://127.0.0.1:4899/demo/). Play the generated test tones, scrub through the four sound groups, then try a local recording. **Open audio** analyses up to 180 seconds in the browser. **Add timings** accepts a JSON document in the format below. The reference character uses Canvas 2D. Audio playback starts on request. No microphone permission is needed.

To install into another local project, run `pnpm pack` here and then `pnpm add ./expressive-speech-0.3.0.tgz` there. The package contains the built library, declarations and documentation. The editable demo and tests stay in this repository. The package name is provisional, publication is disabled and no licence has been selected.

## Sample a recording

```ts
import { Speech, toSample, type Cue } from 'expressive-speech'

const cues: Cue[] = [
  { phoneme: 'M',  startSample: toSample(0.10), endSample: toSample(0.20) },
  { phoneme: 'AA', startSample: toSample(0.20), endSample: toSample(0.46) }
]

export function makeDriver(pcm: Int16Array) {
  return new Speech({ pcm, cues, beats: [{ sample: 7200, kind: 'delight' }] })
}

// Inside a render callback, use the current source position of the audio player.
// const frame = driver.at(audio.currentTime)
// const frame = driver.sample(playedSamples)
```

CommonJS consumers can use `const { Speech } = require('expressive-speech')`. All frames are fresh. Backward seeks, repeated reads and dropped display frames work without a warm-up. Sample the original time after a playback speed change. Never multiply elapsed animation frames by a nominal audio rate.

## Time and input contract

- One sample is 1/24,000 second. Supply a mono `Int16Array` or a normalized finite `Float32Array` in [−1, 1]. Decode WAV headers, resample other rates and mix channels first. The demo uses an OfflineAudioContext at 24 kHz. Use timings for the exact decoded waveform including any initial silence.
- `new Speech({ pcm, cues?, beats?, rest?, closure?, offsetMs? })` analyses a complete buffer. Its length determines the end. For cues alone, set `samples` to the recording length. A supplied length must match any PCM. Omit both to start a stream. An open stream has no final fade until `finish()`.
- `sample(n)` accepts integer positions. `at(seconds)` rounds to the nearest sample. Times must be in [0, 180 s]. Sampling beyond a shorter recording holds its end. `samples` on the instance counts PCM received. `durationSamples` is the known end, if any.
- Cues use inclusive start and exclusive end in ordered, non-overlapping sample ranges. Up to 10,000 cues and 256 beats are accepted. Use `phonemes` for the supported ARPAbet list. Stress digits 0–2 and lower case are accepted. SIL supplies no mouth target. Timing gaps and SIL allow the acoustic fallback when audible energy is present. Unknown phones, bad ranges, overlong clips and non-finite PCM throw. Catch validation errors and deliberately retry with just PCM if appropriate.
- `offsetMs` ranges from −250 to +250. A positive value anticipates phonemes. Expression, playback and the acoustic analysis keep their source time. Optional beats are `question`, `delight` and `thoughtful`. Use sparse editorial accents.
- The sampler blends overlapping targets with 56 ms anticipation for most phones and 85 ms for rounded vowels and related sounds. It protects rapid M/B/P seals and F/V contact, interpolates diphthongs and suppresses incompatible poses. The mouth fades in over 30 ms, expression over 125 ms and both fade out over the last 100 ms.
- Analysis uses complete 10 ms windows. Energy and brightness guide effort and hiss. Emphasis, a quiet interval and phrase length influence brow motion, smiles, nods, blinks and gaze. Without cues the fallback estimates voicing and breath noise only. It cannot recognize words or infer reliable consonants. Silence alone produces no jaw oscillator. Very short sounds may blend into adjacent targets.

A valid timings file for a recording of at least 0.46 s is shown below. Optional `samples` can enforce an exact duration.

```json
{
  "cues": [
    { "phoneme": "M", "startSample": 2400, "endSample": 4800 },
    { "phoneme": "AA", "startSample": 4800, "endSample": 11040 }
  ],
  "beats": [{ "kind": "delight", "sample": 7200 }]
}
```

## Integrating a rig

Each `SpeechFrame` contains the source `sample`, 52 lower-camel-case ARKit-style `weights` in [0,1], `head`, `gaze`, `energy`, `articulationWeight`, `expressionWeight`, the strongest contributing `phoneme` (nullable) and mouth `source` (timed, acoustic or rest). The strongest cue may lead audible onset. The weights and rotations already include fades. An inactive channel uses zero or the supplied `rest` value. Use a fresh rest pose on every frame.

| Output | Typical destination |
| --- | --- |
| jawOpen, mouthClose, mouthPressLeft/Right | Jaw rotation, lip seal and compression |
| mouthRollLower, mouthUpperUpLeft/Right | Lower lip against upper teeth for F/V |
| mouthPucker, mouthFunnel, mouthStretchLeft/Right | Round, funnel and spread the lips |
| eyeBlink, cheekSquint, eyeSquint, mouthSmile, browOuterUp pairs and browInnerUp | Symmetric and asymmetric expression |
| head.turn, head.nod, head.tilt | Local Y, X, Z rotations in radians, in that order |
| gaze.horizontal, gaze.down | Radians toward character left and down. Aim eye joints or convert to eye-look morphs once |

Left and right refer to the character. Check signs in your coordinate system. Add motion to the unmodified authored head transform, with no feedback into the next frame. Gaze is separate from the 52 weights, so the host can preserve an eye target. A positive nod rotates +Z toward −Y. For a rig that uses eye-look weights, divide the gaze angle by your measured limit, clamp to [0,1] and split the two directions across the appropriate in/out and up/down pairs.

Three.js meshes need only a dictionary and influence array. Resolve bindings once per mesh. Missing targets are skipped, unrelated targets are preserved and duplicate destinations throw. A mapping value can rename, scale or disable a channel.

```ts
import { bindMorphs, type MorphTarget, type SpeechFrame } from 'expressive-speech'

export function attach(mesh: MorphTarget) {
  const apply = bindMorphs(mesh, {
    jawOpen: { name: 'Jaw_Open', gain: 1 / 0.31 },
    mouthPucker: 'Pucker',
    tongueOut: false
  })
  return (frame: SpeechFrame) => apply(frame)
}
```

The calibration uses 0.31 for full speech jaw travel and 0.58 for a full fitted smile. Only scale if your mesh expects a different range. For native ARKit-style dictionaries, use `channels` as keys. Choose `closure: 'jaw-relative'` only for rigs that expect mouthClose multiplied by jawOpen. The default is `'absolute'`. Do this once. Some rigs need separate collision limits for teeth, piercing geometry or tongue. The library does not solve mesh collisions.

## Streaming and transport

```ts
import { Speech, SampleClock, type PCM, type Cue } from 'expressive-speech'

const score = new Speech()
const clock = new SampleClock()
const generation = clock.generation

function accept(packet: PCM, cues: Cue[], audioTime: number, token: number) {
  if (token !== clock.generation) return
  score.appendCues(cues)
  score.append(packet)
  clock.enqueue(packet.length, audioTime, token)
}
function frameAt(audioTime: number) {
  const n = clock.read(audioTime)
  return score.sample(clock.drained ? 0 : n)
}
// accept(firstPacket, firstCues, context.currentTime, generation)
// clock.play(scheduledStartTime)
```

Use audio-context seconds on a single timebase. Enqueue a contiguous packet at the current clock time. After starvation pass the actual resumed audio start. The clock clamps at the last available sample and rebases when audio resumes. Encode real timeline silence as zero PCM. Keep about 300 ms of queued audio and cues for offline-like anticipation. With shorter look-ahead, new data can change a previous estimate. Only scalar features and timings are retained.

Pair `pause(now)`, `play(now)`, `seek(sample, now)` and `restart(now)` with the corresponding player operations. These methods never control a device. On cancellation stop the source, call `cancel()`, display rest and create a fresh Speech for the next utterance. Capture the current generation for each async request. Seek, restart and cancellation invalidate older tokens. `finish()` closes a stream once all audio and cues arrive. For an existing media player, read its source time directly. See [the local player](../demo/player.js) in the source repository for a Web Audio example.

## Verification and rights

`pnpm test` builds and checks both module formats, articulation, prosody, pause and restart behaviour, packet splits, gaps and rig mapping with synthetic signals. See [provenance](../PROVENANCE.md) for scope and restrictions.


### Demo direction

The four synthetic groups use authored phrases for pleasure, concern, surprise and a question. Drag the Canvas 2D face to simulate yaw and pitch. Drag from a side edge or hold Shift to roll. Double-click to reset. The drawing illustrates a subset of the channels. For a recording, provide its own matching cues and optional phrases in Add timings. Audio alone only estimates articulation and prosody. It cannot identify the meaning of a line.

After building, run `node examples/delivery.mjs` to compare three intents at the same PCM sample.
