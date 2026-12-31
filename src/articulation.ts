import { clamp, ease, sides, type Cue, type Pose } from './types.js'
import type { Score } from './score.js'

// Jaw, horizontal stretch, lower lip, upper lip, funnel, pucker, tongue.
function shape(jaw: number, spread=0, lower=0, upper=0, funnel=0, pucker=0, tongue=0): number[] {
  return [jaw,spread,lower,upper,funnel,pucker,tongue]
}
const shapes = {
  closed:shape(0), fv:shape(.119,0,0,.16), th:shape(.102,0,.035,.035,0,0,.12),
  dental:shape(.080,.052), s:shape(.038,.136,0,.048), sh:shape(.063,0,0,0,.16,.21),
  r:shape(.105,0,0,0,.105,.18), l:shape(.139,0,.04,0,0,0,.034), back:shape(.133),
  aa:shape(.294,0,.055,.038), ae:shape(.243,.153,.034), eh:shape(.175,.148,0,.026),
  iy:shape(.098,.26,0,.050), ah:shape(.159,0,.018), oh:shape(.192,0,0,0,.386,.232),
  uw:shape(.061,0,0,0,.181,.61)
}
type Shape = keyof typeof shapes
const groups: Record<string,Shape> = {
  P:'closed', B:'closed', M:'closed', F:'fv', V:'fv', TH:'th', DH:'th', T:'dental', D:'dental', N:'dental',
  S:'s', Z:'s', SH:'sh', ZH:'sh', CH:'sh', JH:'sh', R:'r', ER:'r', L:'l', K:'back', G:'back', NG:'back',
  HH:'ah', AA:'aa', AO:'oh', AE:'ae', EH:'eh', IH:'eh', IY:'iy', AH:'ah', UH:'uw', UW:'uw', W:'uw', Y:'iy'
}
const transitions: Partial<Record<string,[Shape,Shape]>> = {
  AY:['aa','iy'], AW:['aa','uw'], EY:['eh','iy'], OW:['oh','uw'], OY:['oh','iy']
}
export const phonemes = Object.freeze([...Object.keys(groups),...Object.keys(transitions),'SIL'])

export function articulate(cues: readonly Cue[], score: Score, t: number, offset: number) {
  const pos = t+offset
  let lo = 0, hi = cues.length
  while (lo < hi) {
    const mid = (lo+hi) >>> 1
    if (cues[mid].endSample < pos-1680) lo = mid+1
    else hi = mid
  }
  const sum = shape(0)
  let total=0, seal=0, tuck=0, strongest=0, phoneme: string | null = null
  for (let i=lo; i<cues.length; i++) {
    const cue = cues[i]
    if (cue.startSample > pos+2160) break
    const pair = transitions[cue.phoneme], first = pair?.[0] ?? groups[cue.phoneme]
    if (!first) continue
    const length = cue.endSample - cue.startSample, age = pos - cue.startSample
    const lead = first === 'uw' || first === 'oh' || first === 'sh' ? 2040 : 1344
    const weight = ease((age+lead)/(lead+Math.min(540,length*.35))) *
      ease((length-age+1248)/(1248+Math.min(720,length*.4)))
    if (weight > strongest) { strongest = weight; phoneme = cue.phoneme }
    if (first === 'closed') {
      let anticipation = 1776
      const previous = cues[i-1]
      if (previous && ['fv','uw'].includes(groups[previous.phoneme])) {
        const center = Math.floor((previous.startSample+previous.endSample)/2)
        anticipation = Math.min(anticipation, Math.max(960,(cue.startSample-center)*1.16))
      }
      seal = Math.max(seal, ease((age+anticipation)/(anticipation-96)) *
        ease((length-age+1008)/(1008+Math.min(300,length*.32))))
    }
    if (first === 'fv') tuck = Math.max(tuck, ease((age+1584)/1704)*ease((length-age+1224)/1344))
    const phase = pair ? ease((age/length-.26)/.63) : 0
    for (let j=0; j<sum.length; j++) {
      sum[j] += shapes[first][j]*weight*(1-phase)
      if (pair) sum[j] += shapes[pair[1]][j]*weight*phase
    }
    total += weight
  }
  const [jaw, spread, lower, upper, funnel, pucker, tongue] = sum.map(x=>x/Math.max(1,total))
  const level = score.level(t)
  const activity = clamp(total)
  const fallback = (1-activity)*level.energy
  const hiss = Math.min(fallback,(1-activity)*level.hiss)
  const effort = score.count ? .69+.31*level.energy : 1
  const free = (1-tuck)*(1-seal), contact = tuck*(1-seal)
  const active = Math.max(activity,fallback)
  const tension = level.energy*free*active
  const pose: Pose = {
    jawOpen:(jaw*effort+.144*fallback-.099*hiss)*free+.119*contact+.003*seal,
    mouthFunnel:funnel*free, mouthPucker:pucker*free, tongueOut:tongue*free,
    jawForward:.024*tension, mouthRollLower:.87*contact, mouthClose:.91*seal
  }
  for (const side of sides) {
    pose[`mouthStretch${side}`] = (spread+.09*hiss)*free
    pose[`mouthLowerDown${side}`] = lower*free
    pose[`mouthUpperUp${side}`] = upper*free+.16*contact
    pose[`mouthPress${side}`] = .44*seal
  }
  return {pose, active, tension, energy:level.energy, phoneme,
    contact:Math.max(seal,contact,clamp((pucker+funnel)*free))}
}
