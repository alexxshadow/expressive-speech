#!/usr/bin/env node
// Single bounded request or newline-delimited MCP over local stdin. No paths or URLs.
import { Speech, direct, curves, analyse } from '../dist/index.js'
const sample={type:'integer',minimum:0,maximum:120000}
const unit={type:'number',minimum:0,maximum:1}
const params={
  type:'object',additionalProperties:false,
  required:['text','pcm','startSample','endSample','provenance'],
  properties:{
    text:{type:'string',minLength:1,maxLength:4000},
    pcm:{type:'array',minItems:1,maxItems:120000,items:{type:'integer',minimum:-32768,maximum:32767}},
    startSample:sample,endSample:sample,focusSample:sample,intensity:unit,
    intent:{enum:['pleased','question','concern','reflective','contrast','surprise','neutral']},
    provenance:{enum:['producer','transcript','authored']},
    scores:{type:'object',additionalProperties:unit},
    cues:{type:'array',maxItems:10000,items:{type:'object',additionalProperties:false,
      properties:{phoneme:{type:'string'},startSample:sample,endSample:sample},
      required:['phoneme','startSample','endSample']}}
  }
}
function perform(input) {
  if (!input || Object.keys(input).some(k=>!Object.hasOwn(params.properties,k)) ||
      !Array.isArray(input.pcm) || input.pcm.length>120000 ||
      !input.pcm.every(x=>Number.isInteger(x)&&x>=-32768&&x<=32767) ||
      (input.cues!==undefined && (!Array.isArray(input.cues) ||
        input.cues.some(c=>Object.keys(c).some(k=>!['startSample','endSample','phoneme'].includes(k))))))
    throw Error('Invalid input')
  const pcm=Int16Array.from(input.pcm)
  const phrase=direct(pcm,input)
  const stream=curves(new Speech({pcm,phrases:[phrase],cues:input.cues}))
  return {...stream,data:Buffer.from(stream.data.buffer).toString('base64'),phrase,
    metrics:analyse(pcm,input.startSample,input.endSample)}
}

const mcp=process.argv[2]==='--mcp'
let ready=false
function dispatch(req) {
  if (!mcp) return perform(req)
  const {id,method,params:args}=req
  if (req.jsonrpc!=='2.0') throw Error('Invalid protocol')
  if (id===undefined) {
    if(method==='notifications/initialized') ready=true
    return
  }
  let result
  switch(method) {
    case 'initialize':
      ready=false
      result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'expressive-speech',version:'0.2.0'}}
      break
    case 'ping': result={}; break
    case 'tools/list':
      result={tools:[{name:'perform',description:'Compose one aligned phrase of mono 24 kHz PCM into facial curves.',inputSchema:params}]}
      break
    case 'tools/call':
      if(!ready || args.name!=='perform') throw Error('Invalid call')
      result={content:[{type:'text',text:JSON.stringify(perform(args.arguments))}]}
      break
    default:return {jsonrpc:'2.0',id,error:{code:-32601,message:'Unknown method'}}
  }
  return {jsonrpc:'2.0',id,result}
}
let pending=''
function receive(line) {
  let req
  try {
    req=JSON.parse(line)
    const response=dispatch(req)
    if (response) console.log(JSON.stringify(response))
  } catch {
    if (!mcp) process.exitCode=1
    console.log(JSON.stringify(mcp ? {jsonrpc:'2.0',id:req?.id??null,error:{
      code:req===undefined?-32700:-32602,message:'Invalid performance request'}} : {error:'Invalid performance request'}))
  }
}
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) {
  pending+=chunk
  if (pending.length>2000000) throw Error('Request limit')
  const lines=pending.split('\n')
  pending=lines.pop()
  for(const line of lines) if(line.trim())receive(line)
}
if(pending.trim())receive(pending)
