import test from 'node:test'
import assert from 'node:assert/strict'
import {speakElevenLabs,alignElevenLabs,fromElevenLabsTimestamps,fromElevenLabsForcedAlignment,timingsFromWords,prepareNativeSpeech} from '../dist/elevenlabs.js'
import {Speech} from '../dist/index.js'

const text = "I'm sad."
const alignment = {characters:[...text],character_start_times_seconds:[0,.1,.1,.2,.3,.4,.5,.6],
  character_end_times_seconds:[.1,.1,.2,.3,.4,.5,.6,.6]}
test('normalized timing, dictionary and transcript meaning drive the same clock',()=>{
  const result=fromElevenLabsTimestamps(alignment)
  assert.deepEqual(result.words.map(w=>w.text),["I'm","sad."])
  assert.deepEqual(result.timings.cues.map(c=>c.phoneme),['AY','M','S','AE','D'])
  assert.equal(result.timings.phrases[0].intent,'concern')
  assert.deepEqual(result.unmatchedWords,[])
  assert.equal(result.timings.cues.at(-1).endSample,14400)
  const pcm=new Float32Array(24000).fill(.05)
  const score=new Speech({...result.timings,pcm})
  assert.equal(score.sample(4000).source,'timed')
})
test('irregular pronunciation, word gaps, overrides and unknown acoustic fallback',()=>{
  const result=timingsFromWords([{text:'phone',start:.1,end:.5},{text:'xyzzyq',start:1,end:1.5},{text:'read',start:2,end:2.4}],{pronunciation:{read:['R','EH','D']}})
  assert.deepEqual(result.timings.cues.map(c=>c.phoneme),['F','OW','N','R','EH','D'])
  assert.deepEqual(result.unmatchedWords,['xyzzyq'])
  assert(result.timings.cues[2].endSample<result.timings.cues[3].startSample)
  assert.throws(()=>timingsFromWords([{text:'read',start:0,end:1}],{pronunciation:{read:['XINVALID']}}))
})
test('reject malformed timestamps and unknown duration',()=>{
  assert.throws(()=>fromElevenLabsTimestamps({...alignment,character_end_times_seconds:[1]}))
  assert.throws(()=>fromElevenLabsForcedAlignment({words:[{text:'bad',start:0,end:181}]}))
  assert.throws(()=>timingsFromWords([{text:'bad',start:0,end:1},{text:'timing',start:.5,end:1.5}]))
})
test('one request to documented timestamp endpoint; normalized text preferred',async()=>{
  let calls=0
  const result=await speakElevenLabs({text,voiceId:'voice123',apiKey:'mock-key',fetch:async(url,req)=>{
    calls++
    assert.equal(url,'https://api.elevenlabs.io/v1/text-to-speech/voice123/with-timestamps?output_format=pcm_24000')
    assert.equal(req.headers['xi-api-key'],'mock-key')
    assert.equal(JSON.parse(req.body).text,text)
    return Response.json({audio_base64:Buffer.alloc(48000).toString('base64'),alignment:null,normalized_alignment:alignment})
  }})
  assert.equal(calls,1); assert.equal(Buffer.from(result.audioBase64,'base64').subarray(0,4).toString(),'RIFF'); assert.equal(result.mimeType,'audio/wav')
  assert.equal(result.timings.cues.length,5)
  const native=prepareNativeSpeech(result); assert.equal(native.curves.samples,24000); assert.equal(Buffer.from(native.curves.data,'base64').length, 200*57*4)
})
test('existing audio forced alignment is multipart, only the requested endpoint',async()=>{
  const result=await alignElevenLabs({text:'phone',audio:new Blob(['audio']),apiKey:'mock-key',
    fetch:async(url,req)=>{
      assert.equal(url,'https://api.elevenlabs.io/v1/forced-alignment')
      assert.equal(req.body.get('text'),'phone'); assert.equal(await req.body.get('file').text(),'audio')
      return Response.json({words:[{text:'phone',start:.1,end:.5,loss:.1}],characters:[],loss:.1})
    }})
  assert.deepEqual(result.timings.cues.map(c=>c.phoneme),['F','OW','N'])
})
test('provider errors do not leak provider body/key or generate invented timings',async()=>{
  await assert.rejects(speakElevenLabs({text,voiceId:'voice123',apiKey:'mock-key',fetch:async()=>new Response('secret',{status:401})}),/failed \(401\)/)
  await assert.rejects(speakElevenLabs({text,voiceId:'voice123',apiKey:'mock-key',fetch:async()=>Response.json({audio_base64:'YWJj'})}),/without alignment/)
})
