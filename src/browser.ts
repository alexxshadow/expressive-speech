/** Optional browser helpers. Import expressive-speech/browser; the core stays DOM-free. */
import { Speech, bindMorphs, sampleRate, maxSamples, type SpeechOptions,
  type SpeechFrame, type MorphTarget, type Mapping } from './index.js'

/** Decode a browser-supported audio file into the mono 24 kHz PCM expected by Speech. */
export async function decodeSpeechAudio(file: Blob): Promise<Float32Array> {
  if (file.size === 0 || file.size > 32_000_000) throw new RangeError('Choose audio under 32 MB')
  const decoder = new OfflineAudioContext(1, 1, sampleRate)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  if (!buffer.length || buffer.length > maxSamples) throw new RangeError('Choose up to three minutes of audio')
  const pcm = new Float32Array(buffer.length)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel)
    for (let i = 0; i < pcm.length; i++) pcm[i] += input[i] / buffer.numberOfChannels
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.max(-1, Math.min(1, pcm[i]))
  return pcm
}

export interface ClockBinding { update(): SpeechFrame; dispose(): void }

/** Bind an existing audio element and score to a renderer. Playback remains host-owned. */
export function attachSpeech(audio: HTMLMediaElement, score: Speech, apply: (frame: SpeechFrame) => void): ClockBinding {
  let frameId: number | undefined
  let disposed = false
  const update = () => {
    const duration = score.durationSamples ?? score.samples
    const sample = Math.round(Math.max(0, Math.min(duration / sampleRate, Number.isFinite(audio.currentTime) ? audio.currentTime : 0)) * sampleRate)
    const frame = score.sample(sample)
    if (!disposed) apply(frame)
    return frame
  }
  const stop = () => {
    if (frameId !== undefined) cancelAnimationFrame(frameId)
    frameId = undefined
  }
  const tick = () => {
    frameId = undefined
    if (!disposed && !audio.paused && !audio.ended) {
      update()
      frameId = requestAnimationFrame(tick)
    }
  }
  const start = () => {
    stop()
    if (disposed) return
    update()
    if (!audio.paused && !audio.ended) frameId = requestAnimationFrame(tick)
  }
  const hold = () => { stop(); update() }
  const listeners: [string, EventListener][] = [
    ['play', start], ['playing', start], ['pause', hold], ['ended', hold],
    ['seeking', update], ['seeked', start], ['ratechange', update],
    ['timeupdate', update], ['loadedmetadata', update], ['emptied', hold]
  ]
  for (const [event, listener] of listeners) audio.addEventListener(event, listener)
  try { start() } catch (error) {
    disposed = true; stop()
    for (const [event, listener] of listeners) audio.removeEventListener(event, listener)
    throw error
  }
  return {
    update,
    dispose() {
      if (disposed) return
      disposed = true; stop()
      for (const [event, listener] of listeners) audio.removeEventListener(event, listener)
    }
  }
}

export interface ConnectSpeechOptions {
  /** Existing audio element; this helper assigns it a local object URL for file. */
  audio: HTMLAudioElement
  file: Blob
  /** An ARKit-named Three.js mesh, or multiple face meshes. Optional with onFrame. */
  mesh?: MorphTarget | readonly MorphTarget[]
  mapping?: Mapping
  /** Optional phoneme cues, expression spans and calibration, at the decoded source clock. */
  timings?: Omit<SpeechOptions, 'pcm'>
  /** Apply head/gaze or adapt weights to another 3D engine. */
  onFrame?: (frame: SpeechFrame) => void
  signal?: AbortSignal
}

export interface SpeechConnection extends ClockBinding { readonly score: Speech; play(): Promise<void>; pause(): void }

/** Set up audio, analysis, facial bindings and sample-clocked animation in one call.
 * Call play() from a user gesture and dispose() before selecting another file.
 */
export async function connectSpeech({audio, file, mesh, mapping, timings, onFrame, signal}: ConnectSpeechOptions): Promise<SpeechConnection> {
  if (!mesh && !onFrame) throw new TypeError('Provide a face mesh or onFrame callback')
  signal?.throwIfAborted()
  const pcm = await decodeSpeechAudio(file)
  signal?.throwIfAborted()
  const score = new Speech({...timings, pcm})
  const meshes: readonly MorphTarget[] = mesh ? (Array.isArray(mesh) ? mesh : [mesh as MorphTarget]) : []
  const bindings = meshes.map(target => bindMorphs(target, mapping))
  const apply = (frame: SpeechFrame) => {
    for (const render of bindings) render(frame)
    onFrame?.(frame)
  }
  const url = URL.createObjectURL(file)
  let binding: ClockBinding | undefined
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    signal?.removeEventListener('abort', dispose)
    binding?.dispose()
    if (audio.src === url) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    URL.revokeObjectURL(url)
  }
  try {
    audio.src = url
    binding = attachSpeech(audio, score, apply)
    signal?.addEventListener('abort', dispose, {once: true})
    signal?.throwIfAborted()
    return {
      score,
      update: () => binding!.update(),
      play: () => disposed ? Promise.reject(new Error('Speech connection disposed')) : audio.play(),
      pause: () => { if (!disposed) audio.pause() },
      dispose
    }
  } catch (error) {
    dispose()
    throw error
  }
}

/** The JSON returned by a trusted app server using speakElevenLabs, or another
 * provider producing equivalent encoded audio and SDK timings. No API key goes here. */
export interface PreparedSpeechInput {
  audioBase64: string
  mimeType: 'audio/mpeg' | 'audio/wav'
  timings: Omit<SpeechOptions, 'pcm'>
}
export async function connectPreparedSpeech(options: Omit<ConnectSpeechOptions,'file'|'timings'> & {
  prepared: PreparedSpeechInput
}): Promise<SpeechConnection> {
  const {prepared,...connection} = options
  if (!prepared || !['audio/mpeg','audio/wav'].includes(prepared.mimeType) ||
      typeof prepared.audioBase64 !== 'string' || !prepared.audioBase64.length || prepared.audioBase64.length > 44_000_000)
    throw new TypeError('Expected prepared speech audio and timings')
  const raw = atob(prepared.audioBase64)
  const bytes = Uint8Array.from(raw, x=>x.charCodeAt(0))
  return connectSpeech({...connection,file:new Blob([bytes],{type:prepared.mimeType}),timings:prepared.timings})
}
