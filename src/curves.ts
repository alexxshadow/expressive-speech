import {channels} from './types.js'
import type {Speech} from './index.js'

/** Fixed-stride little-endian pose stream. Native readers interpolate at the mixer cursor. */
export function curves(voice: Speech) {
  const samples=voice.durationSamples
  if (!samples || samples!==voice.samples) throw Error('Finish PCM before export')
  const step=120
  const data=new Float32Array(Math.ceil(samples/step)*57)
  let index=0
  for (let t=0;t<samples;t+=step) {
    const {weights,head,gaze}=voice.sample(t)
    for (const key of channels) data[index++]=weights[key]
    data.set([head.nod,head.turn,head.tilt,gaze.horizontal,gaze.down],index)
    index+=5
  }
  return {schema:'alys.curves.v2' as const,rate:24000,step,samples,channels,data}
}
