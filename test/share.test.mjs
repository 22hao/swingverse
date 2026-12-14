// The Worker's pages, icons and share image: types, caching and framing.
import assert from 'node:assert/strict'
import test from 'node:test'
import worker,{embedders} from '../worker/index.js'

// A stand-in for the asset host, which serves x.html for /x.
const files={
  '/index.html':'<!doctype html><title>game</title>','/x':'<!doctype html><title>card</title>',
  '/favicon.ico':'ico','/apple-touch-icon.png':'png','/icon-192.png':'png','/icon-512.png':'png','/manifest.webmanifest':'{}',
  '/share.jpg':'jpg','/assets/index-abc123.js':'js'
}
const ASSETS={
  async fetch(input){
    let {pathname}=new URL(input.url||input)
    if(pathname==='/')pathname='/index.html'
    return Object.hasOwn(files,pathname)?new Response(files[pathname],{headers:{'Content-Type':pathname.endsWith('.html')?'text/html':'text/plain'}}):
      new Response(null,{status:404})
  }
}
const get=(path,method='GET')=>worker.fetch(new Request('https://example.com'+path,{method}),{ASSETS})

const framing=response=>[response.headers.get('content-security-policy'),response.headers.get('x-frame-options')]

test('only the pages may be framed, by themselves and by X',async()=>{
  assert.equal(embedders,"'self' https://x.com https://twitter.com https://*.x.com https://*.twitter.com")
  for(const path of ['/x','/','/index.html']){
    const response=await get(path)
    assert.equal(response.status,200,path)
    assert.deepEqual(framing(response),['frame-ancestors '+embedders,null],path)
  }
  for(const path of ['/share.jpg','/favicon.ico','/manifest.webmanifest','/assets/index-abc123.js',
    '/x.html','/x/','/embed','/missing']){
    assert.deepEqual(framing(await get(path)),["frame-ancestors 'none'",'DENY'],path)
  }
})

test('in a frame the main page is the card page',async()=>{
  const frame=path=>worker.fetch(new Request('https://example.com'+path,{headers:{'Sec-Fetch-Dest':'iframe'}}),{ASSETS})
  for(const path of ['/','/index.html','/x']){
    const response=await frame(path)
    assert.equal(await response.text(),files['/x'],path)
    assert.equal(response.headers.get('cache-control'),'no-cache',path)
    assert.match(response.headers.get('content-type'),/^text\/html/,path)
  }
  assert.equal(await (await get('/')).text(),files['/index.html'])
  assert.match((await get('/')).headers.get('vary'),/Sec-Fetch-Dest/)
})

test('the pages are revalidated',async()=>{
  for(const [path,file] of [['/','/index.html'],['/x','/x']]){
    const response=await get(path)
    assert.equal(await response.text(),files[file],path)
    assert.equal(response.headers.get('cache-control'),'no-cache',path)
    assert.match(response.headers.get('content-type'),/^text\/html/,path)
    assert.equal(response.headers.get('x-content-type-options'),'nosniff',path)
  }
  assert.equal((await get('/x','HEAD')).status,200)
})

test('icons, manifest and share image have their types and caches',async()=>{
  const day='public,max-age=86400'
  const expected={
    '/favicon.ico':['image/x-icon',day],
    '/apple-touch-icon.png':['image/png',day],
    '/apple-touch-icon-precomposed.png':['image/png',day],
    '/icon-192.png':['image/png',day],
    '/icon-512.png':['image/png',day],
    '/manifest.webmanifest':['application/manifest+json',day],
    '/share.jpg':['image/jpeg','public,max-age=2592000']
  }
  for(const [path,[type,cache]] of Object.entries(expected)){
    const response=await get(path)
    assert.equal(response.status,200,path)
    assert.equal(response.headers.get('content-type'),type,path)
    assert.equal(response.headers.get('cache-control'),cache,path)
  }
  assert.equal(await (await get('/apple-touch-icon-precomposed.png')).text(),files['/apple-touch-icon.png'])
  const head=await get('/share.jpg','HEAD')
  assert.equal(head.status,200)
})

test('everything else is still missing',async()=>{
  for(const path of ['/embed','/x.html','/embed.html','/share.jpeg','/icon-64.png','/icon.svg','/manifest.json','/x/','/robots.txt',
    '/scene','/assets/index.js','/out/build/index.html','/%2e%2e/vite.config.js']){
    assert.equal((await get(path)).status,404,path)
  }
  for(const method of ['POST','PUT','DELETE']){
    assert.equal((await get('/share.jpg',method)).status,404,method)
    assert.equal((await get('/embed',method)).status,404,method)
    assert.equal((await get('/x',method)).status,404,method)
  }
})
