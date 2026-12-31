import {checkSample,clamp,type PCM} from './types.js'
import {Performance,type Phrase} from './performance.js'

export interface Direction {
  text: string
  provenance: Phrase['provenance']
  intent?: Phrase['intent']
  intensity?: number
  scores?: Record<string,number>
  startSample: number
  endSample: number
  focusSample?: number
}

// Text is a suggestion about the speaker's delivery. Never score a listener.
export function suggest(text: string, scores: Record<string,number> = {}): Phrase['intent'] {
  if (typeof text !== 'string' || !text.trim() || text.length>4000 ||
      !scores || typeof scores !== 'object' || Array.isArray(scores) ||
      Object.values(scores).some(v=>!Number.isFinite(v)||clamp(v)!==v)) throw Error('Invalid evidence')
  const peak = (...keys: string[]) => Math.max(...keys.map(k=>scores[k] ?? 0))
  const sad = peak('sadness','grief','remorse','disappointment','fear','nervousness')
  const joy = peak('joy','amusement','excitement','gratitude','love','admiration')
  if (/\b(but|although|however|said|told|yet)\b|["“”]/i.test(text)) return 'neutral'
  if (/\b(not|never|no|isn['’]t|don['’]t|wasn['’]t|can['’]t)\b/i.test(text))
    return /\bnot (happy|glad|pleased|okay)\b/i.test(text) ? 'concern' : 'neutral'
  if (/\b(sorry for|heartbroken|grieving|devastated|miserable|sad)\b/i.test(text)) return 'concern'
  if (Math.max(joy,sad)>.32 && Math.abs(joy-sad)<.2) return 'neutral'
  if (sad>.53 && sad>peak('neutral')) return 'concern'
  if (/\?$/.test(text.trim())) return 'question'
  if (joy>.58 && joy>peak('neutral')+.18 ||
      /\b(i['’]m|i am) (delighted|happy|thrilled|glad)\b/i.test(text)) return 'pleased'
  if (peak('surprise')>.68) return 'surprise'
  return 'neutral'
}

// Non-overlapping 30 ms windows. Estimate periodicity at 8 kHz with bounded
// lag search. These numbers guide stress, never word identity or boundaries.
export function analyse(pcm: PCM, start=0, end=pcm.length) {
  if (!(pcm instanceof Float32Array || pcm instanceof Int16Array) ||
      !pcm.subarray(start,end).every(x=>Number.isFinite(x) && (pcm instanceof Int16Array || Math.abs(x)<=1)))
    throw Error('Invalid PCM')
  checkSample(start,pcm.length)
  checkSample(end,pcm.length)
  if (end<=start || end-start>120000)
    throw Error('Expected up to five seconds of mono PCM')
  const scale = pcm instanceof Int16Array ? 1/32768 : 1
  const buffer = new Float32Array(240)
  let pauses=0, quiet=0, accents=0, last=-5000, prior=0, best=-1, focusSample=start
  let firstHz=0,lastHz=0,peakRms=0
  for(let i=start;i+720<=end;i+=720) {
    let sum=0, square=0
    for(let j=0;j<240;j++){
      const x=buffer[j]=(pcm[i+j*3]+pcm[i+j*3+1]+pcm[i+j*3+2])*scale/3
      sum+=x
      square+=x*x
    }
    const rms=Math.sqrt(Math.max(0,square/240-(sum/240)**2))
    peakRms=Math.max(peakRms,rms)
    if (rms<.009) {
      if (++quiet===5) pauses++
      prior=0
      continue
    }
    quiet=0
    let confidence=.55, hz=0
    for(let lag=20;lag<=100;lag++){
      let cross=0, norm=0
      for(let j=lag;j<240;j++){
        const a=buffer[j]-sum/240,b=buffer[j-lag]-sum/240
        cross+=2*a*b
        norm+=a*a+b*b
      }
      if (cross>confidence*norm) { confidence=cross/norm; hz=8000/lag }
    }
    if (hz) { firstHz ||= hz; lastHz=hz }
    const change=hz && firstHz ? clamp(Math.abs(Math.log2(hz/firstHz))) : 0
    const strength=rms*(hz?1:.42)+.45*Math.max(0,rms-prior)+.04*change
    if (rms>prior*1.45 && i-last>4320) { accents++; last=i }
    if (strength>best) { best=strength; focusSample=i+360 }
    prior=rms
  }
  return {firstHz,lastHz,peakRms,pauses,accentRate:accents*24000/(end-start),focusSample}
}

export function direct(pcm: PCM, input: Direction): Phrase {
  const {startSample,endSample,provenance,text,scores}=input
  if (scores!==undefined && (Object.getPrototypeOf(scores)!==Object.prototype ||
      Object.keys(scores).length>64 || Object.keys(scores).some(k=>!/^[a-z_]{1,32}$/.test(k)))) throw Error('Invalid scores')
  const metrics=analyse(pcm,startSample,endSample)
  const hint=suggest(text,scores)
  if (input.intent!==undefined && provenance==='transcript') throw Error('Transcript cannot override intent')
  const intent=input.intent===undefined ? hint : input.intent
  const stress=clamp(metrics.peakRms*2+Math.abs(metrics.lastHz-metrics.firstHz)/400)
  const intensity=input.intensity===undefined ? .58+.28*stress : input.intensity
  const span={startSample,endSample,focusSample:input.focusSample===undefined?metrics.focusSample:input.focusSample,
    intent,intensity,provenance}
  new Performance(pcm.length).append([span])
  return span
}

export interface WordBound {
  startSample: number
  endSample: number
}

/** Use only matched provider/alignment tokens. Inclusive indices, half-open samples. */
export function bindWords(words: readonly WordBound[], first: number, last: number, focus: number) {
  if (!Array.isArray(words) || !words.length || words.length>10000) throw Error('Missing timing')
  for (const index of [first,last,focus]) checkSample(index,words.length-1)
  if (first>focus || focus>last) throw Error('Focus outside phrase')
  let prior=0
  for (const {startSample,endSample} of words) {
    checkSample(startSample)
    checkSample(endSample)
    if (startSample<prior || endSample<=startSample) throw Error('Invalid word order')
    prior=endSample
  }
  const accent=words[focus]
  return {startSample:words[first].startSample,endSample:words[last].endSample,
    focusSample:Math.floor((accent.startSample+accent.endSample)/2)}
}
