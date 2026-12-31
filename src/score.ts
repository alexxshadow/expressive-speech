import { clamp, ease, maxSamples, sides, type Beat, type PCM, type Pose } from './types.js'

interface Window { energy: number; brightness: number }
interface Accent { sample: number; strength: number; turn: number }
const f = Math.fround

// Round the accumulator like a float DSP path. Discrete peak and blink decisions
// must survive packet boundaries and close contests between adjacent windows.
export class Score {
  private windows: Window[] = []
  private accents: Accent[] = []
  private blinks: number[] = []
  private energy = 0
  private difference = 0
  private last = 0
  private quiet = 0
  private lastVoice = 0
  private peak = f(.08)
  count = 0

  append(pcm: PCM): void {
    if (!(pcm instanceof Int16Array || pcm instanceof Float32Array)) throw new TypeError('Expected mono PCM')
    if (this.count + pcm.length > maxSamples) throw new RangeError('Recording exceeds 180 seconds')
    const scale = pcm instanceof Int16Array ? 1/32768 : 1
    if (scale === 1 && !pcm.every(x => Number.isFinite(x) && Math.abs(x) <= 1))
      throw new RangeError('Expected normalized finite samples')
    for (const value of pcm) {
      const v = value * scale, d = f(v - this.last)
      this.energy = f(this.energy + f(v*v))
      this.difference = f(this.difference + f(d*d))
      this.last = v
      if (++this.count % 240 === 0) this.finishWindow()
    }
  }

  private finishWindow(): void {
    const rms = f(Math.sqrt(f(this.energy / 240)))
    const brightness = clamp(f(Math.sqrt(f(this.difference / Math.max(.00001, this.energy)))))
    this.difference = this.energy = 0
    this.peak = Math.max(f(.06), f(this.peak * f(.991)), rms)
    const energy = f(clamp(f(Math.sqrt(f(rms / this.peak)))) * ease((rms-.003)/.017))
    const w = this.windows
    w.push({ energy, brightness })
    if (energy > .16) {
      this.lastVoice = this.count
      this.quiet = 0
    } else this.quiet++
    const since = this.count - (this.blinks[this.blinks.length-1] ?? -15600)
    if (this.lastVoice && ((this.quiet === 9 && since > 49200) ||
        (since > 105600 && energy < .32 && this.count - this.lastVoice < 960))) {
      this.blinks.push(this.count - 480)
    }
    if (w.length < 11) return
    const i = w.length - 6, sample = i*240 + 120
    const local = w[i], left = w[i-5].energy, right = w[i+5].energy
    const prominence = local.energy - (left + right)*.5
    if (local.energy <= .54 || prominence <= .11 || local.brightness >= .62 ||
        sample - (this.accents[this.accents.length-1]?.sample ?? -24000) <= 11520) return
    for (let j=i-3; j<=i+3; j++) if (w[j].energy > local.energy) return
    this.accents.push({ sample, strength: clamp(.5*local.energy + .75*prominence), turn: left > right ? -1 : 1 })
  }

  voiced(t: number): boolean {
    const center = Math.floor(t/240)
    for (let i=Math.max(0,center-35); i<=center+25 && i<this.windows.length; i++) {
      if (this.windows[i].energy>.16) return true
    }
    return false
  }

  level(t: number): {energy: number; hiss: number} {
    const index = Math.floor(t/240)
    let energy = 0, hiss = 0
    for (let i=Math.max(0,index-5); i<=index+5 && i<this.windows.length; i++) {
      const w = this.windows[i]
      const weight = Math.max(0,1-Math.abs(i*240+120-t)/1320)/5.5
      energy += w.energy * weight
      hiss += w.energy * ease((w.brightness-.31)/.45) * weight
    }
    return {energy:clamp(energy), hiss:clamp(hiss)}
  }

  motion(t: number, active: number, contact: number, beats: readonly Beat[]) {
    const pulse = (center: number, lead: number, tail: number) =>
      ease(1 - Math.abs(center-t) / (center > t ? lead : tail))
    let nod=0, turn=0, tilt=0, horizontal=0, down=0, blink=0
    let lift=0, warmth=0, focus=0, asymmetry=0
    for (let i=this.accents.length-1; i>=0; i--) {
      const {sample:a, strength:s, turn:sign} = this.accents[i]
      if (a < t-15600) break
      if (a > t+5760) continue
      const brow = s*pulse(a-1440,3840,6720)
      lift += brow
      asymmetry += sign*brow
      warmth += s*pulse(a+2400,5520,10320)
      focus += s*pulse(a+4800,3120,5760)
      nod += s*(.022*pulse(a+1680,4080,5760) - .011*pulse(a-2400,3120,3840))
      turn += sign*s*.016*pulse(a+1680,5520,8400)
      tilt += sign*s*.010*pulse(a+2880,6240,9840)
      horizontal += sign*s*.021*pulse(a-2160,1680,4800)
    }
    for (const beat of beats) {
      const amount = pulse(beat.sample,7440,10080)
      if (beat.kind === 'question') {
        lift += .68*amount
        tilt += .021*amount
        nod -= .012*amount
      } else if (beat.kind === 'delight') warmth += .8*amount
      else focus += .72*amount
    }
    for (let i=this.blinks.length-1; i>=0; i--) {
      const b = this.blinks[i]
      if (b < t-12000) break
      if (b > t+2400) continue
      blink = Math.max(blink, ease((t-b)/1620)*(1-ease((t-b-2130)/3400)))
      down = .027*pulse(b+2760,3960,7440)
      nod += .011*pulse(b+3840,5520,8160)
    }
    const soft = clamp(warmth), crease = clamp(focus), mouth = (1-contact)*(1-.45*active)
    const expression: Pose = { browInnerUp: .14*clamp(lift) }
    for (const side of sides) {
      const bias = side === 'Left' ? 1 : -1
      expression[`browOuterUp${side}`] = Math.min(.19,.14*lift + .042*asymmetry*bias)
      expression[`browDown${side}`] = .045*crease*(1-clamp(lift))
      expression[`cheekSquint${side}`] = soft*.105 + crease*.030
      expression[`eyeSquint${side}`] = (.042*soft+.024*crease)*(1-blink)
      expression[`mouthSmile${side}`] = Math.max(0,soft-.36*crease)*mouth*(.114+bias*.009)
      expression[`mouthDimple${side}`] = .045*mouth*soft
      expression[`mouthFrown${side}`] = Math.max(0,crease-soft)*mouth*.048
    }
    return {nod, turn, tilt, horizontal, down, blink, expression}
  }
}
