export const sampleRate = 24_000
export const maxSamples = 180 * sampleRate
export const channels = Object.freeze([
  'eyeBlinkLeft','eyeLookDownLeft','eyeLookInLeft','eyeLookOutLeft','eyeLookUpLeft','eyeSquintLeft','eyeWideLeft',
  'eyeBlinkRight','eyeLookDownRight','eyeLookInRight','eyeLookOutRight','eyeLookUpRight','eyeSquintRight','eyeWideRight',
  'jawForward','jawRight','jawLeft','jawOpen','mouthClose','mouthFunnel','mouthPucker','mouthRight','mouthLeft',
  'mouthSmileLeft','mouthSmileRight','mouthFrownLeft','mouthFrownRight','mouthDimpleLeft','mouthDimpleRight',
  'mouthStretchLeft','mouthStretchRight','mouthRollLower','mouthRollUpper','mouthShrugLower','mouthShrugUpper',
  'mouthPressLeft','mouthPressRight','mouthLowerDownLeft','mouthLowerDownRight','mouthUpperUpLeft','mouthUpperUpRight',
  'browDownLeft','browDownRight','browInnerUp','browOuterUpLeft','browOuterUpRight','cheekPuff','cheekSquintLeft',
  'cheekSquintRight','noseSneerLeft','noseSneerRight','tongueOut'
] as const)
export type Channel = typeof channels[number]
export type Weights = Record<Channel,number>
export type Pose = Partial<Weights>
export type PCM = Int16Array | Float32Array
export interface Cue { phoneme: string; startSample: number; endSample: number }
export interface Beat { sample: number; kind: 'question' | 'delight' | 'thoughtful' }
export interface SpeechOptions {
  phrases?: readonly import("./performance.js").Phrase[]
  pcm?: PCM
  cues?: readonly Cue[]
  beats?: readonly Beat[]
  /** Source length. Inferred from a complete PCM buffer. Omit for streaming. */
  samples?: number
  /** Positive values advance articulation only. */
  offsetMs?: number
  rest?: Pose
  closure?: 'absolute' | 'jaw-relative'
}
export interface Head { nod: number; turn: number; tilt: number }
export interface Gaze { horizontal: number; down: number }
export interface SpeechFrame {
  sample: number
  weights: Weights
  /** Radians, already faded. */
  head: Head
  gaze: Gaze
  energy: number
  articulationWeight: number
  expressionWeight: number
  phoneme: string | null
  source: 'timed' | 'acoustic' | 'rest'
}
export const sides = ['Left','Right'] as const
export const clamp = (x: number): number => Math.max(0, Math.min(1, x))
export function ease(value: number): number {
  const x = clamp(value)
  return x*x*(3-2*x)
}
export function checkSample(t: number, max = maxSamples): void {
  if (!Number.isSafeInteger(t) || t < 0 || t > max) throw new RangeError('Invalid sample position')
}
export function toSample(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 180) throw new RangeError('Expected 0–180 seconds')
  return Math.round(seconds * sampleRate)
}
