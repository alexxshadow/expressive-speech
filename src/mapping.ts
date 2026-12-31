import { channels, clamp, type Channel, type SpeechFrame } from './types.js'

export interface MorphTarget {
  morphTargetDictionary?: Record<string,number>
  morphTargetInfluences?: number[] | Float32Array
}
export type Mapping = Partial<Record<Channel, string | false | {name: string; gain: number}>>

/** Resolve once after loading a Three.js mesh. Unrelated morphs stay untouched. */
export function bindMorphs(mesh: MorphTarget, mapping: Mapping = {}): (frame: SpeechFrame)=>void {
  const dictionary = mesh.morphTargetDictionary
  const weights = mesh.morphTargetInfluences
  if (!dictionary || !weights) throw new TypeError('Missing morph targets')
  const bindings: {key: Channel; index: number; gain: number}[] = []
  const used = new Set<number>()
  for (const key of channels) {
    const target = mapping[key] ?? key
    if (target === false) continue
    const {name,gain} = typeof target==='string' ? {name:target,gain:1} : target
    if (!Number.isFinite(gain) || gain<0) throw new RangeError('Invalid morph gain')
    if (!Object.prototype.hasOwnProperty.call(dictionary,name)) continue
    const index = dictionary[name]
    if (!Number.isInteger(index) || index<0 || index>=weights.length || used.has(index))
      throw new RangeError('Invalid or duplicate morph index')
    used.add(index)
    bindings.push({key,index,gain})
  }
  return frame=>{
    for (const {key,index,gain} of bindings) weights[index] = clamp(frame.weights[key]*gain)
  }
}
