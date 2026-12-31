import {rotate} from './controls.js'

let current
const rotation=rotate(document.getElementById('canvas'),()=>{
  if(current)draw(current)
})
// Original parametric illustration. All outlines are constructed from the current pose.
const ctx=document.getElementById('canvas').getContext('2d')
const ellipse=(x,y,rx,ry,fill)=>{
  ctx.beginPath()
  ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2)
  ctx.fillStyle=fill
  ctx.fill()
}
function path(d,fill,stroke,width=2){
  const p=new Path2D(d)
  if(fill){ctx.fillStyle=fill;ctx.fill(p)}
  if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke(p)}
  return p
}
function radial(x,y,r,...colors){
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
  return g
}
function eye(side,w,gaze){
  const suffix=side>0?'Left':'Right'
  const brow=w.browInnerUp*75-w['browDown'+suffix]*55, lift=w['browOuterUp'+suffix]*110
  const open=(1-w['eyeBlink'+suffix])*Math.max(.1,1-w['eyeSquint'+suffix]+w['eyeWide'+suffix]*.5)
  ctx.save()
  ctx.scale(side,1)
  ctx.translate(99,3)
  ellipse(12,65-38*w['cheekSquint'+suffix],98,72,radial(12,68,85,'#c456495c','#c4564900'))
  const outline=`M-58 0 Q-7 ${-55*open-3} 56 -5 Q6 ${46*open-3} -58 0`
  const mask=path(outline,'#fff8ea')
  ctx.save()
  ctx.clip(mask)
  const x=-4+side*gaze.horizontal*400,y=-6+gaze.down*400
  ellipse(x,y,26,26,'#33252b')
  ellipse(x,y,23,23,radial(x,y+15,32,'#ab8960','#6b503c','#251e24'))
  ellipse(x,y,12,12,'#211e25')
  ellipse(x-7*side,y-7,5,5,'#fff9eb')
  ellipse(x+7*side,y+8,2,2,'#fff9eb99')
  ctx.restore()
  path(`M-58 0 Q-7 ${-55*open-3} 56 -5`,null,'#392633',6)
  path(`M-58 ${-53-brow} Q0 ${-94-lift} 67 -52 Q3 ${-76-lift} -55 ${-37-brow} Z`,'#432635')
  path(`M-40 ${10+15*open} Q-8 ${25+18*open} 39 ${10+12*open}`,null,'#ac6559',2)
  ctx.restore()
}
function mouth(w){
  const smile=140*(w.mouthSmileLeft-w.mouthFrownLeft)
  const round=w.mouthPucker+.56*w.mouthFunnel
  const width=84+105*w.mouthStretchLeft-55*round+smile*.3
  const roll=w.mouthRollLower
  const press=Math.max(w.mouthClose,w.mouthPressLeft*2)
  const gap=Math.max(0,w.jawOpen*205+8*round-20*roll)*(1-press)
  const up=w.mouthUpperUpLeft*52,low=w.mouthLowerDownLeft*54
  const thick=19+9*round-press*6
  const upper=-up-gap*.28,lower=gap*.72+low-roll*2
  ctx.save()
  ctx.translate(0,126)
  const l=-width,r=width,h=-smile
  const top=`M${l} ${h} Q0 ${upper*1.8} ${r} ${h}`
  const bottom=` Q0 ${lower*1.85} ${l} ${h}Z`
  const lip=path(top+bottom,'#481f30')
  ctx.save()
  ctx.clip(lip)
  ellipse(0,lower+14-155*w.tongueOut,42,15,'#d77a7d')
  ellipse(0,upper-3,width*.83,Math.min(16,4+gap*.25+roll*13),'#fff5e6')
  ctx.restore()
  path(top+` C${width*.52} ${upper-7} 28 ${upper-thick-8} 0 ${upper-thick*.7} C-28 ${upper-thick-8} ${-width*.52} ${upper-7} ${l} ${h}`,'#9c424f')
  path(`M${r} ${h}`+bottom.slice(0,-1)+` Q0 ${lower*1.85+2.3*thick*(1-roll)} ${r} ${h}`,'#ce6469')
  path(top,null,'#6c323f',3)
  ctx.restore()
}
export function draw(frame){
  current=frame
  const {weights:w,head}=frame
  const yaw=rotation.turn*Math.PI/180+head.turn
  const pitch=rotation.nod*Math.PI/180-head.nod
  const gaze={
    horizontal:Math.max(-.055,Math.min(.055,frame.gaze.horizontal*.35+yaw*.2)),
    down:Math.max(-.023,Math.min(.023,frame.gaze.down*.35+pitch*.12))
  }
  ctx.save()
  ctx.lineCap='round'
  ctx.fillStyle=radial(420,430,700,'#e3cec4','#b49798','#6a505e')
  ctx.fillRect(0,0,800,960)
  ctx.translate(400,471)
  path('M-95 121 L-109 295 Q-125 327 -270 357 L270 357 Q125 327 109 295 L95 121Z',radial(0,144,212,'#693744','#c37a60','#e7a37c'))
  path('M-405 510 Q-381 380 -264 348 L-136 296 Q0 368 136 296 L264 348 Q381 380 405 510Z',radial(-100,285,430,'#506368','#2a3643','#282032'))
  path('M-136 296 Q0 368 136 296',null,'#729297',12)
  ctx.rotate(head.tilt*2+rotation.tilt*Math.PI/180)
  ctx.scale(Math.cos(yaw*.7),Math.cos(pitch*.8))
  ctx.translate(-yaw*38,-pitch*50)
  const chin=258+w.jawOpen*100
  const face=radial(-67,-52,361,'#ffe3bc','#efa87c','#b86257')
  for(const side of [-1,1]){
    ellipse(side*204,10,43,67,'#d38869')
    ellipse(side*211,13,21,38,'#b56657')
  }
  path(`M-216 -39 Q-233 -300 0 -306 Q233 -300 216 -39 L194 94 C185 160 91 ${chin} 0 ${chin} C-91 ${chin} -185 160 -194 94Z`,face)
  path('M-206 -12 Q-279 -68 -241 -221 Q-223 -320 -135 -319 Q-86 -399 54 -369 C171 -359 306 -265 215 -20 L195 -99 Q187 -146 111 -214 Q57 -161 -53 -165 Q-157 -164 -186 -113 Z',radial(-50,-334,290,'#694051','#3e2836','#241f2b'))
  path('M-194 -202 Q-111 -291 34 -271 M-215 -167 Q-122 -232 -29 -228 M122 -252 Q187 -225 208 -172',null,'#95657666',6)
  ctx.translate(-yaw*61,-pitch*63)
  eye(-1,w,gaze);eye(1,w,gaze)
  path('M-7 -5 C-10 49 -38 56 -20 67 Q0 80 23 65',null,'#b26653',5)
  ellipse(-21,66,8,4,'#9c574a');ellipse(21,66,8,4,'#9c574a')
  mouth(w)
  ctx.restore()
}
