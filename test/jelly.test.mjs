// Jelly Games' card (src/jelly/): when it comes up and when it does not,
// that it comes once on a device, and that a build without JELLY=on has
// nothing of it.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {due,jelly,returning,ENOUGH,FIRST,LATE} from '../src/jelly/index.js'
import {card,words,JELLY,CAST} from '../src/jelly/card.js'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const noon=Date.UTC(2026,11,22,12)
// The play counts' ID of a browser that first moved so long ago (game/stats.js).
const moved=(ago,now=noon)=>JSON.stringify({id:'0b9f6f1e-8a55-4a3b-9c57-2f5f1f3f7a11',expires:now-ago+90*864e5})

test('arriving: only someone who has played on an earlier visit, before their first move',()=>{
  assert.equal(due({returning:true,arriving:true}),true)
  // A first visit is never greeted, and once play has begun no one is.
  assert.equal(due({returning:false,arriving:true}),false)
  assert.equal(due({returning:false,arriving:true,played:ENOUGH*10}),false)
  assert.equal(due({returning:true,arriving:false}),false)
  assert.equal(due({returning:true,arriving:false,played:600}),false,'In play')
  assert.equal(due({}),false)
})

test('paused: someone of an earlier visit, or after a minute of this one',()=>{
  assert.equal(ENOUGH,60)
  assert.equal(due({menu:true,returning:true}),true)
  assert.equal(due({menu:true,played:ENOUGH}),true)
  // A first visit that has not played, or hardly.
  assert.equal(due({menu:true}),false)
  assert.equal(due({menu:true,played:ENOUGH-1}),false)
})

test('never over a run, in a frame or out of sight',()=>{
  for(const moment of [{menu:true,returning:true,played:600},{arriving:true,returning:true}])
    for(const not of ['run','framed','hidden'])assert.equal(due({...moment,[not]:true}),false,not)
})

test('an earlier visit: a browser that first moved half an hour ago or more',()=>{
  const ago=time=>returning(()=>moved(time),noon)
  assert.equal(FIRST,30*60e3)
  assert.equal(ago(FIRST),true)
  assert.equal(ago(40*864e5),true)
  // A reload or a change of city in a first visit, and a move made just now.
  assert.equal(ago(FIRST-1),false)
  assert.equal(ago(0),false)
  // An ID past its ninety days, none, one that cannot be read, or no storage.
  assert.equal(ago(90*864e5),false)
  for(const text of [null,'','{broken','{"id":"x"}'])assert.equal(returning(()=>text,noon),false,text)
  assert.equal(returning(()=>{throw Error('refused')},noon),false)
})

// The game as the card's rules see it: its facts, a page to press keys on,
// this browser's storage and a clock, with the card's download in hand. The
// player has been here before, unless it is `first` a visit.
function game(facts,{first=false,store=new Map(first?[]:[['swing-browser',moved(864e5)]]),slow=false,storage}={}){
  const page=new EventTarget(),shown=[],downloads=[]
  let time=noon
  const g={page,shown,downloads,store,facts,
    get kept(){return store.has('swing-jelly')},
    // Lets what is waiting run.
    rest:()=>new Promise(go=>setImmediate(go)),
    pass(ms){time+=ms},
    press:type=>page.dispatchEvent(new Event(type)),
    storage:storage??(()=>({getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)}))}
  g.rules=jelly({facts:()=>g.facts,show:it=>shown.push(it),storage:g.storage,page,now:()=>time,
    load:()=>new Promise((arrive,fail)=>{
      downloads.push({arrive:()=>arrive('card'),fail:()=>fail(Error('offline'))})
      if(!slow)arrive('card')
    })})
  return g
}
const arriving={arriving:true},paused={menu:true},playing={}

test('a returning player is greeted once the loading screen has gone, and never again on the device',async()=>{
  const g=game(arriving)
  let gone
  g.rules.arrive(new Promise(go=>{gone=go}))
  await g.rest()
  assert.equal(g.downloads.length,1,'It comes while the loading screen fades')
  assert.deepEqual(g.shown,[],'Over the loading screen')
  gone()
  await g.rest()
  assert.deepEqual(g.shown,['card'])
  assert.equal(g.store.get('swing-jelly'),'shown')
  // Not at a pause of this visit, nor on any later one, and nothing is fetched.
  g.facts=paused
  g.rules.sync(true)
  await g.rest()
  assert.equal(g.shown.length,1)
  const next=game(arriving,{store:g.store})
  next.rules.arrive()
  next.facts=paused
  next.rules.sync(true)
  await next.rest()
  assert.deepEqual([next.shown.length,next.downloads.length],[0,0])
})

test('it is kept as shown before it shows, however it is answered',async()=>{
  const g=game(paused)
  let kept
  const rules=jelly({facts:()=>g.facts,show:()=>{kept=g.store.get('swing-jelly')},storage:g.storage,page:g.page,now:()=>noon,load:async()=>'card'})
  rules.sync(true)
  await g.rest()
  assert.equal(kept,'shown')
})

test('nothing is fetched for anyone it is not for',async()=>{
  for(const [first,facts] of [[true,arriving],[true,paused],[true,{...paused,played:ENOUGH-1}],
    [false,{...paused,run:true}],[false,{...arriving,framed:true}],[false,playing]]){
    const g=game(facts,{first})
    g.rules.arrive()
    g.rules.sync(true)
    await g.rest()
    assert.deepEqual([g.downloads.length,g.shown.length,g.kept],[0,0,false],JSON.stringify([first,facts]))
  }
  // A first visit, once it has been played for a minute.
  const g=game({...paused,played:ENOUGH},{first:true})
  g.rules.sync(true)
  await g.rest()
  assert.equal(g.shown.length,1)
})

test('a player who is off at once is left to play: it waits for a pause',async()=>{
  for(const type of ['keydown','pointerdown','focusin']){
    const g=game(arriving)
    let gone
    g.rules.arrive(new Promise(go=>{gone=go}))
    await g.rest()
    g.press(type)
    gone()
    await g.rest()
    assert.deepEqual([g.shown.length,g.kept],[0,false],type)
    // Then a pause, with the card here already.
    g.facts=paused
    g.rules.sync(true)
    await g.rest()
    assert.deepEqual([g.shown.length,g.downloads.length],[1,1],type)
  }
  // A move without a press, as a gamepad's stick is.
  const g=game(arriving,{slow:true})
  g.rules.arrive()
  await g.rest()
  g.facts=playing
  g.downloads[0].arrive()
  await g.rest()
  assert.equal(g.shown.length,0)
})

test('a pause that is for something else is let be, and the next one asked',async()=>{
  // The leaderboard or the map opened from play: a pause, but not the menu.
  const g=game(paused,{slow:true})
  g.rules.sync(true)
  g.facts=playing
  await g.rest()
  assert.equal(g.downloads.length,0,'Fetched for a page of the menu')
  // The menu itself, left or used before the card is here.
  g.rules.sync(false)
  g.facts=paused
  g.rules.sync(true)
  await g.rest()
  g.press('pointerdown')
  g.downloads[0].arrive()
  await g.rest()
  assert.equal(g.shown.length,0)
  // A change within a pause, such as the sound turned off, is no new pause.
  g.rules.sync(true)
  await g.rest()
  assert.equal(g.shown.length,0)
  g.rules.sync(false)
  g.rules.sync(true)
  await g.rest()
  assert.equal(g.shown.length,1)
})

test('a card too long on its way is not put over a menu being read',async()=>{
  const g=game(paused,{slow:true})
  g.rules.sync(true)
  await g.rest()
  g.pass(LATE)
  g.downloads[0].arrive()
  await g.rest()
  assert.deepEqual([g.shown.length,g.kept],[0,false])
  g.rules.sync(false)
  g.rules.sync(true)
  await g.rest()
  assert.deepEqual([g.shown.length,g.downloads.length],[1,1])
})

test('a download that fails is asked for again at the next pause',async()=>{
  const g=game(paused,{slow:true})
  g.rules.sync(true)
  await g.rest()
  g.downloads[0].fail()
  await g.rest()
  assert.deepEqual([g.shown.length,g.kept],[0,false])
  g.rules.sync(false)
  g.rules.sync(true)
  await g.rest()
  g.downloads[1].arrive()
  await g.rest()
  assert.equal(g.shown.length,1)
})

test('shown in another tab meanwhile, it does not come up in this one',async()=>{
  const g=game(paused,{slow:true})
  g.rules.sync(true)
  await g.rest()
  g.store.set('swing-jelly','shown')
  g.downloads[0].arrive()
  await g.rest()
  assert.equal(g.shown.length,0)
})

test('where the browser keeps nothing it would come back on every visit: it stays away',async()=>{
  const refused=()=>{throw Error('refused')}
  const unread=game(paused,{storage:refused})
  unread.rules.sync(true)
  await unread.rest()
  assert.deepEqual([unread.shown.length,unread.downloads.length],[0,0])
  const unwritten=game({...paused,played:ENOUGH},{storage:()=>({getItem:()=>null,setItem:refused})})
  unwritten.rules.sync(true)
  await unwritten.rest()
  assert.equal(unwritten.shown.length,0)
})

test('the card: its name, one line, the way to the site in a tab of its own, and a way out',()=>{
  const html=card()
  assert.match(JELLY,/^https:\/\/[\w.-]+\/$/)
  assert.equal(html.match(/<a\b/g).length,1)
  assert(html.includes('<a class="go" href="'+JELLY+'" target="_blank" rel="noopener" aria-label="Play Jelly Games, opens in a new tab" data-pad><span>Play Jelly Games</span>'))
  assert.match(html,/<button type="button" class="no"><span>No thanks<\/span><kbd>Esc<\/kbd><\/button>/)
  assert.match(html,/<h2 id="jelly-title"><svg class="wordmark" role="img" aria-label="Jelly Games"/)
  assert.equal(html.match(/<p\b/g).length,1)
  assert(html.includes('<p id="jelly-line">'+words.line+'</p>'))
  assert(!Object.values(words).join().includes('!'))
  // Each character has its square of the picture, and none is read out.
  assert.equal(html.match(/<i style="--i:\d">/g).length,CAST.length)
  assert.match(html,/<span class="cast" aria-hidden="true">/)
  // The address is in one place, and not on the card as text.
  assert.equal(html.split(JELLY).length,2)
  assert.doesNotMatch(html.replace(/<[^>]+>/g,''),/\.(tv|com)/)
  for(const file of ['index.js','panel.js','panel.css'])assert(!read('src/jelly/'+file).includes('//jelly'),file)
})

test('its picture is one WebP, a square to a character, and the card is light',()=>{
  const bytes=readFileSync(new URL('../src/jelly/cast.webp',import.meta.url))
  assert.equal(bytes.toString('latin1',0,4)+bytes.toString('latin1',8,12),'RIFFWEBP')
  // An extended WebP's canvas: 24 bits each, one less than its size.
  assert.equal(bytes.toString('latin1',12,16),'VP8X')
  const width=bytes.readUIntLE(24,3)+1,height=bytes.readUIntLE(27,3)+1
  assert.equal(width,height*CAST.length)
  const css=read('src/jelly/panel.css')
  assert.match(css,new RegExp('/ '+CAST.length*100+'% 100%;'))
  assert(css.includes('calc(var(--i)*'+100/(CAST.length-1)+'%)'))
  const total=bytes.length+['card.js','panel.js','panel.css'].reduce((sum,f)=>sum+read('src/jelly/'+f).length,0)
  assert(total<60*1024,'The card is '+total+' bytes')
})

test('it is built in only with JELLY=on, and even then loads nothing before play',()=>{
  const config=read('vite.config.js')
  assert.match(config,/__JELLY__:process\.env\.JELLY==='on'/)
  // Every line of the game's that knows of it is behind the switch, but for
  // two names a build without it drops.
  const main=read('src/main.js').replace(/^\s*\/\/.*\n/gm,'')
  const from=main.indexOf('  if(__JELLY__&&!proof){'),rest=main.slice(0,from)+main.slice(main.indexOf('\n  }\n',from))
  assert.deepEqual(rest.split('\n').filter(line=>/\bjelly\b/.test(line)&&!line.includes('__JELLY__')),
    ['  let jelly=null,played=0'])
  // Fetched as the radio is, once play has begun, and the card itself later still.
  assert.deepEqual(main.match(/import\('\.\/jelly\/[^']+'\)/g),["import('./jelly/index.js')"])
  assert(main.indexOf("import('./jelly/index.js')")>main.indexOf('requestAnimationFrame(paint)'))
  assert.doesNotMatch(main,/^import .*jelly/m)
  const rules=read('src/jelly/index.js')
  assert.deepEqual(rules.match(/^import .*$/gm),["import { player } from '../game/signup.js'"])
  assert.match(rules,/load = \(\) => import\('\.\/panel\.js'\)/)
})
