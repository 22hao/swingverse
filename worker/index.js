import {identity,agree,context} from '../src/delivery.js'
import {activity} from './activity.js'

// Scene blocks are only served to same-origin POSTs carrying an ephemeral
// public key, encrypted per request. Each response is one bounded block.
// The browser still decodes the data in memory to render it.
async function scene(request,env,url){
  if(request.method!=='POST'||request.headers.get('origin')!==url.origin||
    Number(request.headers.get('content-length'))!==65)return new Response(null,{status:404})
  const peer=await request.arrayBuffer()
  const server=await identity()
  let key
  try{key=await agree(server.privateKey,peer,'encrypt')}
  catch{return new Response(null,{status:400})}
  const block=await env.ASSETS.fetch(new URL(url.pathname,url.origin))
  if(!block.ok)return new Response(null,{status:404})
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt(context(url.pathname,iv),key,await block.arrayBuffer())
  const response=new Uint8Array(77+body.byteLength)
  response.set(new Uint8Array(server.bytes))
  response.set(iv,65)
  response.set(new Uint8Array(body),77)
  return new Response(response,{headers:{
    'Content-Type':'application/octet-stream',
    'Cache-Control':'private, no-store',
    'Cross-Origin-Resource-Policy':'same-origin'
  }})
}

export default {
  async fetch(request,env){
    const url=new URL(request.url),path=url.pathname
    if(path==='/play')return activity(request,env.PLAY)
    const entry=path==='/'||path==='/index.html'
    if(/^\/scene\/[0-9a-f]{16}-\d+$/.test(path))return scene(request,env,url)
    const asset=/^\/assets\/[\w-]+\.(js|css|woff2?|mp3)$/.test(path)
    if(!(entry||asset)||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404})
    const source=await env.ASSETS.fetch(request)
    const response=new Response(source.body,source)
    if(asset&&source.ok)response.headers.set('Cache-Control','public,max-age=31536000,immutable')
    response.headers.set('X-Content-Type-Options','nosniff')
    response.headers.set('Referrer-Policy','strict-origin-when-cross-origin')
    return response
  }
}
