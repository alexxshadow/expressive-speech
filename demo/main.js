import {start} from './player.js'
import {draw} from './rig.js'

// Generated for inspection, with voiced bursts, closures and a noise band.
// No voice model, audio files, text-to-speech engine or network required.
function sample(){
  const cues=[],pcm=new Float32Array(120000)
  const groups=[['M','AA','M','IY'],['F','EH','V','AH'],['W','OW','B','UW'],['P','AY','TH','S']]
  let seed=31
  groups.forEach((group,i)=>group.forEach((phoneme,j)=>{
    const startSample=3200+28800*i+5220*j,endSample=startSample+5220
    cues.push({phoneme,startSample,endSample})
    const noise=['F','V','TH','S'].includes(phoneme)
    const quiet=['B','P','M'].includes(phoneme)
    for(let k=startSample;k<endSample;k++){
      const t=(k-startSample)/5220
      const phase=2*Math.PI*(k-startSample)/24000*(139+8*i+7*j-9*t)
      const envelope=Math.sin(Math.PI*t)**.7
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const tone=Math.sin(phase)+.47*Math.sin(phase*2)+.28*Math.sin(phase*3)
      pcm[k]=envelope*(quiet?.012*tone:noise?.12*(seed/2147483648-1):.19*tone)
    }
  }))
  return [{cues,phrases:['pleased','concern','surprise','question'].map((intent,i)=>({
    intent,intensity:.95,startSample:3200+i*28800,endSample:24080+i*28800,
    focusSample:11030+i*28800,provenance:'authored'
  }))},pcm,
    'Watch the face shift from pleasure to concern, surprise and a question as the lips form each sound.']
}
start({view:draw,sample}).then(player=>{
  document.getElementById('notice').hidden=true
  document.body.dataset.ready='true'
  if(new URLSearchParams(location.search).has('review'))window.review={player}
}).catch(error=>{document.getElementById('notice').textContent=error.message})
