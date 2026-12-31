import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const paths=['/demo/controls.js','/demo/index.html','/demo/style.css','/demo/player.js','/demo/main.js','/demo/rig.js','/dist/index.js']
const host='127.0.0.1:4899'
createServer(async(req,res)=>{
  const path=req.url.split('?')[0]
  const name=['/','/demo/'].includes(path)?'/demo/index.html':path
  if(req.headers.host!==host||!paths.includes(name)||req.method!=='GET')return res.writeHead(404).end()
  try{
    const bytes=await readFile(new URL('..'+name,import.meta.url))
    if(path==='/')return res.writeHead(302,{location:'/demo/'}).end()
    res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':'text/javascript',
      'Content-Security-Policy':"default-src 'self'; img-src data:; connect-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      'Permissions-Policy':'microphone=(),camera=()'}).end(bytes)
  }catch{res.writeHead(404).end()}
}).listen(4899,'127.0.0.1',()=>console.log('http://'+host+'/demo/'))
