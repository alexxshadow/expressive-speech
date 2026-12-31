import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {Speech,SampleClock,channels,phonemes,bindMorphs,toSample,sampleRate} from 'expressive-speech'

const cue=(phoneme,startSample=4800,endSample=9600)=>({phoneme,startSample,endSample})
const shape=(p,t=7200)=>new Speech({cues:[cue(p)]}).sample(t).weights
const tone=Int16Array.from({length:72000},(_,i)=>{
  const x=i%24000
  return x<15500?Math.sin(i/21)*13000*Math.sin(Math.PI*x/15500)**3:0
})
const beats=[{kind:'delight',sample:7600},{kind:'question',sample:39200},{kind:'thoughtful',sample:52000}]
test('ESM and CommonJS expose the same 52-channel frame',()=>{
  const other=createRequire(import.meta.url)('expressive-speech')
  assert.equal(new Set(channels).size,52)
  assert.deepEqual(new other.Speech({pcm:tone,beats}).at(.3),new Speech({pcm:tone,beats}).sample(7200))
  assert.equal(toSample(.5),sampleRate/2)
})
test('every target stays bounded, with 0.31 of travel reserved for the fitted jaw',()=>{
  for(const p of phonemes){
    const w=shape(p)
    assert.equal(Object.keys(w).length,52)
    for(const k of channels)assert.ok(w[k]>=0&&w[k]<=1,k)
    assert.ok(w.jawOpen<=.31)
  }
  assert.deepEqual(shape('AA1'),shape('aa'))
  assert.equal(shape('SIL').jawOpen,0)
})
test('quick M, B and P closures dominate flanking vowels',()=>{
  for(const p of ['M','B','P']){
    const clip=new Speech({pcm:tone,cues:[cue('AA',3600,6000),cue(p,6000,6480),cue('UW',6480,11000)]})
    const w=clip.sample(6240).weights
    assert.ok(w.mouthPressLeft>.39&&w.jawOpen<.01&&w.mouthPucker<.05)
    assert.equal(w.mouthPressLeft,w.mouthPressRight)
  }
})
test('tuck, round, tongue, sibilance and moving diphthongs',()=>{
  for(const p of ['F','V'])assert.ok(shape(p).mouthRollLower>.8&&shape(p).mouthUpperUpRight>.1)
  for(const p of ['W','UW','OW','AO','UH'])assert.ok(shape(p).mouthFunnel+shape(p).mouthPucker>.3)
  assert.ok(shape('TH').tongueOut>.1)
  assert.ok(shape('S').jawOpen<.05&&shape('S').mouthStretchRight>.12)
  assert.ok(shape('AY',5400).jawOpen>shape('AY',9200).jawOpen)
  assert.ok(shape('UW',3400).mouthPucker>0)
  assert.ok(shape('V').mouthPressLeft===0)
})
test('jaw relative closure is applied exactly once to the fresh pose',()=>{
  const a=shape('M'),b=new Speech({closure:'jaw-relative',cues:[cue('M')]}).sample(7200)
  assert.equal(b.weights.mouthClose,a.mouthClose*a.jawOpen)
})
test('energy and brightness fallback do not claim a phoneme',()=>{
  const clip=new Speech({pcm:tone,cues:[cue('M',26000,27000)]})
  assert.equal(clip.at(.3).source,'acoustic')
  assert.ok(clip.at(.3).weights.jawOpen>.1)
  assert.equal(clip.at(.3).phoneme,null)
  const noise=new Speech({pcm:Float32Array.from({length:16000},(_,i)=>i%2?.3:-.3)})
  assert.ok(noise.at(.3).weights.mouthStretchRight>.07)
  assert.equal(clip.at(.84).weights.jawOpen,0)
  assert.equal(clip.at(.84).source,'rest')
  assert.equal(new Speech({pcm:new Int16Array(12000)}).at(.25).weights.jawOpen,0)
})
test('packet boundaries, skipped paints and backwards seeks leave the same score',()=>{
  const cues=[cue('F'),cue('UW',9700,12100)]
  const file=new Speech({pcm:tone,cues,beats})
  const stream=new Speech({beats})
  stream.appendCues(cues)
  for(let i=0;i<tone.length;i+=953)stream.append(tone.subarray(i,i+953))
  stream.finish()
  for(let t=72000;t>=0;t-=120)assert.deepEqual(stream.sample(t),file.sample(t))
  assert.deepEqual(file.at(.3),file.sample(7200))
  assert.throws(()=>stream.append(tone))
})
test('expressions include a blink in a pause, independent brows, head, gaze and cheeks',()=>{
  const clip=new Speech({pcm:tone,beats})
  const frames=Array.from({length:600},(_,i)=>clip.sample(i*120))
  for(const key of ['eyeBlinkLeft','browOuterUpRight','mouthDimpleLeft','mouthSmileRight','cheekSquintRight','eyeSquintLeft','mouthFrownRight'])
    assert.ok(frames.some(f=>f.weights[key]>.01),key)
  assert.ok(frames.some(f=>f.weights.browInnerUp>.02&&f.weights.jawOpen<.01))
  for(const key of ['turn','nod','tilt'])assert.ok(frames.some(f=>Math.abs(f.head[key])>.001))
  assert.ok(frames.some(f=>Math.abs(f.gaze.horizontal)>.001))
  assert.ok(frames.some(f=>f.gaze.down>.01))
  assert.ok(frames.some(f=>f.weights.eyeBlinkLeft>.98))
})
test('offset advances cues only, EOF restores selected face',()=>{
  const a=new Speech({pcm:tone,cues:[cue('B')],offsetMs:100,rest:{mouthSmileLeft:.6}})
  assert.equal(a.at(.2).weights.mouthPressLeft,.44)
  assert.equal(a.at(.2).energy,new Speech({pcm:tone}).at(.2).energy)
  assert.equal(a.at(4).weights.mouthSmileLeft,.6)
  assert.equal(a.at(4).expressionWeight,0)
})
test('malformed input is rejected without partial mutation',()=>{
  const a=new Speech()
  assert.throws(()=>a.append(new Float32Array([.5,NaN])))
  assert.equal(a.samples,0)
  assert.throws(()=>a.appendCues([cue('M'),cue('AA',6000,7000)]))
  assert.equal(a.at(.3).source,'rest')
  for(const options of [{cues:[cue('???')]},{beats:[{kind:'oops',sample:1}]},{samples:200,cues:[cue('AA')]},
    {samples:4320001},{offsetMs:251},{pcm:tone,samples:100},{rest:{jawOpen:Infinity}}])assert.throws(()=>new Speech(options))
  for(const n of [-1,1.2,Infinity,NaN])assert.throws(()=>a.sample(n))
})
test('the clock holds on pause and starvation, reanchors, cancels stale callbacks and restarts',()=>{
  const c=new SampleClock(24000)
  c.play(10)
  assert.equal(c.read(10.5),12000)
  c.enqueue(12000,10.5)
  assert.equal(c.pause(10.75),18000)
  assert.equal(c.read(44),18000)
  c.play(50)
  assert.equal(c.read(53),36000)
  assert.equal(c.drained,true)
  c.enqueue(12000,53.1)
  assert.equal(c.read(53.2),38400)
  c.seek(1200,54)
  assert.equal(c.read(54),1200)
  c.restart(55)
  assert.equal(c.read(55.1),2400)
  const id=c.generation
  c.cancel()
  assert.equal(c.enqueue(240,56,id),false)
  assert.equal(c.read(57),0)
  assert.equal(c.available,0)
  assert.throws(()=>c.seek(1,0))
})
test('Three-style mapping supports gain, aliasing, skipped channels and no accumulation',()=>{
  const mesh={morphTargetDictionary:{open:0,mouthPucker:1,prop:2},morphTargetInfluences:[0,0,.7]}
  const apply=bindMorphs(mesh,{jawOpen:{name:'open',gain:4}})
  const clip=new Speech({cues:[cue('AA')]})
  apply(clip.at(.3))
  assert.deepEqual(mesh.morphTargetInfluences,[1,0,.7])
  apply(clip.at(0))
  assert.deepEqual(mesh.morphTargetInfluences,[0,0,.7])
  assert.throws(()=>bindMorphs(mesh,{jawOpen:'mouthPucker'}))
})
