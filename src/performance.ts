import { checkSample, clamp, ease, sides, type Pose } from './types.js'

// Independent pose targets. Head and gaze are in radians. Mouth contact wins.
const targets = {
  // inner, outer L/R, knit, wide, cheek, squint, smile, frown, nod, tilt, glance
  pleased:    [.22,.22,.17,0,0,.46,.19,.38,0,.031,-.022,.008],
  question:   [.51,.62,.35,0,.26,.04,0,.05,0,-.034,.057,.018],
  concern:    [.70,.04,.07,.36,0,.12,.13,0,.19,.019,-.041,-.014],
  reflective: [.13,.06,.23,.27,0,.08,.18,0,.04,.037,.018,-.066],
  contrast:   [.06,.08,.02,.51,0,.21,.22,0,0,.052,-.014,.012],
  surprise:   [.64,.57,.6,0,.5,.09,0,.08,0,-.045,-.012,0],
  neutral:    [0,0,0,0,0,0,0,0,0,0,0,0],
} as const

export interface Phrase {
  intent: keyof typeof targets
  intensity: number
  startSample: number
  endSample: number
  focusSample: number
  provenance: 'authored' | 'producer' | 'transcript'
}

export class Performance {
  private spans: Phrase[] = []
  constructor(private readonly end?: number) {}

  append(batch: readonly Phrase[], committed = 0): void {
    if (!Array.isArray(batch) || this.spans.length + batch.length > 256) throw Error('Phrase count')
    let previous = this.spans[this.spans.length-1]?.endSample ?? 0
    const next = batch.map<Phrase>(({intent,intensity,startSample,endSample,focusSample,provenance}: Phrase) => {
      for (const t of [startSample,endSample,focusSample]) checkSample(t,this.end)
      if (typeof provenance !== 'string' || typeof intent !== 'string' || !Object.prototype.hasOwnProperty.call(targets,intent) ||
          !['authored','producer','transcript'].includes(provenance) ||
          !Number.isFinite(intensity) || intensity !== clamp(intensity) ||
          startSample < previous || startSample < committed || focusSample < startSample ||
          focusSample >= endSample || endSample-startSample > 120000) throw Error('Invalid phrase')
      previous = endSample
      return {intent,intensity,startSample,endSample,focusSample,provenance}
    })
    this.spans.push(...next)
  }

  finish(samples: number): void {
    if (this.spans.some(span=>span.endSample>samples)) throw Error('Phrase exceeds PCM')
  }

  sample(t: number, contact: number, active: number, blink: number) {
    const expression: Pose = {}
    let nod=0, tilt=0, horizontal=0, amount=0, reserve=0
    for (const span of this.spans) {
      const {startSample:start,endSample:end,focusSample:focus,intensity,intent} = span
      if (t < start-6000) break
      if (t > end+10800) continue
      const [inner,left,right,knit,wide,cheek,squint,smile,frown,pitch,roll,look] = targets[intent]
      // Lead with the brow. Let the cheek settle later than the eyes.
      const envelope = (delay: number) => {
        const x = t-delay
        const phrase = ease((x-start+4800)/6000)*ease((end+8400-x)/9600)
        const accent = ease(1-Math.abs(x-focus)/(x<focus ? 5400 : 9000))
        return intensity*(.58*phrase+.42*accent)
      }
      const brow=envelope(-1200), eyes=envelope(0), soft=envelope(1920)
      amount += eyes
      if (intent !== 'pleased') reserve += soft*(intent === 'concern' ? 1.8 : 1.15)
      nod += pitch*ease(1-Math.abs(t-focus-1680)/6600)*intensity
      tilt += roll*eyes
      horizontal += look*brow
      expression.browInnerUp = (expression.browInnerUp ?? 0)+inner*brow
      for (const side of sides) {
        const add = (name: keyof Pose, value: number) => {
          expression[name] = (expression[name] ?? 0)+value
        }
        add(`browOuterUp${side}`,(side==='Left'?left:right)*brow)
        add(`browDown${side}`,knit*eyes)
        add(`eyeWide${side}`,wide*eyes*(1-blink))
        add(`eyeSquint${side}`,squint*soft*(1-blink))
        add(`cheekSquint${side}`,cheek*soft)
        const free = soft*(1-contact)*(1-.38*active)
        add(`mouthSmile${side}`,smile*free)
        add(`mouthFrown${side}`,frown*free)
      }
    }
    return {expression,nod,tilt,horizontal,amount:clamp(amount),reserve:clamp(reserve)}
  }
}
