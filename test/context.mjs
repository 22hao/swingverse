// Losing the graphics context, checked against the shipped client: lost as it
// is made, the way iPads and iPhones hand it out after a GPU error, and lost
// later in the load. Run after vite build --mode test.
// node test/context.mjs [--webkit]   (--webkit needs npx playwright install webkit)
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium,webkit} from 'playwright-core'
import {serve} from '../scripts/serve.mjs'

const safari=process.argv.includes('--webkit')
const shots=fileURLToPath(new URL('../out/shots/context',import.meta.url))
mkdirSync(shots,{recursive:true})
const cache=join(homedir(),'.cache/ms-playwright')
const executablePath=safari?process.env.WEBKIT||undefined:process.env.CHROME||(existsSync(cache)&&readdirSync(cache)
  .filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
  .map(n=>join(cache,n,'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync))||undefined
const browser=safari?await webkit.launch({executablePath}):await chromium.launch({executablePath,
  args:['--use-angle=swiftshader','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--enable-webgl']})
const server=await serve('test',0)
const root='http://127.0.0.1:'+server.address().port+'/'

// Every WebGL 2 context the page makes is noted, and those the rule names are
// lost before the page can use them.
function lossy(rule){
  const asks=window.asks=[],seen=new WeakSet(),get=HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext=function(type,options){
    const gl=get.apply(this,arguments)
    if(type!=='webgl2'||!gl||seen.has(this))return gl
    seen.add(this)
    const power=options?.powerPreference
    asks.push(power)
    window.ext=gl.getExtension('WEBGL_lose_context')
    if(rule==='all'||rule==='high'&&power==='high-performance'||rule==='first two'&&asks.length<3)window.ext.loseContext()
    return gl
  }
}

// An iPad: a coarse pointer and a tablet's screen.
async function visit(rule,check){
  const context=await browser.newContext({viewport:{width:1024,height:768},screen:{width:1024,height:768},hasTouch:true,
    ...safari?{}:{isMobile:true}})
  const page=await context.newPage(),loads=[]
  page.on('framenavigated',frame=>{if(frame===page.mainFrame())loads.push(Date.now())})
  await page.addInitScript(lossy,rule)
  const started=Date.now()
  await page.goto(root)
  const ready=()=>page.waitForSelector('#dawn.ready',{state:'attached',timeout:300e3})
  const error=()=>page.waitForSelector('#dawn.error',{state:'attached',timeout:60e3})
  const state=()=>page.evaluate(()=>({asks:window.asks,canvases:document.querySelectorAll('canvas#scene').length,
    label:document.getElementById('scene').getAttribute('aria-label')?.length>0,
    lost:document.getElementById('scene').getContext('webgl2')?.isContextLost(),
    error:document.getElementById('dawn').classList.contains('error'),
    button:!document.querySelector('#dawn button').hidden,
    width:document.getElementById('scene').width}))
  try{await check({page,loads,ready,error,state})}
  catch(failure){await page.screenshot({path:join(shots,rule.replace(' ','-')+'-failed.png')}).catch(()=>{});throw failure}
  await page.screenshot({path:join(shots,rule.replace(' ','-')+'.png')})
  console.log('ok',rule,((Date.now()-started)/1000).toFixed(1)+' s')
  await context.close()
}

try{
  // Nothing wrong: one context, asked for as always.
  await visit('none',async({ready,state,loads})=>{
    await ready()
    const s=await state()
    assert.deepEqual(s.asks,['high-performance'])
    assert(!s.error&&!s.lost&&s.canvases===1)
    assert.equal(loads.length,1)
  })
  // Every high-performance context starts lost: the player is in the game
  // without an error or a reload.
  await visit('high',async({page,ready,state,loads})=>{
    await ready()
    const s=await state()
    assert.deepEqual(s.asks,['high-performance','default'])
    assert(!s.error&&!s.lost&&!s.button&&s.canvases===1&&s.label)
    assert(s.width>300,'The fresh canvas is drawn at its own size')
    assert.equal(loads.length,1)
    // The fresh canvas is the one the controls listen to.
    await page.locator('#scene').dispatchEvent('pointerdown',{pointerId:1,pointerType:'touch',clientX:700,clientY:400})
  })
  // A browser still restarting its GPU process: the third try, after a pause.
  await visit('first two',async({ready,state,loads})=>{
    await ready()
    const s=await state()
    assert.deepEqual(s.asks,['high-performance','default','high-performance'])
    assert(!s.error&&!s.lost)
    assert.equal(loads.length,1)
  })
  // No context lives: a bounded number of tries, then the error and its
  // button, with no reload of the page's own.
  await visit('all',async({page,error,state,loads})=>{
    await error()
    await page.waitForTimeout(6000)
    const s=await state()
    assert.equal(s.asks.length,4)
    assert(s.error&&s.button&&s.canvases===1)
    assert.equal(loads.length,1)
  })
  // Lost once the load is under way: the error, then one reload when the
  // browser hands the context back. A second loss waits for the button.
  await visit('later',async({page,error,state,loads})=>{
    const lose=async()=>{
      await page.waitForFunction(()=>window.asks?.length&&+document.getElementById('dawn-progress').getAttribute('aria-valuenow')>=10,null,{timeout:120e3})
      await page.evaluate(()=>window.ext.loseContext())
      await error()
    }
    const restore=()=>page.evaluate(()=>window.ext.restoreContext())
    await lose()
    assert((await state()).button)
    const reloaded=page.waitForEvent('load',{timeout:60e3})
    await restore()
    await reloaded
    assert.equal(loads.length,2)
    await lose()
    await restore()
    await page.waitForTimeout(5000)
    assert.equal(loads.length,2,'No reload loop')
    assert((await state()).button)
  })
  console.log('All context checks passed')
}finally{
  server.close()
  await browser.close()
}
