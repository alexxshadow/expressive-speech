// Run after pnpm build. Compare three deliveries at a fixed PCM cursor.
import { Speech } from 'expressive-speech'

const pcm = Float32Array.from({length:24000},(_,i)=>.2*Math.sin(i*Math.PI/75))
const cues = [{phoneme:'AA',startSample:4800,endSample:16800}]
for (const intent of ['pleased','neutral','concern']) {
  const phrases = [{
    startSample:4800, focusSample:10800, endSample:16800,
    intensity:1, intent, provenance:'authored'
  }]
  const frame = new Speech({pcm,cues,phrases}).sample(10800)
  const {browInnerUp, mouthSmileLeft, mouthFrownLeft, jawOpen} = frame.weights
  console.log({intent,browInnerUp,mouthSmileLeft,mouthFrownLeft,jawOpen})
}
