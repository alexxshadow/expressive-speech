import test from 'node:test'
import assert from 'node:assert/strict'
import {Speech,Stream,curves,direct,suggest,analyse} from 'expressive-speech'
const pcm=Int16Array.from({length:48000},(_,i)=>i<31000?Math.sin(i*Math.PI/60)*9000:0)
const span={startSample:7200,focusSample:11520,endSample:21360,provenance:'producer',intent:'concern',intensity:1}
const options={phrases:[span],cues:[{phoneme:'M',startSample:10100,endSample:12400}]}
test('bounded direction, transcript override, semantic uncertainty and silence',()=>{
  for(const bad of [{intent:'toString'},{provenance:'rumour'},{provenance:['producer']},{intensity:NaN},
    {startSample:-1},{endSample:50000},{focusSample:21360},{intensity:2}]){
    assert.throws(()=>new Speech({pcm,phrases:[{...span,...bad}]}))
  }
  assert.throws(()=>new Speech({pcm,phrases:[span,span]}))
  assert.equal(suggest('I am not happy.',{joy:.99}),'concern')
  assert.equal(suggest('Happy but sad',{joy:.8,sadness:.8}),'neutral')
  assert.equal(suggest('Here.'),'neutral')
  assert.equal(suggest('Here.',{joy:.89}),'pleased')
  assert.throws(()=>direct(pcm,{...span,text:'Okay.',provenance:'transcript'}))
  assert.throws(()=>direct(pcm,{...span,text:'Hi',intensity:4}))
  assert.equal(direct(pcm,{...span,text:'Yes!',scores:{joy:.97}}).intent,'concern')
  assert.ok(Math.abs(analyse(pcm).firstHz-200)<1)
  const mute=new Speech({pcm:new Int16Array(48000),phrases:[span]})
  assert.equal(mute.sample(11520).weights.browInnerUp,0)
})
test('same contact and PCM, independent face, deterministic packetisation and seek',()=>{
  const voice=new Speech({...options,pcm})
  const peak=voice.sample(11520)
  const happy=new Speech({...options,pcm,phrases:[{...span,intent:'pleased'}]}).sample(11520)
  assert.equal(peak.weights.jawOpen,happy.weights.jawOpen)
  assert.equal(peak.weights.mouthSmileLeft,0)
  assert.ok(peak.weights.browInnerUp>.55 && happy.weights.cheekSquintLeft>.3)
  const stream=new Stream()
  const id=stream.start(options)
  let low=0
  for(let i=0;i<pcm.length;i+=2111){
    const high=stream.append(id,i,pcm.slice(i,i+2111))
    for(let j=low;j<high;j+=241) assert.deepEqual(stream.sample(id,j),voice.sample(j))
    low=high
  }
  stream.finish(id)
  for(const j of [46000,11700,0,47000])assert.deepEqual(stream.sample(id,j),voice.sample(j))
  assert.equal(stream.sample(id,pcm.length),null)
  stream.cancel()
  assert.throws(()=>stream.sample(id,10))
  const fresh=stream.start()
  assert.throws(()=>stream.append(id,0,pcm))
  assert.throws(()=>stream.append(fresh,100,pcm))
  assert.equal(stream.sample(fresh,0),null)
  assert.equal(curves(voice).data.length,400*57)
})

test('word anchors require trustworthy ordered intervals and a real focus',async()=>{
  const {bindWords}=await import('expressive-speech')
  const words=[{startSample:125,endSample:220},{startSample:250,endSample:280}]
  assert.deepEqual(bindWords(words,0,1,1),{startSample:125,endSample:280,focusSample:265})
  assert.throws(()=>bindWords([...words].reverse(),0,1,1))
  assert.throws(()=>bindWords(words,0,0,1))
})
