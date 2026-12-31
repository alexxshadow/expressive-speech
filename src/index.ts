import { Performance, type Phrase } from './performance.js'
export type { Phrase }
import { articulate, phonemes } from './articulation.js'
import { Score } from './score.js'
import { channels, sides, ease, clamp, checkSample, maxSamples, toSample,
  type Weights, type Cue, type Beat, type SpeechOptions, type SpeechFrame, type PCM } from './types.js'

export { channels, maxSamples, sampleRate, toSample } from './types.js'
export type { Channel, Weights, Cue, Beat, SpeechOptions, SpeechFrame, Head, Gaze, PCM, Pose } from './types.js'
export { phonemes }
export { bindMorphs, type MorphTarget, type Mapping } from './mapping.js'
export { SampleClock } from './clock.js'

const expressive = /^(mouthSmile|mouthDimple|mouthFrown)/
const articulators = channels.filter(k=>/^(jaw|mouth|tongue)/.test(k) && !expressive.test(k))
const expressions = channels.filter(k=>expressive.test(k))

export class Speech {
  private readonly performance: Performance
  private readonly score = new Score()
  private readonly cues: Cue[] = []
  private readonly beats: Beat[]
  private readonly rest: Weights
  private readonly relative: boolean
  private readonly offset: number
  private end?: number

  constructor(options: SpeechOptions = {}) {
    const {pcm, cues=[], beats=[], offsetMs=0, closure='absolute', rest={}} = options
    this.end = options.samples ?? pcm?.length
    if (this.end !== undefined) checkSample(this.end)
    if (pcm && this.end !== pcm.length) throw new RangeError('PCM length does not match duration')
    if (!Number.isFinite(offsetMs) || Math.abs(offsetMs)>250) throw new RangeError('Offset exceeds ±250 ms')
    this.offset = Math.round(offsetMs*24)
    if (!['jaw-relative','absolute'].includes(closure)) throw new TypeError('Unknown closure profile')
    this.relative = closure === 'jaw-relative'
    this.rest = {} as Weights
    for (const key of channels) {
      const value = rest[key] ?? 0
      if (!Number.isFinite(value) || value !== clamp(value)) throw new RangeError('Invalid rest weight')
      this.rest[key] = value
    }
    this.performance = new Performance(this.end)
    this.appendPhrases(options.phrases ?? [])
    this.appendCues(cues)
    if (!Array.isArray(beats) || beats.length>256) throw new RangeError('Invalid beats')
    this.beats = beats.map(({kind,sample})=>{
      checkSample(sample,this.end)
      if (!['question','delight','thoughtful'].includes(kind)) throw new TypeError('Unknown beat')
      return {kind,sample}
    })
    if (pcm) this.score.append(pcm)
  }

  /** Source-clock position already committed to the output device. */
  appendPhrases(batch: readonly Phrase[], committed = 0): void {
    checkSample(committed)
    if (committed && batch.some(p=>p.startSample<committed+6000)) throw Error('Late phrase')
    this.performance.append(batch, committed)
  }

  get samples(): number { return this.score.count }
  get durationSamples(): number | undefined { return this.end }

  /** Append ordered, non-overlapping cues. Invalid batches are rejected atomically. */
  appendCues(batch: readonly Cue[]): void {
    if (!Array.isArray(batch) || this.cues.length+batch.length>10000) throw new RangeError('Invalid cue count')
    let previous = this.cues[this.cues.length-1]?.endSample ?? 0
    const next: Cue[] = []
    for (const {phoneme,startSample,endSample} of batch) {
      checkSample(startSample,this.end)
      checkSample(endSample,this.end)
      if (startSample < previous || endSample <= startSample) throw new RangeError('Check cue order and duration')
      if (typeof phoneme !== 'string' || phoneme.length>4) throw new TypeError('Expected ARPAbet')
      const name = phoneme.toUpperCase().replace(/[012]$/,'')
      if (!phonemes.includes(name)) throw new TypeError('Unknown phoneme')
      next.push({phoneme:name,startSample,endSample})
      previous = endSample
    }
    this.cues.push(...next)
  }

  /** Stream consecutive audio. Model intentional silent intervals with zero PCM. */
  append(pcm: PCM): void {
    if (this.end !== undefined) throw new Error('Recording length is fixed')
    this.score.append(pcm)
  }

  finish(): void {
    if (this.end !== undefined) return
    const count = this.samples
    if (this.cues.some(c=>c.endSample>count) || this.beats.some(b=>b.sample>count))
      throw new RangeError('Timings extend past audio')
    this.performance.finish(count)
    this.end = count
  }

  at(seconds: number): SpeechFrame { return this.sample(toSample(seconds)) }

  sample(sample: number): SpeechFrame {
    checkSample(sample,maxSamples)
    const t = Math.min(sample,this.end ?? maxSamples)
    const a = articulate(this.cues,this.score,t,this.offset)
    const m = this.score.motion(t,a.active,a.contact,this.beats)
    const p = this.performance.sample(t,a.contact,a.active,m.blink)
    const speaking = this.score.voiced(t)
    // Keep acoustic accents outside semantic ownership and preserve blinks.
    for (const key of channels) {
      const value = speaking ? p.expression[key] : undefined
      if (value !== undefined) m.expression[key] = (m.expression[key] ?? 0)*(1-p.amount)+value
    }
    if (speaking) {
      m.nod += p.nod
      m.tilt += p.tilt
      m.horizontal += p.horizontal
    }
    const fade = this.end === undefined ? 1 : ease((this.end-t)/2400)
    const w = ease(t/720)*fade, e = ease(t/3000)*fade
    const weights = {...this.rest}
    const warmth = Math.max(weights.mouthSmileLeft,weights.mouthSmileRight)
    for (const key of expressions) {
      const retention = key.startsWith('mouthSmile') ? .56 : .5
      weights[key] *= 1-e+e*retention*(1-a.active)
    }
    for (const side of sides) {
      if (speaking) {
        weights[`mouthSmile${side}`] *= 1-e*p.reserve
        weights[`cheekSquint${side}`] *= 1-e*p.reserve*.72
        weights[`eyeSquint${side}`] *= 1-e*p.reserve*.72
      }
      const accent = e*a.tension*warmth*(1-weights[`eyeWide${side}`])
      for (const key of ['cheekSquint','eyeSquint'] as const) {
        const name = `${key}${side}` as const
        weights[name] = clamp(weights[name]*(1+accent*(key === 'cheekSquint' ? .22 : .12)))
      }
      const brow = `browOuterUp${side}` as const
      if (!weights[brow]) weights[brow] = accent*.045*(1-weights[`browDown${side}`])
      const blink = `eyeBlink${side}` as const
      weights[blink] += (m.blink-weights[blink])*e
    }
    for (const key of channels) {
      const value = m.expression[key]
      if (value !== undefined) weights[key] += (1-weights[key])*clamp(value)*e
    }
    for (const key of articulators) weights[key] = weights[key]*(1-w)+(a.pose[key] ?? 0)*w
    if (this.relative) weights.mouthClose *= weights.jawOpen
    return {sample:t, weights, head:{nod:m.nod*e,turn:m.turn*e,tilt:m.tilt*e},
      gaze:{horizontal:m.horizontal*e,down:m.down*e}, energy:a.energy,
      articulationWeight:w, expressionWeight:e, phoneme:w ? a.phoneme : null,
      source:!w ? 'rest' : a.phoneme ? 'timed' : a.energy>0 ? 'acoustic' : 'rest'}
  }
}

export { curves } from './curves.js'
export { analyse, direct, suggest, bindWords, type WordBound, type Direction } from './director.js'
export {Stream} from './stream.js'
