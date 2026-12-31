/** Optional server-only ElevenLabs integration. Never include a provider key in a client bundle. */
import dictionary from './cmudict.txt'
import { sampleRate, maxSamples, type Cue, type SpeechOptions } from './types.js'
import { phonemes } from './articulation.js'
import { suggest } from './director.js'
import { Speech } from './index.js'
import { curves } from './curves.js'
import type { Phrase } from './performance.js'

export interface TimestampAlignment {
  characters: string[]
  character_start_times_seconds: number[]
  character_end_times_seconds: number[]
}
export interface TimedToken { text: string; start: number; end: number }
export interface ForcedAlignment { characters: TimedToken[]; words: (TimedToken & {loss?: number})[]; loss?: number }
export interface ElevenLabsOptions { apiKey: string; signal?: AbortSignal; fetch?: typeof fetch }
export interface AlignmentOptions {
  /** English dictionary pronunciations are estimated within provider word boundaries. Supply ARPAbet overrides for names/accent/heteronyms. */
  pronunciation?: Record<string, readonly string[]>
  /** Automatically adds conservative transcript-based expression direction. */
  expression?: boolean
}
export interface AlignedSpeech {
  timings: Pick<SpeechOptions, 'cues' | 'phrases'>
  words: TimedToken[]
  /** These words use acoustic-only mouth movement; no invented pronunciation. */
  unmatchedWords: string[]
  quality: 'word-aligned-estimated-phonemes'
}
export interface PreparedSpeech extends AlignedSpeech { audioBase64: string; mimeType: 'audio/wav' }

const vowel = new Set('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW'.split(' '))
const legal = new Set(phonemes)
let lexicon: Map<string, string[]> | undefined
function wordsOfDictionary() {
  if (!lexicon) {
    lexicon = new Map()
    for (const line of dictionary.split('\n')) {
      const [word, ...phones] = line.trim().split(/\s+/)
      if (!word || /\(\d+\)$/.test(word) || !phones.length) continue
      const values = phones.map(p => p.replace(/[012]$/, ''))
      if (values.every(p => legal.has(p))) lexicon.set(word, values)
    }
  }
  return lexicon
}
function key(text: string) { return text.toLowerCase().replace(/’/g, "'").replace(/^[^a-z']+|[^a-z']+$/g, '') }
function checked(tokens: readonly TimedToken[]) {
  if (!Array.isArray(tokens) || tokens.length > 10000) throw new TypeError('Invalid alignment token count')
  let end = 0
  const out: TimedToken[] = []
  for (const token of tokens) {
    if (typeof token?.text !== 'string' || !Number.isFinite(token.start) || !Number.isFinite(token.end) ||
        token.start < 0 || token.end < token.start || token.end * sampleRate > maxSamples ||
        token.start < end - .0001) throw new TypeError('Invalid or overlapping provider timing')
    const start = Math.max(end, token.start)
    out.push({text:token.text,start,end:Math.max(start,token.end)})
    end = Math.max(end,token.end)
  }
  return out
}
function validateText(text: string) {
  if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw new RangeError('Provide a transcript of 1–10,000 characters')
}
function charsToWords(tokens: readonly TimedToken[]): TimedToken[] {
  const result: TimedToken[] = []
  let pending: TimedToken | undefined
  for (const item of checked(tokens)) {
    if (/^\s+$/.test(item.text)) {
      if (pending) result.push(pending)
      pending = undefined
    } else if (pending) {
      pending.text += item.text
      pending.end = item.end
    } else {
      pending = {...item}
    }
  }
  if (pending) result.push(pending)
  return result
}
function pronunciation(word: string, options: AlignmentOptions): readonly string[] | undefined {
  const normalized = key(word)
  const custom = options.pronunciation
  const supplied = custom && Object.prototype.hasOwnProperty.call(custom, normalized) ? custom[normalized] : undefined
  if (!supplied) return wordsOfDictionary().get(normalized)
  if (!Array.isArray(supplied) || !supplied.length || supplied.length > 100) throw new TypeError('Invalid pronunciation override')
  const phones = supplied.map(p => typeof p === 'string' ? p.toUpperCase().replace(/[012]$/, '') : '')
  if (!phones.every(p => legal.has(p) && p !== 'SIL')) throw new TypeError('Pronunciation overrides must use ARPAbet')
  return phones
}
export function timingsFromWords(tokens: readonly TimedToken[], options: AlignmentOptions = {}): AlignedSpeech {
  const words = checked(tokens).filter(w => w.end > w.start && /[\p{L}\p{N}]/u.test(w.text))
  const cues: Cue[] = [], phrases: Phrase[] = [], unmatchedWords: string[] = []
  let group: TimedToken[] = []
  const flush = () => {
    if (!group.length) return
    const text = group.map(w => w.text).join(' ')
    const startSample = Math.round(group[0].start*sampleRate)
    const endSample = Math.round(group[group.length-1].end*sampleRate)
    if (options.expression !== false && endSample > startSample && endSample-startSample <= 120000 && phrases.length < 256) {
      phrases.push({intent:suggest(text),intensity:.65,startSample,endSample,
        focusSample:Math.floor((startSample+endSample)/2),provenance:'transcript'})
    }
    group = []
  }
  for (const word of words) {
    const startSample = Math.round(word.start*sampleRate), endSample = Math.round(word.end*sampleRate)
    // Avoid wrong mouth shapes for unsupported writing systems or out-of-dictionary words.
    const phones = /^[a-z’'.,!?;:()-]+$/i.test(word.text) ? pronunciation(word.text,options) : undefined
    if (phones && endSample-startSample >= phones.length) {
      const weights = phones.map(p => vowel.has(p) ? 2 : /^(P|B|M|T|D|K|G)$/.test(p) ? .85 : 1.2)
      const total = weights.reduce((a,b)=>a+b,0)
      let last = startSample, partial = 0
      phones.forEach((phoneme,i)=>{
        partial += weights[i]
        const end = i===phones.length-1 ? endSample : Math.max(last+1,Math.min(endSample-(phones.length-i-1),
          Math.round(startSample+partial/total*(endSample-startSample))))
        cues.push({phoneme,startSample:last,endSample:end})
        last = end
      })
    } else unmatchedWords.push(word.text)
    if (group.length && word.end-group[0].start > 5) flush()
    group.push(word)
    if (/[.!?][”"']?$/.test(word.text) || word.end-group[0].start >= 4.8) flush()
  }
  flush()
  if (cues.length > 10000) throw new RangeError('Too many phoneme cues')
  return {timings:{cues,phrases},words,unmatchedWords,quality:'word-aligned-estimated-phonemes'}
}
export function fromElevenLabsTimestamps(alignment: TimestampAlignment, options: AlignmentOptions = {}): AlignedSpeech {
  const {characters, character_start_times_seconds:start, character_end_times_seconds:end} = alignment ?? {}
  if (!Array.isArray(characters) || !Array.isArray(start) || !Array.isArray(end) ||
      characters.length!==start.length || characters.length!==end.length || !characters.length) throw new TypeError('Missing or malformed ElevenLabs character alignment')
  return timingsFromWords(charsToWords(characters.map((text,i)=>({text,start:start[i],end:end[i]}))),options)
}
export function fromElevenLabsForcedAlignment(alignment: ForcedAlignment, options: AlignmentOptions = {}): AlignedSpeech {
  if (!Array.isArray(alignment?.words) || !alignment.words.length) throw new TypeError('Missing ElevenLabs word alignment')
  return timingsFromWords(alignment.words,options)
}
function server(options: ElevenLabsOptions) {
  if (typeof window !== 'undefined') throw new Error('Use ElevenLabs integration on your server, never in a browser')
  if (!options?.apiKey?.trim()) throw new Error('Set your server-side ElevenLabs API key')
  const call = options.fetch ?? globalThis.fetch
  if (!call) throw new Error('Node 22+ fetch is required')
  return async (path: string, init: RequestInit) => {
    const response = await call('https://api.elevenlabs.io/v1/'+path, {
      ...init, headers:{...init.headers, 'xi-api-key':options.apiKey}, signal:options.signal
    })
    if (!response.ok) throw new Error('ElevenLabs request failed ('+response.status+')')
    return response.json()
  }
}
/** Generate speech and align it in one server-side call. Delivers the exact 24 kHz PCM as WAV and SDK cues. */
export async function speakElevenLabs(options: ElevenLabsOptions & AlignmentOptions & {
  text: string; voiceId: string; modelId?: string
}): Promise<PreparedSpeech> {
  validateText(options.text)
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(options.voiceId)) throw new TypeError('Invalid ElevenLabs voice ID')
  const call = server(options)
  const result = await call('text-to-speech/'+encodeURIComponent(options.voiceId)+'/with-timestamps?output_format=pcm_24000',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      text:options.text,model_id:options.modelId ?? 'eleven_multilingual_v2'
    })
  }) as { audio_base64?: string; alignment?: TimestampAlignment; normalized_alignment?: TimestampAlignment }
  const encoded = result.audio_base64
  if (typeof encoded !== 'string' || !encoded.length || encoded.length>12_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('ElevenLabs did not return valid audio')
  }
  const alignment = result.normalized_alignment ?? result.alignment
  if (!alignment) throw new Error('ElevenLabs returned audio without alignment')
  const bytes = Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))
  if (bytes.length%2 || !bytes.length || bytes.length/2>maxSamples) throw new RangeError('Invalid 24 kHz PCM duration')
  const prepared = fromElevenLabsTimestamps(alignment,options)
  const total = bytes.length/2
  if (prepared.words.some(w=>Math.round(w.end*sampleRate)>total+480)) throw new Error('Alignment exceeds audio duration')
  // Accommodate a provider timestamp rounding difference of at most 20 ms, not a different clip.
  const cues = (prepared.timings.cues ?? []).filter(c=>c.startSample<total)
    .map(c=>({...c,endSample:Math.min(c.endSample,total)}))
  const phrases = (prepared.timings.phrases ?? []).filter(p=>p.startSample<total)
    .map(p=>({...p,endSample:Math.min(p.endSample,total),focusSample:Math.min(p.focusSample,total-1)}))
  const wave = new Uint8Array(44+bytes.length), view = new DataView(wave.buffer)
  const tag = (offset:number, value:string) => wave.set(Uint8Array.from(value,c=>c.charCodeAt(0)),offset)
  tag(0,'RIFF'); view.setUint32(4,wave.length-8,true); tag(8,'WAVE'); tag(12,'fmt ')
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true)
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true)
  view.setUint16(32,2,true); view.setUint16(34,16,true); tag(36,'data'); view.setUint32(40,bytes.length,true)
  wave.set(bytes,44)
  return {...prepared,timings:{cues,phrases},audioBase64:encodeBase64(wave),mimeType:'audio/wav'}
}
/** Align your existing recording to its transcript. Audio is explicitly sent to ElevenLabs by this call. */
export async function alignElevenLabs(options: ElevenLabsOptions & AlignmentOptions & {
  audio: Blob; text: string; filename?: string
}): Promise<AlignedSpeech> {
  validateText(options.text)
  if (!(options.audio instanceof Blob) || !options.audio.size || options.audio.size>32_000_000) throw new RangeError('Provide audio under 32 MB')
  const call = server(options)
  const form = new FormData()
  form.append('file', options.audio, options.filename ?? 'speech.wav')
  form.append('text',options.text)
  return fromElevenLabsForcedAlignment(await call('forced-alignment',{method:'POST',body:form}) as ForcedAlignment,options)
}

function encodeBase64(bytes: Uint8Array): string {
  const chunks: string[] = []
  for(let i=0;i<bytes.length;i+=16384) chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
  return btoa(chunks.join(''))
}
/** Native clients receive a WAV and sample-clocked fixed-stride ARKit curves from the very same PCM. */
export function prepareNativeSpeech(prepared: PreparedSpeech) {
  if (prepared.mimeType !== 'audio/wav' || prepared.audioBase64.length>12_000_100) throw new TypeError('Expected prepared PCM WAV')
  const bytes = Uint8Array.from(atob(prepared.audioBase64), c=>c.charCodeAt(0))
  if(bytes.length<46) throw new TypeError('Malformed PCM WAV')
  const view = new DataView(bytes.buffer)
  const tag = (offset:number) => String.fromCharCode(...bytes.subarray(offset,offset+4))
  if(tag(0)!=='RIFF'||tag(8)!=='WAVE'||tag(12)!=='fmt '||tag(36)!=='data'||
    view.getUint32(16,true)!==16||view.getUint16(20,true)!==1||view.getUint16(22,true)!==1||
    view.getUint32(24,true)!==sampleRate||view.getUint16(34,true)!==16||
    view.getUint32(4,true)!==bytes.length-8||view.getUint32(40,true)!==bytes.length-44||
    (bytes.length-44)%2) throw new TypeError('Expected canonical mono 24 kHz PCM WAV')
  const pcm = new Int16Array((bytes.length-44)/2)
  for(let i=0;i<pcm.length;i++) pcm[i]=view.getInt16(44+i*2,true)
  const result=curves(new Speech({...prepared.timings,pcm}))
  const binary=new Uint8Array(result.data.length*4), floats=new DataView(binary.buffer)
  result.data.forEach((x,i)=>floats.setFloat32(i*4,x,true))
  return {audioBase64:prepared.audioBase64,mimeType:prepared.mimeType,curves:{...result,data:encodeBase64(binary)}}
}
