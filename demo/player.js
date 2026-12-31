import {Speech,SampleClock,sampleRate} from '../dist/index.js'

const el=id=>document.getElementById(id)
const meters=[['Jaw','jawOpen',.31],['Press','mouthPressLeft',.44],['Lip roll','mouthRollLower',.87],
  ['Pucker','mouthPucker',.61],['Brow','browInnerUp',.14],['Blink','eyeBlinkLeft',1]]
function gesture(frame){
  const w=frame.weights
  if(w.mouthPressLeft>.25)return 'Lips closed'
  if(w.mouthRollLower>.4)return 'Lip to teeth'
  if(w.mouthFunnel+w.mouthPucker>.2)return 'Rounded'
  if(w.mouthStretchLeft>.11)return 'Spread'
  if(w.tongueOut>.05)return 'Tongue forward'
  if(w.jawOpen>.025)return 'Open'
  return 'Rest'
}
export async function start({view,library,recording,sample,profile={}}){
  let context,node,clock,speech,pcm,raf,position=0,revision=0,pending=false,peaks=[]
  const line=el('line'),error=el('error'),time=el('time'),play=el('play')
  const bars=meters.map(([label,key,max])=>{
    const name=document.createElement('span'),meter=document.createElement('meter'),value=document.createElement('output')
    name.textContent=label
    meter.setAttribute('aria-label',label)
    meter.max=max
    el('meters').append(name,meter,value)
    return w=>{ meter.value=w[key];value.value=w[key].toFixed(2) }
  })
  const wave=el('wave'),ctx=wave.getContext('2d')
  function drawWave(){
    const at=position/pcm.length*wave.width
    ctx.clearRect(0,0,wave.width,wave.height)
    peaks.forEach((v,i)=>{
      ctx.fillStyle=i*8<at?'#9C3550':'#c99198'
      ctx.fillRect(i*8,64-v,5,v*2)
    })
    ctx.fillStyle='#391c27'
    ctx.fillRect(at,0,3,wave.height)
  }
  function redraw(){
    const frame=speech.sample(position)
    time.value=position
    el('elapsed').value=(position/sampleRate).toFixed(2)+' / '+(pcm.length/sampleRate).toFixed(2)+' s'
    el('phone').textContent=frame.phoneme??(frame.source==='acoustic'?'≈':'—')
    el('action').textContent=gesture(frame)
    play.textContent=node?'Pause':'Play'
    for(const bar of bars)bar(frame.weights)
    drawWave()
    view(frame,!!node)
  }
  function unhook(){
    cancelAnimationFrame(raf)
    if(node){node.onended=null;node.stop();node.disconnect();node=null}
  }
  function stop(){
    revision++
    unhook()
    if(clock){clock.cancel();clock=new SampleClock(pcm.length);position=0;redraw()}
  }
  function pause(){
    revision++
    if(node)position=clock.pause(context.currentTime)
    unhook()
    redraw()
  }
  function tick(){
    position=clock.read(context.currentTime)
    redraw()
    if(node)raf=requestAnimationFrame(tick)
  }
  async function begin(at){
    if(pending||!pcm)return
    const ticket=++revision
    unhook()
    try{
      context??=new AudioContext()
      await context.resume()
      if(ticket!==revision)return
      position=at>=pcm.length?0:at
      const buffer=context.createBuffer(1,pcm.length,sampleRate)
      buffer.copyToChannel(pcm,0)
      node=context.createBufferSource()
      node.buffer=buffer
      node.connect(context.destination)
      node.onended=()=>{
        if(ticket!==revision)return
        cancelAnimationFrame(raf)
        node.disconnect();node=null
        clock.pause(context.currentTime)
        position=pcm.length
        redraw()
      }
      const now=context.currentTime
      clock.seek(position,now)
      clock.play(now)
      node.start(now,position/sampleRate)
      tick()
    }catch(e){stop();error.textContent='Could not start audio. '+e.message}
  }
  function seek(t){
    if(!Number.isSafeInteger(t)||t<0||t>pcm.length)return
    const resume=!!node
    if(resume)pause()
    position=t
    clock.seek(t,context?.currentTime??0)
    redraw()
    if(resume&&t<pcm.length)begin(t)
  }
  function configure(track,data,text){
    const next=new Speech({...profile,pcm:data,cues:track.cues,phrases:track.phrases,beats:track.beats,samples:track.samples})
    pcm=data;speech=next;position=0;clock=new SampleClock(pcm.length)
    time.max=pcm.length
    line.textContent=text
    el('mode').textContent=track.phrases?.length?'Directed performance':track.cues?.length?'Timed phonemes':'Audio only · approximate'
    peaks=Array.from({length:140},(_,i)=>{
      let high=0
      for(let j=Math.floor(i*pcm.length/140);j<(i+1)*pcm.length/140;j++)high=Math.max(high,Math.abs(pcm[j]))
      return 2+56*Math.sqrt(high)
    })
    error.textContent=''
    redraw()
  }
  async function load(task){
    stop()
    const ticket=revision
    pending=true
    const controls=[time,play,el('restart'),el('stop')]
    controls.forEach(e=>e.disabled=true)
    try{
      const data=await task()
      if(ticket===revision)configure(...data)
    }catch(e){
      if(ticket===revision)error.textContent='Could not use this file. '+e.message
    }finally{
      if(ticket===revision){pending=false;controls.forEach(e=>e.disabled=!pcm)}
    }
  }
  play.onclick=()=>node?pause():begin(position)
  el('restart').onclick=()=>begin(0)
  el('stop').onclick=stop
  time.oninput=()=>seek(Number(time.value))
  window.addEventListener('pagehide',()=>{if(node)pause()})
  for(const key of ['audio','timing'])el(key).onchange=event=>{
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    return load(async()=>{
      if(key==='timing'){
        if(!pcm||file.size>1500000)throw Error('Select audio first and a JSON file under 1.5 MB.')
        const track=JSON.parse(await file.text())
        if(!Array.isArray(track?.cues))throw Error('Expected a cues array.')
        return [track,pcm,line.textContent]
      }
      if(!file.size||file.size>32000000)throw Error('Choose audio under 32 MB.')
      const decoder=new OfflineAudioContext(1,1,sampleRate)
      const audio=await decoder.decodeAudioData(await file.arrayBuffer())
      if(!audio.length||audio.duration>180)throw Error('Choose up to three minutes.')
      const data=new Float32Array(audio.length)
      for(let c=0;c<audio.numberOfChannels;c++){
        const ch=audio.getChannelData(c)
        for(let i=0;i<data.length;i++)data[i]+=ch[i]/audio.numberOfChannels
      }
      for(let i=0;i<data.length;i++)data[i]=Math.min(1,Math.max(-1,data[i]))
      if(library)el('clip').selectedIndex=-1
      return [{},data,file.name]
    })
  }
  if(library){
    const select=el('clip')
    library.forEach(({label,id})=>select.add(new Option(label,id)))
    select.onchange=()=>load(async()=>{
      const track=library[select.selectedIndex]
      return recording(track)
    })
    await select.onchange()
  }else{
    el('sample').onclick=()=>load(sample)
    await el('sample').onclick()
  }
  if(!pcm||error.textContent)throw Error(error.textContent||'Unable to load audio.')
  return {seek,redraw,stop,pause,begin,get position(){return position},get speech(){return speech}}
}
