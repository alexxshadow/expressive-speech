import { Speech } from './index.js'
import { checkSample, type SpeechOptions, type PCM, type Cue } from './types.js'
import type { Phrase } from './performance.js'

/** Feed all timing through the packet end before releasing its PCM.
 * The host must stop its player when discarding a generation. */
export class Stream {
  private voice?: Speech
  private generation = 0
  private committed = 0

  start(options: Pick<SpeechOptions,'phrases'|'cues'|'rest'|'offsetMs'|'closure'> = {}) {
    this.cancel()
    this.voice = new Speech({rest:options.rest,cues:options.cues,phrases:options.phrases,
      closure:options.closure,offsetMs:options.offsetMs})
    return this.generation
  }

  cancel(): void {
    this.generation++
    this.voice=undefined
    this.committed=0
  }

  private current(id: number) {
    if (!this.voice || id!==this.generation) throw Error('Inactive stream')
    return this.voice
  }

  append(id: number, start: number, pcm: PCM, cues: Cue[]=[], phrases: Phrase[]=[]) {
    const voice=this.current(id)
    if (start!==voice.samples || voice.durationSamples!==undefined) throw Error('Packet order')
    try {
      voice.appendPhrases(phrases,this.committed)
      voice.appendCues(cues)
      voice.append(pcm)
      // 250 ms semantic lead + 60 ms analysis and articulation margin.
      return this.committed=Math.max(0,voice.samples-7440)
    } catch (error) {
      this.cancel()
      throw error
    }
  }

  finish(id: number) {
    const voice=this.current(id)
    voice.finish()
    return this.committed=voice.samples
  }

  sample(id: number, position: number) {
    const voice=this.current(id)
    checkSample(position,this.committed)
    if (position===voice.durationSamples || position===this.committed) return null
    return voice.sample(position)
  }
}
