const limit=(x,max)=>Math.max(-max,Math.min(max,x))

export function rotate(canvas,redraw){
  const pose={turn:0,nod:0,tilt:0}
  let drag
  canvas.onpointerdown=e=>{
    if(drag||e.button!==0)return
    const box=canvas.getBoundingClientRect()
    const side=(e.clientX-box.left)/box.width-.5
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...pose},
      roll:e.shiftKey||Math.abs(side)>.35,sign:side<0?-1:1}
  }
  canvas.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return
    const dx=(e.clientX-drag.x)/canvas.clientWidth
    const dy=(e.clientY-drag.y)/canvas.clientHeight
    if(drag.roll)pose.tilt=limit(drag.start.tilt+80*(drag.sign*dy+dx),25)
    else{
      pose.turn=limit(drag.start.turn-100*dx,46)
      pose.nod=limit(drag.start.nod-80*dy,24)
    }
    redraw()
  }
  canvas.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null}
  canvas.ondblclick=()=>{
    Object.assign(pose,{turn:0,nod:0,tilt:0})
    redraw()
  }
  return pose
}
