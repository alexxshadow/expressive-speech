import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {Speech,bindMorphs} from 'expressive-speech'
import {attachSpeech,connectSpeech,decodeSpeechAudio} from 'expressive-speech/browser'

class Media extends EventTarget {
 currentTime=0; paused=true; ended=false
 fire(name){this.dispatchEvent(new Event(name))}
}
test('browser subpath imports on Node; no browser globals needed until use',()=>{
 const cjs=createRequire(import.meta.url)('expressive-speech/browser')
 assert.equal(typeof cjs.connectSpeech,'function')
 assert.equal(typeof cjs.decodeSpeechAudio,'function')
 assert.equal(typeof cjs.attachSpeech,'function')
 assert.equal(typeof connectSpeech,'function')
 assert.equal(typeof decodeSpeechAudio,'function')
})
test('existing audio clock drives mapped rig, seeks, pauses and disposes cleanly',()=>{
 const oldRequest=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame
 let id=0;const queue=new Map()
 globalThis.requestAnimationFrame=fn=>{queue.set(++id,fn);return id}
 globalThis.cancelAnimationFrame=i=>queue.delete(i)
 try {
  const audio=new Media()
  const pcm=Int16Array.from({length:24000},(_,i)=>Math.sin(i/23)*12000)
  const score=new Speech({pcm,cues:[{phoneme:'AA',startSample:2400,endSample:12000}]})
  const mesh={morphTargetDictionary:{jawOpen:0,unrelated:1},morphTargetInfluences:[0,.7]}
  const apply=bindMorphs(mesh)
  const frames=[]
  const attached=attachSpeech(audio,score,f=>{frames.push(f);apply(f)})
  assert.equal(frames.at(-1).sample,0)
  assert.equal(queue.size,0)
  audio.paused=false;audio.fire('play');audio.fire('playing')
  assert.equal(queue.size,1)
  audio.currentTime=.25
  const [key,fn]=queue.entries().next().value;queue.delete(key);fn()
  assert.equal(frames.at(-1).sample,6000)
  assert.equal(mesh.morphTargetInfluences[0],score.sample(6000).weights.jawOpen)
  assert.equal(mesh.morphTargetInfluences[1],.7)
  audio.paused=true;audio.fire('pause')
  assert.equal(queue.size,0)
  audio.currentTime=.1;audio.fire('seeked');assert.equal(frames.at(-1).sample,2400)
  audio.currentTime=20;audio.fire('timeupdate');assert.equal(frames.at(-1).sample,24000)
  const count=frames.length;attached.dispose();attached.dispose()
  audio.paused=false;audio.fire('play');assert.equal(queue.size,0)
  assert.equal(frames.length,count)
 } finally {
  globalThis.requestAnimationFrame=oldRequest;globalThis.cancelAnimationFrame=oldCancel
 }
})
test('invalid browser inputs fail before decoding or mutating audio',async()=>{
 await assert.rejects(connectSpeech({audio:new Media(),file:new Blob()}),/face mesh/)
 await assert.rejects(decodeSpeechAudio(new Blob()),/under 32 MB/)
 const controller=new AbortController();controller.abort()
 await assert.rejects(connectSpeech({audio:new Media(),file:new Blob(['hello']),onFrame(){},signal:controller.signal}),{name:'AbortError'})
})
