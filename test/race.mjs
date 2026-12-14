// The race from the start light to the leaderboard, in a real browser.
// Runs the capture build with its real loop and menus (?proof&live), steps
// the player from checkpoint to checkpoint without waiting on a slow software renderer,
// and answers /race/* with the Worker's own handler on a database in memory.
// Run after npm run capture.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { race as handler } from '../worker/race.js'
import { rings, facing, version, legs, start, fastest } from '../src/game/routes/course.js'
import { database } from './d1.mjs'

const {values:{only,help}}=parseArgs({options:{only:{type:'string'},help:{type:'boolean'}}})
if(help){
  console.log(`Usage: node test/race.mjs [--only desktop,outage,local,touch,gamepad,quiet]
Checks the start, a missed checkpoint, leaving the course, the results card, name entry,
the leaderboard, a board out of reach and back, sharing, play without a database, touch
layouts and a gamepad.
Screenshots go to out/shots/race/. Set CHROME to override Chromium.`)
  process.exit(0)
}
const root=fileURLToPath(new URL('../out/capture',import.meta.url))
assert(existsSync(join(root,'index.html')),'Run npm run capture first')
const shots=fileURLToPath(new URL('../out/shots/race',import.meta.url))
mkdirSync(shots,{recursive:true})
const cache=join(homedir(),'.cache/ms-playwright')
const executablePath=process.env.CHROME||(existsSync(cache)&&readdirSync(cache)
  .filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
  .map(n=>join(cache,n,'chrome-headless-shell-linux64/chrome-headless-shell')).find(existsSync))||undefined
const browser=await chromium.launch({executablePath,
  args:['--use-angle=swiftshader','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--enable-webgl']})
const began=performance.now()
const log=(...items)=>console.log(((performance.now()-began)/1000).toFixed(1)+'s',...items)
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css',
  '.woff':'font/woff','.woff2':'font/woff2','.mp3':'audio/mpeg'}

// One visit to the game. `env` holds the Worker's bindings: none means no database.
// `env.down` set to true makes /race/* unreachable, as during a server restart.
async function visit({env={},touch=false,size=[960,540],init,storage={}}={}){
  const context=await browser.newContext({viewport:{width:size[0],height:size[1]},deviceScaleFactor:1,
    hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:true})
  await context.grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{})
  const page=await context.newPage()
  page.setDefaultTimeout(240000)
  const errors=[],calls=[]
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())})
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin!=='http://localhost')return route.abort()
    if(url.pathname.startsWith('/race/')||url.pathname==='/play'){
      const body=request.postData()
      const headers={...request.headers()}
      if(body!=null)headers['content-length']=String(Buffer.byteLength(body))
      assert.notEqual(url.pathname,'/play','Play counts are not sent from a test')
      const down=typeof env.down==='function'?env.down(url.pathname):env.down
      if(down){
        calls.push({method:request.method(),path:url.pathname,status:0,body:body&&JSON.parse(body)})
        return route.abort('connectionrefused')
      }
      const response=await handler(new Request(url,{method:request.method(),headers,body:body??undefined}),env,Date.now())
      calls.push({method:request.method(),path:url.pathname,status:response.status,body:body&&JSON.parse(body)})
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),
        body:Buffer.from(await response.arrayBuffer())})
    }
    const path=resolve(root,url.pathname==='/'?'index.html':'.'+url.pathname)
    if(!path.startsWith(root+'/')||!existsSync(path))return route.abort()
    return route.fulfill({path,contentType:types[extname(path)]||'application/octet-stream'})
  })
  await page.addInitScript(entries=>{
    for(const [key,value] of entries)if(localStorage.getItem(key)===null)localStorage.setItem(key,value)
  },Object.entries(storage))
  if(init)await page.addInitScript(init)
  await page.goto('http://localhost/?proof&live')
  await page.waitForFunction(()=>window.study)
  await page.locator('.ink-controls').waitFor()
  const frames=n=>page.evaluate(n=>new Promise(done=>{
    let i=0
    const next=()=>++i>=n?done():requestAnimationFrame(next)
    requestAnimationFrame(next)
  }),n)
  const peek=()=>page.evaluate(()=>{
    const r=study.draw({steps:0,blind:true})
    return {race:r.race,mark:r.mark,t:r.t,position:r.position}
  })
  const warp=(position,velocity=[0,0,0])=>page.evaluate(f=>study.draw(f),{steps:1,blind:true,warp:position,velocity})
  const rest=seconds=>page.evaluate(n=>{study.draw({steps:n,blind:true})},Math.round(seconds*60))
  // Each ring is flown through its middle along its facing; a column is
  // entered from outside, well above the street.
  // The finish is a landing on its roof.
  // A sphere is entered at its centre, the body's middle a metre above the feet.
  const gates=rings.map(([x,y,z,r,kind],i)=>({x,y:kind==='ring'||kind==='sphere'?y-1:kind==='finish'?y+.5:y+60,z,o:r+10,n:facing(i),land:kind==='finish'}))
  // Fly rings `from` to `to`: each leg takes the fastest the server allows
  // for it plus `pace` seconds of game time.
  const leg=(i,pace)=>Math.round((fastest[i]/100+pace)*60)
  function fly(from,to,pace){
    return page.evaluate(({gates,from,to,ticks})=>{
      for(let i=from;i<=to;i++){
        const {x,y,z,o,n:[nx,nz],land}=gates[i],velocity=[nx*3,0,nz*3]
        // Wait out the leg just past the last gate: a free fall from a low
        // sphere would land Rook in the river, where a warp keeps him swimming.
        if(i>from){
          const {x,y,z,n:[nx,nz]}=gates[i-1]
          for(let k=0;k<ticks[i]-2;k++)study.draw({steps:1,blind:true,warp:[x+nx*2,y,z+nz*2],velocity:[0,0,0]})
        }
        if(land){study.draw({steps:40,blind:true,warp:[x,y,z],velocity:[0,0,0]});continue}
        study.draw({steps:1,blind:true,warp:[x-nx*o,y,z-nz*o],velocity})
        study.draw({steps:1,blind:true,warp:[x+nx*2,y,z+nz*2],velocity})
      }
    },{gates,from,to,ticks:rings.map((_,i)=>leg(i,pace))})
  }
  const through=i=>fly(i,i,1)
  // Step off the summit roof towards the first column: the clock starts.
  const leave=()=>warp([start.x+8,start.y-5,start.z+24],[1,0,3])
  // A whole run (no faster than the server's plausible pace), then the pause that lets the finish play before the card.
  async function run(pace=1.9){
    if((await peek()).race!=='run'){
      // The real loop arms the run on its first step on the roof.
      await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
      await leave()
      // Let the real loop see the start, as it would between two frames.
      await frames(2)
      await rest(leg(0,pace)/60)
    }
    await fly((await peek()).mark,rings.length-1,pace)
    assert.equal((await peek()).race,'done')
    await rest(1.5)
    await page.locator('article.race .results').waitFor()
    await page.waitForFunction(()=>document.querySelector('dialog').open)
  }
  const shot=async name=>{
    await frames(2)
    await page.screenshot({path:join(shots,name+'.png')})
  }
  const hud=q=>page.locator('.ink-route '+q)
  // The HUD is drawn by the game's own loop, a frame or more after a step.
  const shows=(q,pattern)=>page.waitForFunction(([q,source])=>
    new RegExp(source).test(document.querySelector('.ink-route '+q)?.textContent||''),[q,pattern.source])
  const card=q=>page.locator('article.race '+q)
  async function inView(locator,what){
    const box=await locator.boundingBox(),{width,height}=page.viewportSize()
    assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+.5&&box.y+box.height<=height+.5,
      what+' is outside the screen: '+JSON.stringify(box))
    return box
  }
  async function done(){
    assert.deepEqual(errors,[])
    await context.close()
  }
  current={page,errors,calls}
  return {page,context,calls,errors,frames,peek,warp,rest,through,leave,fly,run,shot,hud,shows,card,inView,done}
}

// The visit under test, to explain a failure.
let current
const posts=(calls,path)=>calls.filter(c=>c.method==='POST'&&c.path===path)

async function desktop(){
  const {db,sql}=database()
  // Three earlier players today, so a rank means something, and a faster
  // one from days ago, on the all-time board only: the board the game shows.
  const now=Math.floor(Date.now()/1000),today=new Date().toISOString().slice(0,10)
  const seed=(board,id,name,time,at=now)=>sql.prepare(`INSERT INTO race_times (route,board,player_id,name,time_cs,splits,input_type,run,set_at,changed_at)
      VALUES (?,?,?,?,?,'[]','keyboard','seed',?,?)`).run(version,board,id,name,time,at,at)
  for(const board of [today,'all'])['Wren',1200,'Kite',7000,'Finch',12000].forEach((v,i,a)=>{
    if(i%2)return
    seed(board,'seed-'+i,v,a[i+1])
  })
  const earlier=now-3*86400
  seed('all','seed-swift','Swift',900,earlier)
  const dated=at=>new Date(at*1000).toLocaleDateString('en',{day:'numeric',month:'short',timeZone:'UTC'})
  const game=await visit({env:{PLAY:db},init:()=>{
    // No share sheet on this machine: the fallbacks must appear.
    delete Navigator.prototype.share
    delete Navigator.prototype.canShare
    window.opened=[]
    window.open=(url,...rest)=>{window.opened.push([url,...rest]);return null}
  }})
  const {page,calls,peek,warp,rest,through,leave,run,shot,hud,shows,card}=game
  const key=k=>page.keyboard.press(k)

  // On the summit the first ring is lit, with one line of help and no clock.
  assert.deepEqual((await peek()).position.map(Math.round),[start.x,start.y,start.z])
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await hud('.hint').waitFor()
  assert.match(await hud('.hint').textContent(),/\w/)
  assert(await hud('.watch').isHidden(),'Clock shown in free roam')
  // Under it, the all-time record from the board's first read.
  await page.locator('.ink-today').waitFor()
  assert.deepEqual(await page.locator('.ink-today span, .ink-today b').allTextContents(),['Record','0:09.00','Swift'])
  await shot('spawn')
  assert.equal(posts(calls,'/race/start').length,0)
  await page.locator('dialog [data-do="board"]').waitFor({state:'attached'})

  // Hopping on the roof starts nothing. Leaving it starts the clock: no key,
  // no countdown.
  await page.keyboard.press('Space')
  await rest(1.2)
  assert.equal((await peek()).race,'ready')
  await leave()
  await rest(.1)
  assert.deepEqual([(await peek()).race,(await peek()).mark],['run',0])
  await hud('.watch').waitFor()
  await shows('.total',new RegExp('^0 / '+rings.length+'$'))
  assert(await hud('.hint').isHidden())
  await rest(.5)
  await page.waitForFunction(()=>document.querySelector('.ink-route time').textContent!=='0:00.00')
  // Nothing about the run is sent while it is flown.
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  assert(await page.locator('.ink-today').isHidden(),'The record shown during a run')
  await shot('started')
  await rest(.9)
  await through(0)
  assert.equal((await peek()).mark,1)
  // A first run has no best to compare with: one clock only.
  assert(await hud('.split').isHidden(),'Split shown without a best run')
  await through(1)
  assert.equal((await peek()).mark,2)

  // Fly past the next ring outside its rim: the miss is called at once.
  // A sphere counts from any side, so there is no miss to call.
  const [x,ry,z,r,kind]=rings[2],[nx,nz]=facing(2),wide=r+12
  if(kind==='ring'){
    await warp([x-nx*20-nz*wide,ry,z-nz*20+nx*wide],[nx*3,0,nz*3])
    await warp([x+nx*6-nz*wide,ry,z+nz*6+nx*wide],[nx*3,0,nz*3])
    await shows('.note',/^Missed: turn back$/)
  }
  assert.equal((await peek()).mark,2)
  // The arrow at the edge gives the way back and the distance.
  const y=150
  await warp([x+70,y,z+60],[0,0,10])
  await hud('.tip').waitFor()
  await shows('.range',/^\d+ m$/)
  assert.equal((await peek()).mark,2)
  await shot('arrow')
  await through(2)
  assert.equal((await peek()).mark,3)
  log('Start by the light, splits, a missed checkpoint and the arrow passed')

  // Leave the course, far from the next checkpoint at a point still in the
  // city (the course point farthest from it): free roam returns and the route fades.
  const next=rings[3],gone=rings.reduce((a,b)=>Math.hypot(b[0]-next[0],b[2]-next[2])>Math.hypot(a[0]-next[0],a[2]-next[2])?b:a)
  await warp([gone[0],y,gone[2]])
  await rest(1)
  assert.equal((await peek()).race,'run')
  await rest(2.6)
  assert.equal((await peek()).race,'left')
  await page.waitForFunction(()=>document.querySelector('.ink-route .note').textContent==='Free roam')
  await rest(2.7)
  assert.equal((await peek()).race,'idle')
  await hud('.watch').waitFor({state:'hidden'})
  log('Leaving the course returned to free roam')

  // R puts the player back on the summit, facing the start. Then a whole run.
  await key('r')
  await page.waitForFunction(y=>Math.round(study.draw({steps:0,blind:true}).position[1])===y,start.y)
  await run()
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  await page.waitForFunction(()=>document.querySelector('dialog').open)
  assert.equal(await card('h2').first().textContent(),'Finish')
  const clock=await card('.clock time').textContent()
  assert.match(clock,/^\d:[0-5]\d\.\d\d$/)
  assert.equal(await card('.versus').textContent(),'First finish')
  assert.equal(await card('.legs li').count(),legs.length)
  assert.equal(await card('.ticks i').count(),rings.length)
  assert.equal(await card('.legs li').last().locator('.time').textContent(),clock)
  // The all-time board straight away, with no tabs and this run where it would stand.
  await card('.ranks li.would').waitFor()
  const suggested=await card('#race-name').inputValue()
  assert.match(suggested,/^[A-Z][a-z]+[A-Z][a-z]+$/)
  assert.deepEqual(await card('.ranks .name').allTextContents(),['Swift','Wren',suggested,'Kite','Finch'])
  assert.equal(await card('.ranks li.would .time').textContent(),clock)
  assert.equal(await card('.say').textContent(),'Would be #3 all time')
  assert.equal(await card('.tabs').count(),0)
  assert.equal(await card('.ranks').getAttribute('role'),'region')
  // A name is suggested, and nothing has been sent about this player.
  assert.equal(posts(calls,'/race/submit').length,0)
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE run!='seed'").get().n,0)
  await shot('card')

  // Typing: only the allowed characters stay, bad names are turned away.
  const field=card('#race-name')
  await field.fill('')
  await field.pressSequentially('<b>Zoë</b>!')
  assert.equal(await field.inputValue(),'bZoeb')
  await field.fill('ab')
  await field.press('Enter')
  await card('.say.bad').waitFor()
  assert.match(await card('.say').textContent(),/at least 3/)
  await field.fill('www site')
  await field.press('Enter')
  assert.match(await card('.say').textContent(),/No links/)
  assert.equal(posts(calls,'/race/submit').length,0)
  // A word from the list is refused as it is typed, and nothing is sent.
  const turn=t=>t.replace(/[a-z]/gi,c=>{const a=c<'a'?65:97;return String.fromCharCode((c.charCodeAt(0)-a+13)%26+a)})
  await field.fill(turn('Ovt Fuvg'))
  await field.press('Enter')
  assert.equal(await card('.say').textContent(),'Pick another name.')
  assert.equal(posts(calls,'/race/submit').length,0)
  // A name only the board refuses keeps the run, to send under another name.
  sql.prepare("INSERT INTO race_bans (entry) VALUES ('mallory')").run()
  await field.fill('Mallory')
  await field.press('Enter')
  for(let i=0;i<100&&!(posts(calls,'/race/submit').length===1&&!/busy/.test(await card('.entry').getAttribute('class')));i++)
    await page.waitForTimeout(100)
  assert.equal(await card('.say').textContent(),'Pick another name.')
  assert.match(await card('.say').getAttribute('class'),/bad/)
  assert(await card('.entry').isVisible())
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE run!='seed'").get().n,0)
  // Keys typed into the field do not reach the game.
  await field.fill('')
  await field.pressSequentially('Rook <i>')
  assert.equal(await field.inputValue(),'Rook i')
  await field.fill('Rook One')
  assert(await page.evaluate(()=>document.querySelector('dialog').open),'A typed key closed the card')
  assert.equal(await card('.ranks li.would .name').textContent(),'Rook One')
  await field.press('Enter')
  await card('.say.rank').waitFor()
  assert.equal(await card('.say').textContent(),'#3 all time')
  assert(await card('.entry').isHidden())
  const sent=posts(calls,'/race/submit').slice(1)
  assert.equal(sent.length,1)
  assert.deepEqual(Object.keys(sent[0].body).sort(),['id','input','name','route','splits','token','v'])
  // The ticket is asked for on Submit, once, and the refused name's run is the same run.
  assert.equal(posts(calls,'/race/start').length,1)
  assert.deepEqual(posts(calls,'/race/submit')[0].body,{...sent[0].body,name:'Mallory'})
  assert.equal(sent[0].body.splits.length,rings.length)
  const mine=sql.prepare("SELECT * FROM race_times WHERE name='Rook One' ORDER BY board").all()
  assert.deepEqual(mine.map(r=>r.board),[today,'all'])
  assert.notEqual(mine[0].player_id,sent[0].body.id)
  // The board on the card now holds the player's own row, highlighted.
  await card('.ranks li.own:not(.would)').waitFor()
  assert.deepEqual(await card('.ranks .name').allTextContents(),['Swift','Wren','Rook One','Kite','Finch'])
  assert.equal(await card('.ranks li.own .time').textContent(),clock)
  await shot('card-sent')
  log('Results card, name rules and submit passed:',clock)

  // The leaderboard, from the trophy on the card.
  await card('.trophy').click()
  await card('.board li.own').first().waitFor()
  assert.deepEqual(await card('.board .list li').evaluateAll(rows=>rows.map(r=>r.innerText.replace(/\s+/g,' '))),
    ['1 Swift 0:09.00 '+dated(earlier),...['Wren 0:12.00','Rook One '+clock,'Kite 1:10.00','Finch 2:00.00']
      .map((r,i)=>i+2+' '+r+' '+dated(now))])
  assert.match(await card('.board .mine li').innerText(),/^3\s+Rook One/)
  assert.equal(await card('.rename b').textContent(),'Rook One')
  // One board, all time: no tabs, and the list takes the focus.
  assert.equal(await card('.board .tabs').count(),0)
  assert.equal(await card('.list').getAttribute('role'),'region')
  assert(await card('.list').evaluate(e=>e===document.activeElement),'The list should hold the focus')
  await shot('board')
  // Names are text. Markup in a stored name is shown, not run.
  sql.prepare("UPDATE race_times SET name='<img src=x>' WHERE name='Kite'").run()
  await card('.back').click()
  await card('.trophy').click()
  await page.waitForFunction(()=>[...document.querySelectorAll('article.race .board .name')].some(n=>n.textContent==='<img src=x>'))
  assert.equal(await card('.board img').count(),0)
  // Keyboard: the list takes focus and scrolls, Shift+Tab reaches every control.
  await card('.list').focus()
  await page.keyboard.press('Shift+Tab')
  assert(await page.evaluate(()=>document.activeElement.closest('article.race')!==null))
  // Tab closes the board to the results it came from, and opens it again.
  await page.keyboard.press('Tab')
  await card('.results').waitFor()
  await page.keyboard.press('Tab')
  await card('.board').waitFor()
  // Change the name from here.
  await card('.change').click()
  await card('.rename input').fill('Rook Two')
  await page.waitForTimeout(8200)
  await card('.rename input').press('Enter')
  await page.waitForFunction(()=>document.querySelector('article.race .rename b').textContent==='Rook Two')
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='Rook Two'").get().n,2)
  await card('.back').click()
  await card('.results').waitFor()
  log('Leaderboard, own row, text-only names and rename passed')

  // Share: with no share sheet, offer the link, the picture and a post.
  await card('.share').click()
  await card('.sheet').waitFor()
  await card('.copy').click()
  await page.waitForFunction(()=>/copied/i.test(document.querySelector('article.race .say').textContent))
  const copied=await page.evaluate(()=>navigator.clipboard.readText())
  assert.match(copied,new RegExp('^I ran the Summit Run in '+clock.replace('.','\\.')+' in swing city\\. Can you beat it\\? https://swing\\.earthtojake\\.com/$'))
  const [download]=await Promise.all([page.waitForEvent('download'),card('.save').click()])
  assert.match(download.suggestedFilename(),/^summit-run-\d-[0-5]\d-\d\d\.jpg$/)
  await download.saveAs(join(shots,'share-card.jpg'))
  const {default:sharp}=await import('sharp')
  const picture=await sharp(join(shots,'share-card.jpg')).metadata()
  assert.deepEqual([picture.width,picture.height,picture.format],[1200,630,'jpeg'])
  await card('.post').click()
  const [[posted]]=await page.evaluate(()=>window.opened)
  const intent=new URL(posted)
  assert.equal(intent.origin+intent.pathname,'https://x.com/intent/post')
  assert.equal(intent.searchParams.get('url'),'https://swing.earthtojake.com/')
  assert.match(intent.searchParams.get('text'),/^I ran the Summit Run in \d:[0-5]\d\.\d\d in swing city\. Can you beat it\?$/)
  await shot('share-sheet')
  log('Share fallbacks passed: copy link, save image, post')

  // Retry from the card. The second finish is prefilled and sent in one press.
  await card('[data-do="reset"]').click()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal(Math.round((await peek()).position[1]),start.y)
  await run(1.8)
  const second=await card('.clock time').textContent()
  assert(second<clock,'The second run should be faster: '+second+' after '+clock)
  assert.equal(await card('h2').first().textContent(),'New best')
  assert.match(await card('.versus').textContent(),/^−\d+\.\d\d on your best$/)
  assert.equal(await card('.legs li .ahead').count(),legs.length)
  assert.equal(await card('#race-name').inputValue(),'Rook Two')
  await card('.send').click()
  await card('.say.rank').waitFor()
  assert.equal(posts(calls,'/race/submit').length,3)
  assert.equal(posts(calls,'/race/submit')[2].body.id,sent[0].body.id)
  assert.deepEqual(sql.prepare("SELECT board,time_cs FROM race_times WHERE name='Rook Two' ORDER BY board").all()
    .map(r=>r.time_cs),Array(2).fill(posts(calls,'/race/submit')[2].body.splits.at(-1)))
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times").get().n,9)
  log('Second finish prefilled, sent once and replaced the entry:',second)

  // A slower run still offers the name and Submit; the board keeps the best.
  // R retries from the card.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(2.2)
  assert(await card('.entry').isVisible(),'A slower run hid the name entry')
  assert.equal(await card('#race-name').inputValue(),'Rook Two')
  assert.match(await card('.versus').textContent(),/^Best  \d:[0-5]\d\.\d\d$/)
  await page.waitForFunction(()=>/^Your best stays #3 all time$/.test(document.querySelector('article.race .say').textContent))
  assert.equal(await card('.ranks li.would').count(),0)
  // Free roam closes the card and clears the clock.
  await card('[data-do="resume"]').click()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal((await peek()).race,'idle')
  assert(await hud('.watch').isHidden())
  // The pause menu leads with the Leaderboard across the full width, above Restart.
  await key('Escape')
  await page.locator('dialog[open]').waitFor()
  const race=page.locator('dialog .options [data-do="reset"]'),leaders=page.locator('dialog [data-do="board"]')
  const [a,b,all]=[await race.boundingBox(),await leaders.boundingBox(),await page.locator('dialog .options').boundingBox()]
  assert(a&&b&&b.y<a.y&&Math.abs(b.width-all.width)<2,'The Leaderboard should lead the menu at full width')
  await shot('menu')
  await leaders.click()
  await card('.board li.own').first().waitFor()
  await card('.back').click()
  await race.waitFor()
  await race.click()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  assert.equal(Math.round((await peek()).position[1]),start.y)
  await game.done()
  log('Slower run, free roam and the pause menu passed')
}

// The board out of reach when the page loads and when a run ends, as during
// a server restart. The name entry and Submit stay, Submit says it could not
// reach the board and tries again, and the run goes on the board once the
// board is back: on a press, by itself, and with a ticket from before the
// restart. Restart from the card keeps an unsent run for later.
async function outage(){
  const env={PLAY:database().db,down:true}
  const game=await visit({env})
  const {page,run,card,calls,shot,peek}=game
  const key=k=>page.keyboard.press(k)
  const says=pattern=>page.waitForFunction(source=>new RegExp(source).test(document.querySelector('article.race .say').textContent),pattern.source)
  const leaders=page.locator('dialog [data-do="board"]')
  // The first read failed: the menu still offers the board, and opening the
  // menu looks again.
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await page.waitForFunction(()=>document.querySelector('dialog [data-do="board"]').hidden===false)
  env.down=false
  await key('Escape')
  await page.locator('dialog[open]').waitFor()
  assert(await leaders.isVisible())
  for(let i=0;i<100&&!calls.some(c=>c.path==='/race/board'&&c.status===200);i++)await page.waitForTimeout(100)
  assert.equal(calls.filter(c=>c.path==='/race/board'&&c.status===200).length,1)
  await key('Escape')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  env.down=true

  // 1. Finished while the board is down: the name field and Submit.
  await run()
  await card('#race-name').waitFor()
  assert(await card('.entry').isVisible(),'The name entry is hidden while the board is down')
  await card('.standings .reload').waitFor()
  assert.equal(await card('.standings .state').textContent(),'Can’t reach the leaderboard right now. Try again')
  await card('#race-name').fill('Comeback')
  await card('.send').click()
  await says(/^Couldn’t reach the leaderboard\. Try again/)
  assert.equal(await card('.send span').textContent(),'Try again')
  assert(await card('.entry').isVisible())
  await shot('outage-card')
  // The server is back, restarted with an empty board. Try again: on the board.
  env.PLAY=database().db
  env.down=false
  await card('.send').click()
  await card('.say.rank').waitFor()
  assert.equal(await card('.say').textContent(),'#1 all time')
  await card('.ranks li.own:not(.would)').waitFor()
  assert.deepEqual(await card('.ranks .name').allTextContents(),['Comeback'])
  assert(await card('.entry').isHidden())
  await shot('outage-sent')
  log('Board down at the finish: name kept, Try again, then on the board')

  // 2. Down again: a run the player asked to send goes by itself when the board is back.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  env.down=true
  await run(1.8)
  assert.equal(await card('#race-name').inputValue(),'Comeback')
  await card('.send').click()
  await says(/^Couldn’t reach the leaderboard/)
  env.down=false
  await page.waitForFunction(()=>document.querySelector('article.race .say.rank'),null,{timeout:40000})
  assert.equal(await card('.say').textContent(),'#1 all time')
  log('Board back: the waiting run went by itself')

  // 3. The ticket arrives, the submit does not, and the server restarts with
  // a new key: the old ticket is refused and a new one taken.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(1.7)
  env.down=path=>path==='/race/submit'
  await card('.send').click()
  await says(/^Couldn’t reach the leaderboard/)
  env.PLAY=database().db
  env.down=false
  await card('.send').click()
  await card('.say.rank').waitFor()
  const sends=calls.filter(c=>c.path==='/race/submit').slice(-2)
  assert.deepEqual(sends.map(c=>c.status),[400,200])
  assert.notEqual(sends[0].body.token,sends[1].body.token)
  log('A ticket from before a restart is replaced')

  // 4. Restart from the card: a clean race on the summit, and the unsent run
  // is offered from the board.
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(1.6)
  const kept=await card('.clock time').textContent()
  await key('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal((await peek()).mark,0)
  assert(await page.locator('.ink-route .watch').isHidden(),'The clock stayed after Restart')
  await key('Escape')
  await leaders.click()
  await card('.unsent').waitFor()
  assert.equal(await card('.unsent span').textContent(),'Your '+kept+' isn’t on the board yet.')
  await shot('outage-unsent')
  await card('.offer').click()
  await card('.results').waitFor()
  assert.equal(await card('.clock time').textContent(),kept)
  // The card ignores presses in its first moments, so keys held from a run do nothing.
  await page.waitForTimeout(600)
  await card('.send').click()
  await card('.say.rank').waitFor()
  assert.equal(await card('.ranks li.own .time').textContent(),kept)
  await game.done()
  log('Restart keeps an unsent run; sent later from the board')
}

// With no database the race, the card and local bests all work, and the
// leaderboard is simply not there.
async function local(){
  const game=await visit({init:()=>{
    // A phone's share sheet takes the picture directly.
    window.sharedWith=[]
    Navigator.prototype.canShare=data=>!!data.files?.length
    Navigator.prototype.share=async data=>{window.sharedWith.push({text:data.text,url:data.url,
      file:data.files[0].name,type:data.files[0].type,size:data.files[0].size})}
  }})
  const {page,calls,run,shot,card,through,rest}=game
  assert(await page.locator('dialog [data-do="board"]').isHidden())
  await run()
  assert.deepEqual(calls.map(c=>[c.method,c.path,c.status]),[['GET','/race/board',204]])
  for(const q of ['.entry','.standings','.trophy'])assert(await card(q).isHidden(),q+' shown without a database')
  assert.equal(await page.locator('.ink-today').count(),0)
  assert.equal(await card('.versus').textContent(),'First finish')
  await shot('card-local')
  await card('.share').click()
  await page.waitForFunction(()=>window.sharedWith.length)
  const [shared]=await page.evaluate(()=>window.sharedWith)
  assert.match(shared.file,/^summit-run-\d-[0-5]\d-\d\d\.jpg$/)
  assert.equal(shared.type,'image/jpeg')
  assert(shared.size>20000,'The share picture is empty')
  assert.equal(shared.url,'https://swing.earthtojake.com/')
  assert(await card('.sheet').isHidden())
  await page.keyboard.press('r')
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await run(2.2)
  assert.match(await card('.versus').textContent(),/^Best  \d:[0-5]\d\.\d\d$/)
  assert.equal(await card('.legs .behind').count(),legs.length)
  assert.equal(calls.length,1)
  assert(await page.evaluate(v=>!!localStorage.getItem('rook-race-'+v)&&!localStorage.getItem('swing-racer'),version))
  await game.done()
  log('No database: local bests, share sheet with the picture, no leaderboard')
}

// Touch, upright and on its side: everything on the screen and big enough.
async function touch(){
  const {db}=database()
  const game=await visit({env:{PLAY:db},touch:true,size:[390,844]})
  const {page,run,shot,card,hud,inView,through,peek}=game
  await page.locator('.ink-controls.touch').waitFor()
  const chip=page.locator('.race-chip')
  const pause=await inView(page.locator('.play .pause'),'Pause'),flag=await inView(chip,'Race button')
  assert(flag.width>=44&&flag.height>=44&&flag.x+flag.width<=pause.x,'Race button should sit beside pause')
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await game.leave()
  await hud('.watch').waitFor()
  await inView(hud('.watch'),'Clock')
  await shot('touch-portrait-hud')
  // The race button doubles as retry.
  await chip.tap()
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  assert.equal(Math.round((await peek()).position[1]),start.y)
  await run()
  for(const q of ['.results header','.clock','.entry','.send','#race-name','footer','.legs','.standings'])await inView(card(q),'Portrait '+q)
  // The whole card fits: neither the page nor the dialog scrolls, only the list.
  assert(await page.evaluate(()=>{
    const d=document.querySelector('dialog'),s=document.scrollingElement
    return d.scrollHeight<=d.clientHeight+1&&s.scrollHeight<=innerHeight+1
  }),'The results card does not fit a phone held upright')
  // An empty board: this run would be the first.
  await card('.ranks li.would').waitFor()
  assert.equal(await card('.say').textContent(),'Would be #1 all time')
  // A field under sixteen pixels makes a phone zoom the page on focus.
  assert(await card('#race-name').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=16)
  for(const q of ['.send','.again','.share','.roam'])assert((await card(q).boundingBox()).height>=44,q+' is too small to tap')
  await shot('touch-portrait-card')
  // The card does not move when the field takes focus.
  const before=await card('.results header').boundingBox()
  await card('#race-name').tap()
  await card('#race-name').fill('Thumbs')
  assert.deepEqual(await card('.results header').boundingBox(),before)
  await card('.send').tap()
  await card('.say.rank').waitFor()
  assert.equal(await card('.say').textContent(),'#1 all time')
  await card('.trophy').tap()
  await card('.board li.own').first().waitFor()
  for(const q of ['.board header','.list','.mine','.rename'])await inView(card(q),'Portrait board '+q)
  await shot('touch-portrait-board')
  await page.setViewportSize({width:844,height:390})
  await inView(card('.board header'),'Landscape board header')
  await shot('touch-landscape-board')
  await card('.back').tap()
  for(const q of ['.results header','.clock','footer','.standings','.ranks li.own'])await inView(card(q),'Landscape '+q)
  assert(await page.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollHeight<=d.clientHeight+1}),
    'The results card does not fit a phone on its side')
  await shot('touch-landscape-card')
  await card('.roam').tap()
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await inView(chip,'Landscape race button')
  // Back on the summit, the line under the start reads the new record.
  await chip.tap()
  await page.waitForFunction(()=>study.draw({steps:0,blind:true}).race==='ready')
  await page.locator('.ink-today').waitFor()
  const best=await page.locator('.ink-today span, .ink-today b').allTextContents()
  assert.equal(best[0],'Record')
  assert.match(best[1],/^\d:[0-5]\d\.\d\d$/)
  assert.equal(best[2],'Thumbs')
  await inView(page.locator('.ink-today'),'The record')
  await shot('touch-landscape-summit')
  await game.done()
  log('Touch in both orientations passed')
}

// A standard gamepad: the letter wheel, submit and the board.
async function gamepad(){
  const {db,sql}=database()
  const game=await visit({env:{PLAY:db},init:()=>{
    const pad={index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
    navigator.getGamepads=()=>[pad]
    Document.prototype.hasFocus=()=>true
    window.press=async i=>{
      const frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      pad.buttons[i]={pressed:true,value:1}
      await frame()
      pad.buttons[i]={pressed:false,value:0}
      await frame()
    }
    window.plug=()=>window.dispatchEvent(Object.assign(new Event('gamepadconnected'),{gamepad:pad}))
  }})
  const {page,run,shot,card,calls}=game
  const A=0,UP=12,DOWN=13,LEFT=14,RIGHT=15,B=1
  const press=(...buttons)=>page.evaluate(async list=>{for(const b of list)await window.press(b)},buttons)
  await page.evaluate(()=>window.plug())
  await press(RIGHT)
  await page.locator('.ink-controls.controller').waitFor()
  await run()
  await page.waitForTimeout(600)
  // Focus starts on Submit. Left reaches the field, and the wheel spells a name.
  assert(await card('.send').evaluate(e=>e===document.activeElement),'Submit should hold the focus')
  await press(LEFT)
  assert(await card('#race-name').evaluate(e=>e===document.activeElement))
  await card('#race-name').evaluate(e=>{e.value='AAA'})
  await press(UP,RIGHT,DOWN,RIGHT,UP,UP)
  assert.equal(await card('#race-name').inputValue(),'B-C')
  await shot('gamepad-card')
  await press(A)
  assert(await card('.send').evaluate(e=>e===document.activeElement))
  await press(A)
  await card('.say.rank').waitFor()
  assert.equal(posts(calls,'/race/submit')[0].body.name,'B-C')
  assert.equal(posts(calls,'/race/submit')[0].body.input,'gamepad')
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='B-C' AND input_type='gamepad'").get().n,2)
  // Up to the trophy, into the board, where the list holds the focus, and back out with B.
  for(let i=0;i<8&&!await card('.trophy').evaluate(e=>e===document.activeElement);i++)await press(UP)
  await press(A)
  await card('.board li.own').first().waitFor()
  assert.equal(await card('.list').evaluate(e=>e===document.activeElement),true)
  await press(B)
  await page.waitForFunction(()=>!document.querySelector('dialog').open)
  await game.done()
  log('Gamepad letter wheel, submit and board passed')
}

// Nothing is sent until the player presses Submit, and the first Submit
// puts the run on the board.
async function quiet(){
  const {db,sql}=database()
  const game=await visit({env:{PLAY:db}})
  const {page,run,card,calls}=game
  await run()
  assert.equal(calls.filter(c=>c.method==='POST').length,0)
  await card('#race-name').fill('Private')
  await card('.send').click()
  await card('.say.rank').waitFor()
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/race/start','/race/submit'])
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM race_times WHERE name='Private'").get().n,2)
  assert.equal(calls.filter(c=>c.path==='/play').length,0)
  await game.done()
  log('Nothing sent before Submit, then the run is')
}

const all={desktop,outage,local,touch,gamepad,quiet}
try{
  for(const name of only?only.split(','):Object.keys(all))await all[name]()
  log('Race checks passed')
}catch(error){
  console.error(error)
  if(current){
    console.error('Page errors:',current.errors)
    console.error('Requests:',current.calls.map(c=>c.method+' '+c.path+' '+c.status).join(', '))
    await current.page.screenshot({path:join(shots,'failure.png')}).catch(()=>{})
  }
  process.exitCode=1
}finally{
  await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,10000))])
}
process.exit()
