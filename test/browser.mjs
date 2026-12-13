// Browser acceptance checks against the shipped client. No capture mode or game hooks.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const {values:{edge,local,minimal,touch,help},positionals}=parseArgs({allowPositionals:true,options:{
  edge:{type:'boolean'},local:{type:'boolean'},minimal:{type:'boolean'},touch:{type:'boolean'},help:{type:'boolean'}
}})
if(help||positionals.length>1||touch&&minimal||local&&(edge||positionals.length)){
  console.log(`Usage: node test/browser.mjs [--local | [URL] [--edge]] [--minimal | --touch]
Default: http://127.0.0.1:4173/ serving out/build. Start npm run preview first.
--local    Serve out/test on a temporary loopback port. Used by npm test.
--edge     Check a deployment of out/edge, with Cloudflare Web Analytics enabled.
--minimal  One visit with keyboard gameplay, pause and reset. Skips the touch visit.
--touch    One visit with portrait and landscape touch controls.
Set CHROME to override Chromium. Screenshots go to out/shots/.`)
  process.exit(help?0:1)
}
const root=new URL(positionals[0]||'http://127.0.0.1:4173/')
assert.equal(root.href,root.origin+'/','Supply the site root without query parameters')
assert(edge||['127.0.0.1','localhost','[::1]'].includes(root.hostname),'Pass --edge for a public deployment')
const out=fileURLToPath(new URL('../out/',import.meta.url))
const target=local?'test':edge?'edge':'build'
const build=join(out,target)
const shots=join(out,'shots',target)
mkdirSync(shots,{recursive:true})
const blocks=readdirSync(join(build,'scene')).sort().map(name=>'/scene/'+name)
const assets=readdirSync(join(build,'assets')).map(name=>'/assets/'+name)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
assert(blocks.length && blocks.every(path=>/^\/scene\/[a-f0-9]{16}-\d+$/.test(path)))
assert(assets.every(path=>/\.(?:js|css|woff2?|mp3)$/.test(path)),'Unexpected public asset')
const sizes=new Map(blocks.map(path=>[path,statSync(join(build,path)).size]))
const hashes=new Map(assets.map(path=>[path,sha(readFileSync(join(build,path)))]))
const cache=join(homedir(),'.cache/ms-playwright')
const executablePath=process.env.CHROME||(existsSync(cache)&&readdirSync(cache)
  .filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
  .map(n=>join(cache,n,'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync))||undefined
const args=['--use-angle=swiftshader','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--enable-webgl']
const browser=await chromium.launch({executablePath,args})
const start=performance.now()
const log=(...items)=>console.log(((performance.now()-start)/1000).toFixed(1)+'s',...items)
const pathOf=res=>new URL(res.url()).pathname
const isBeacon=url=>url.origin==='https://static.cloudflareinsights.com'&&url.pathname.startsWith('/beacon.min.js')
const rum='/cdn-cgi/rum'

// Observe values actually sent to WebGL and tap the final mix in parallel
// with the speakers. Keep the renderer, audio graph and frame clock live.
function observe(){
  const q=window.qa={progress:[],buffers:new Set(),voices:new Set()}
  const observer=new MutationObserver(()=>{
    const dial=document.getElementById('dawn-progress')
    if(dial)q.progress.push(+dial.getAttribute('aria-valuenow'))
    if(document.querySelector('#dawn.ready,#dawn.error'))observer.disconnect()
  })
  observer.observe(document,{subtree:true,attributes:true,attributeFilter:['aria-valuenow','class']})
  const gl=WebGL2RenderingContext.prototype
  const names=new WeakMap(),get=gl.getUniformLocation
  gl.getUniformLocation=function(program,name){
    const loc=get.apply(this,arguments)
    // The sky receives the clock phase. Buildings and the character
    // also get a variable amount of shade from the surrounding towers.
    if(loc)names.set(loc,name==='night'&&get.call(this,program,'leeward')?'skyNight':name)
    return loc
  }
  const scalar=gl.uniform1f,vector=gl.uniform3f
  gl.uniform1f=function(loc,value){
    const key=names.get(loc)
    if(['time','focus','paint','night','skyNight'].includes(key))q[key]=value
    return scalar.apply(this,arguments)
  }
  gl.uniform3f=function(loc,x,y,z){
    if(names.get(loc)==='cameraPosition')q.eye=[x,y,z]
    return vector.apply(this,arguments)
  }
  const play=AudioBufferSourceNode.prototype.start,connect=AudioNode.prototype.connect
  AudioBufferSourceNode.prototype.start=function(){
    const result=play.apply(this,arguments)
    q.buffers.add(this.buffer)
    q.voices.add(this)
    this.addEventListener('ended',()=>q.voices.delete(this),{once:true})
    return result
  }
  AudioNode.prototype.connect=function(destination){
    const result=connect.apply(this,arguments)
    if(destination===this.context.destination){
      q.context=this.context
      q.meter=this.context.createAnalyser()
      connect.call(this,q.meter)
    }
    return result
  }
  q.audible=()=>{
    if(!q.meter||q.context.state!=='running'||q.buffers.size!==2||!q.voices.size)return false
    const wave=new Float32Array(q.meter.fftSize)
    q.meter.getFloatTimeDomainData(wave)
    return wave.some(v=>Math.abs(v)>.0001)
  }
}

async function checkDelivery(page,main,responses){
  const html=await main.text()
  assert.match(html,/<title>2\.5D<\/title>/)
  assert.doesNotMatch(html,/\/scene\/|\.(?:glb|gltf|bin|fbx)\b/i)
  assert.equal(main.headers()['x-content-type-options'],'nosniff')
  const downloaded=responses.filter(res=>blocks.includes(pathOf(res)))
  assert.deepEqual(downloaded.map(pathOf).sort(),blocks)
  for(const res of downloaded){
    const req=res.request(),headers=res.headers()
    assert.equal(req.method(),'POST')
    assert.equal(req.headers().origin,root.origin)
    assert.equal(req.postDataBuffer()?.length,65)
    assert.equal(headers['cross-origin-resource-policy'],'same-origin')
    assert.match(headers['cache-control'],/no-store/)
    assert.match(headers['content-type'],/^application\/octet-stream/)
    // P-256 public point, IV and authentication tag add 65 + 12 + 16 bytes.
    assert.equal((await res.body()).length,sizes.get(pathOf(res))+93)
  }
  assert.equal(responses.filter(r=>pathOf(r).endsWith('.mp3')).length,0,'Audio was fetched before opt-in')
  if(edge){
    assert.equal(await page.locator('script[src^="https://static.cloudflareinsights.com/beacon.min.js"]').count(),1)
    assert.equal(responses.filter(r=>isBeacon(new URL(r.url()))).length,1)
    const posted=r=>pathOf(r)===rum && r.request().method()==='POST'
    const report=responses.find(posted)||await page.waitForResponse(posted)
    assert(report.ok(),'Analytics RUM returned HTTP '+report.status())
  }
  // Negative requests run outside the page so any failing page request is
  // still a test failure. Check one real URL from this exact release.
  const direct=options=>page.request.fetch(new URL(blocks[0],root).href,{...options,maxRedirects:0})
  assert.equal((await direct({method:'GET'})).status(),404,'Raw scene block was public')
  if(!minimal){
    const post={method:'POST',data:downloaded[0].request().postDataBuffer()}
    assert.equal((await direct(post)).status(),404,'POST without Origin')
    assert.equal((await direct({...post,headers:{Origin:'null'}})).status(),404,'POST with opaque Origin')
  }
}

async function checkAssets(responses){
  for(const path of assets.filter(p=>/\.(js|css)$/.test(p))){
    assert(responses.some(r=>pathOf(r)===path),'Missing release asset '+path)
  }
  for(const res of responses.filter(r=>pathOf(r).startsWith('/assets/'))){
    assert(assets.includes(pathOf(res)),'Wrong release asset '+pathOf(res))
    assert.match(res.headers()['cache-control'],/immutable/)
    assert.equal(sha(await res.body()),hashes.get(pathOf(res)),'Content mismatch '+pathOf(res))
  }
}

async function screen(page,name){
  await page.waitForFunction(()=>{
    const canvas=document.getElementById('scene')
    const rect=canvas.getBoundingClientRect()
    return !rect.left&&!rect.top&&rect.width===innerWidth&&rect.height===innerHeight&&
      Math.abs(canvas.width/canvas.height-innerWidth/innerHeight)<.01
  })
  const gl=await page.evaluate(()=>{
    const ctx=document.getElementById('scene').getContext('webgl2')
    return {lost:ctx.isContextLost(),error:ctx.getError()}
  })
  assert.deepEqual(gl,{lost:false,error:0},(name||'Final')+' WebGL')
  if(!name)return
  const png=await page.screenshot({path:join(shots,(edge?'edge-':'')+name+'.png')})
  const {default:sharp}=await import('sharp')
  const {channels}=await sharp(png).removeAlpha().stats()
  assert(channels.some(c=>c.stdev>20),name+' is blank')
}

const eye=page=>page.evaluate(()=>qa.eye)
const option=(page,name)=>page.locator('dialog [data-do="'+name+'"]')
async function pressed(page,name,value){
  assert.equal(await option(page,name).getAttribute('aria-pressed'),String(value),name)
}
async function pause(page){
  await page.keyboard.press('Escape')
  await page.locator('dialog[open]').waitFor()
  const t=await page.evaluate(()=>qa.time)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.equal(await page.evaluate(()=>qa.time),t,'Time advanced during pause')
}

async function diveAfterJump(page,startHeight,down,up){
  await page.waitForFunction(y=>qa.eye[1]>y+.9,startHeight)
  const [rise,t]=await page.evaluate(()=>[qa.eye[1],qa.time])
  await down()
  try{
    // The camera keeps a steeper pitch after landing, so the eye can
    // settle about 45 cm higher than at takeoff on a portrait display.
    const floor=startHeight+.65
    await page.waitForFunction(([y,t])=>qa.eye[1]<y||qa.time>t+1.5,[floor,t])
    const landed=await eye(page)
    assert(landed[1]<floor&&landed[1]<rise-.2,'Dive failed to return to the roof')
  }finally{await up()}
}

async function readyTrial(page){
  await page.locator('.ink-route').waitFor()
  await pressed(page,'toggleChallenge',true)
  const progress=await page.locator('.ink-route .total').textContent()
  assert.match(progress,/^0\s*\/\s*(12|16)$/)
  assert.equal(await page.locator('time').textContent(),'0:00.00')
  return progress
}

async function trial(page){
  const press=key=>page.keyboard.press(key)
  const start=await eye(page)
  await press('t')
  const initial=await readyTrial(page)
  const first=initial.replace(/^0/,'1')
  await page.keyboard.down('e')
  try{
    await page.waitForFunction(text=>document.querySelector('.ink-route .total').textContent===text,first)
    const flying=await eye(page)
    assert(flying[2]<start[2]-18 && flying[1]>start[1]+1,'Expected airborne forward travel')
  }finally{await page.keyboard.up('e')}
  assert.notEqual(await page.locator('time').textContent(),'0:00.00')
  await pause(page)
  await page.locator('.ink-route').waitFor({state:'hidden'})
  await press('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open &&
    document.querySelector('time').textContent==='0:00.00')
  assert.equal(await readyTrial(page),initial,'Retry changed the course')
  await press('t')
  await page.locator('.ink-route').waitFor({state:'hidden'})
  await pressed(page,'toggleChallenge',false)
  assert(Math.hypot(...(await eye(page)).map((v,i)=>v-start[i]))<.15,'Reset missed the initial camera')
  log('Keyboard swing through checkpoint '+first+', timer, pause, retry and free roam passed')
}

async function visit(touch){
  const mode=touch?'touch':'desktop'
  const page=await browser.newPage({
    viewport:touch?{width:390,height:844}:{width:720,height:450},
    hasTouch:touch,isMobile:touch,serviceWorkers:'block'
  })
  page.setDefaultTimeout(120000)
  const errors=[],responses=[]
  const fail=problem=>{errors.push(problem);console.error(problem)}
  page.on('pageerror',e=>fail(e.stack||e.message))
  page.on('console',m=>{
    if(m.type()==='error'||/WebGL: (?:INVALID|CONTEXT_LOST)|Could not load sound/i.test(m.text()))fail(m.text())
  })
  page.on('requestfailed',r=>fail(pathOf(r)+' '+r.failure()?.errorText))
  page.on('response',r=>{
    if(r.status()>=400)fail(r.status()+' '+pathOf(r))
    responses.push(r)
  })
  page.on('crash',()=>fail('Browser tab crashed'))
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===root.origin||edge&&isBeacon(url))return route.continue()
    fail('Unexpected external request to '+url.origin)
    return route.abort()
  })
  try{
    await page.addInitScript(observe)
    const main=await page.goto(root.href)
    assert(main.ok())
    assert.equal(await page.title(),'2.5D')
    await page.waitForFunction(()=>document.querySelector('#dawn.ready,#dawn.error'))
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#dawn-message').textContent(),'')
    const progress=await page.evaluate(()=>qa.progress)
    assert(progress.length>2&&progress.at(-1)===100&&progress.every((v,i)=>!i||v>=progress[i-1]),
      'Loading progress '+progress)
    assert(await page.evaluate(()=>!window.study&&!window.debug),'Capture API exposed')
    assert.equal(await page.locator('a[href],img,.mark,.logo,.watermark').count(),0)
    assert.doesNotMatch(await page.locator('body').innerText(),/\bundefined\b|\bNaN\b/)
    await page.locator('.ink-controls.'+(touch?'touch':'keys')).waitFor()
    const script=assets.find(p=>p.endsWith('.js'))
    log(mode,'ready',blocks.length,'scene blocks',script)
    await checkDelivery(page,main,responses)
    await page.locator('#dawn').waitFor({state:'hidden'})
    await screen(page,mode)
    const summit=await eye(page)
    assert(summit[1]>459&&Math.hypot(summit[0]-94,summit[2]-294)<9,
      'Expected first view on the summit, got '+summit)
    if(touch){
      await page.locator('.pause').tap()
      await option(page,'reset').tap()
    }else await page.keyboard.press('r')
    await page.waitForFunction(()=>qa.eye[1]<100)
    log('Summit start and return to studio passed')
    if(touch)await mobile(page)
    else{
      await trial(page)
      if(!minimal)await desktop(page,responses)
    }
    await screen(page)
    await checkAssets(responses)
    assert.deepEqual(errors,[])
    log(mode,'passed',edge?'with automatic analytics':'locally','SHA-256',hashes.get(script))
  }catch(error){
    console.error(mode,await page.evaluate(()=>({
      time:qa.time,eye:qa.eye,paint:qa.paint,night:qa.night,skyNight:qa.skyNight,focus:qa.focus,
      audio:qa.context?.state,voices:qa.voices.size,text:document.body.innerText
    })).catch(()=>null))
    throw error
  }finally{
    await page.close()
  }
}

async function desktop(page,responses){
  const {keyboard,mouse}=page
  const press=k=>keyboard.press(k)
  const home=await eye(page)
  await press('h')
  assert(await page.locator('.play .pause').isHidden())
  await press('h')
  assert(await page.locator('.play .pause').isVisible())
  await press('m')
  await page.waitForFunction(()=>qa.audible())
  await pressed(page,'toggleSound',true)
  assert.deepEqual(responses.map(pathOf).filter(p=>p.endsWith('.mp3')).sort(),
    assets.filter(p=>p.endsWith('.mp3')).sort())
  log('Both MP3s decoded and playing')
  await pause(page)
  await page.waitForFunction(()=>!qa.voices.size)
  assert(await page.locator('dialog .keys').isVisible())
  assert.deepEqual(await page.locator('dialog .keys dt:has-text("Walk / Sprint") + dd kbd').allTextContents(),
    ['C','Shift'])
  await pressed(page,'togglePaint',true)
  await pressed(page,'toggleNight',false)
  await option(page,'togglePaint').click()
  await page.waitForFunction(()=>qa.paint===0)
  await pressed(page,'togglePaint',false)
  await press('n')
  await pressed(page,'toggleNight',true)
  if(await page.evaluate(()=>document.fullscreenEnabled)){
    for(const on of [true,false]){
      await press('f')
      await page.waitForFunction(on=>!!document.fullscreenElement===on,on)
      // The browser can expose fullscreenElement a frame before dispatching
      // fullscreenchange to the menu.
      await page.locator('dialog [data-do="fullscreen"][aria-pressed="'+on+'"]').waitFor()
      await pressed(page,'fullscreen',on)
    }
    log('Fullscreen entered and exited')
  }
  await option(page,'reset').click()
  await page.waitForFunction(()=>qa.skyNight===1&&qa.night===1&&qa.audible())
  assert.equal(await page.evaluate(()=>qa.paint),0)
  await press('m')
  await page.waitForFunction(()=>!qa.voices.size&&qa.context.state==='suspended')
  await pressed(page,'toggleSound',false)
  await press('b')
  await press('n')
  await press('r')
  await page.waitForFunction(()=>qa.skyNight===0&&qa.night>=0&&qa.night<=.31&&qa.paint===1)
  log('Pause, mute and visual options passed')
  // The studio roof is flat. With the camera pointing forward, the
  // steady rate of change in its Z coordinate measures the player's pace.
  async function pace(){
    const wait=async(since,seconds)=>page.waitForFunction(([t,d])=>qa.time>=t+d,[since,seconds])
    await wait(await page.evaluate(()=>qa.time),.20)
    const [z,t]=await page.evaluate(()=>[qa.eye[2],qa.time])
    await wait(t,.22)
    return page.evaluate(([z,t])=>(z-qa.eye[2])/(qa.time-t),[z,t])
  }
  await keyboard.down('c')
  await keyboard.down('w')
  const walking=await pace()
  await keyboard.up('c')
  const normal=await pace()
  await keyboard.down('Shift')
  const sprint=await pace()
  await keyboard.up('Shift')
  await keyboard.up('w')
  log('Walk, default, sprint in m/s',...[walking,normal,sprint].map(n=>n.toFixed(2)))
  assert(walking>2.3&&walking<2.8,'C + W should walk')
  assert(normal>7.1&&normal<8.1,'W should move at normal speed')
  assert(sprint>16.1&&sprint<18.3,'Shift + W should sprint')
  await press('r')
  await page.waitForFunction(z=>Math.abs(qa.eye[2]-z)<.1,home[2])
  await press('Space')
  await diveAfterJump(page,home[1],()=>keyboard.down('q'),()=>keyboard.up('q'))
  await press('r')
  await page.waitForFunction(z=>Math.abs(qa.eye[2]-z)<.1,home[2])
  await mouse.move(280,210)
  await mouse.down({button:'right'})
  await mouse.move(480,220)
  await mouse.up({button:'right'})
  await page.waitForFunction(x=>Math.abs(qa.eye[0]-x)>1.5,home[0])
  const focus=await page.evaluate(()=>qa.focus)
  await mouse.wheel(0,-250)
  await page.waitForFunction(f=>qa.focus<f-.65,focus)
  log('Jump, dive, right-drag orbit and wheel zoom passed')
  await press('r')
  await page.waitForFunction(z=>Math.abs(qa.eye[2]-z)<.1,home[2])
  await mouse.click(480,220)
  await page.waitForFunction(()=>document.pointerLockElement===document.getElementById('scene'))
  await page.waitForFunction(t=>qa.time>t+.25,await page.evaluate(()=>qa.time))
  const captured=await eye(page)
  const displacement=Math.hypot(...captured.map((v,i)=>v-home[i]))
  assert(displacement<.05,'Camera jumped '+displacement.toFixed(2)+' m on pointer capture')
  await mouse.move(235,220)
  await pause(page)
  await page.waitForFunction(()=>!document.pointerLockElement)
  await option(page,'resume').click()
  await page.waitForFunction(()=>document.pointerLockElement===document.getElementById('scene'))
  await press('p')
  await page.waitForFunction(()=>!document.pointerLockElement&&document.querySelector('dialog').open)
  log('Click to capture, Escape, resume and release passed')
}

async function mobile(page){
  const driver=await page.context().newCDPSession(page)
  const send=(type,...touchPoints)=>driver.send('Input.dispatchTouchEvent',{type,touchPoints})
  const pad=async(selector,id)=>{
    const rect=await page.locator(selector).boundingBox()
    const {width,height}=page.viewportSize()
    assert(rect&&rect.width>=40&&rect.height>=40&&rect.x>=0&&rect.y>=0&&
      rect.x+rect.width<=width&&rect.y+rect.height<=height,'Clipped '+selector)
    return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2),id}
  }
  const buttons=()=>Promise.all(['.stick','[data-hold="grip"]','[data-hold="jump"]',
    '[data-hold="dive"]','.pause'].map((selector,i)=>pad(selector,i+1)))
  const [stick,grip,jump,dive]=await buttons()
  const active=await eye(page)
  const forward={...stick,y:stick.y-60}
  await send('touchStart',stick)
  await send('touchMove',forward)
  await page.locator('.stick.moving.run').waitFor()
  await page.waitForFunction(z=>qa.eye[2]<z-.45,active[2])
  await send('touchStart',forward,grip)
  await send('touchMove',forward,{...grip,x:grip.x-29})
  await page.locator('[data-hold="grip"].down').waitFor()
  await page.waitForFunction(([x,y,z])=>qa.eye[1]>y+2&&qa.eye[2]<z-4,active)
  await send('touchEnd')
  assert.equal(await page.locator('.pad .down,.stick.moving').count(),0)
  await page.locator('.pause').tap()
  await page.locator('dialog[open] .thumbs').waitFor()
  await option(page,'reset').tap()
  await page.waitForFunction(z=>Math.abs(qa.eye[2]-z)<.1,active[2])
  await send('touchStart',jump)
  await send('touchEnd')
  await diveAfterJump(page,active[1],async()=>{
    await send('touchStart',dive)
    await page.locator('[data-hold="dive"].down').waitFor()
  },()=>send('touchEnd'))
  log('Two-thumb run and swing, jump, dive, pause and reset passed')
  const a={x:245,y:303,id:1},b={x:173,y:300,id:2}
  await send('touchStart',a)
  const turn={...a,x:324}
  await send('touchMove',turn)
  await page.waitForFunction(x=>Math.abs(qa.eye[0]-x)>1.6,active[0])
  const f=await page.evaluate(()=>qa.focus)
  await send('touchStart',turn,b)
  await send('touchMove',turn,{...b,x:54})
  await page.waitForFunction(f=>qa.focus<f-.7,f)
  await send('touchEnd')
  await page.setViewportSize({width:844,height:390})
  await screen(page,'landscape')
  await buttons()
  await page.locator('.pause').tap()
  await option(page,'toggleChallenge').tap()
  await readyTrial(page)
  await page.locator('.pause').tap()
  await option(page,'toggleChallenge').tap()
  await page.locator('.ink-route').waitFor({state:'hidden'})
  log('Touch orbit, pinch, rotation and challenge controls passed')
}

let server
try{
  if(local){
    const {serve}=await import('../scripts/serve.mjs')
    server=await serve(target,0)
    root.port=server.address().port
  }
  if(!touch)await visit(false)
  if(!minimal)await visit(true)
}finally{
  server?.close()
  await browser.close()
}
