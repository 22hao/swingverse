// Going somewhere from the big map: only in free roam, onto a roof or the
// street, never inside a building or in the water, and never so as to
// start a run or touch a run's record; and the ways the map opens.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {free,aim,landing,around,arrived} from '../src/game/routes/travel.js'
import {door} from '../src/game/routes/plot.js'
import {rings,start} from '../src/game/routes/course.js'
import {attempts as tracker} from '../src/game/attempts.js'
import {gamepad} from '../src/game/input/gamepad.js'

globalThis.__SITE__={origin:'https://example.com',title:'swingverse'}
const {world,INSET,TILE}=await import('../src/game/courses/place.js')
const {geometry}=await import('../src/game/motion/geometry.js')
const {createRoutes}=await import('../src/game/routes.js')

test('teleport is offered in free roam and before the clock starts, never in a race',()=>{
  // Free roam after a finish, on the summit with the clock waiting, after
  // a run was given up, and with no course at all.
  assert.equal(free({state:'idle',roaming:true}),true)
  assert.equal(free({state:'ready'}),true)
  assert.equal(free({state:'left'}),true)
  assert.equal(free({state:'idle'}),true)
  // A run's clock counting, its finish, or any course a player made.
  assert.equal(free({state:'run'}),false)
  assert.equal(free({state:'done'}),false)
  for (const state of ['idle','ready','run','left','done'])
    for (const roaming of [false,true]) assert.equal(free({state,roaming,course:true}),false,state)
})

// A small city: one tower and a thin wall on its street, and a river, in the old city's frame.
const tower={x:0,y:30.8,z:0,w:40,h:100,d:40,tag:'building'}
const wall={x:120,y:-14.2,z:0,w:.3,h:10,d:30,tag:'building'}
function city(){
  const ctx={shapes:[tower,wall],crossing:true,borough:true,expanded:true}
  const geo=geometry(ctx,new Vector3())
  const here=world(ctx,{geo,cast:geo.cast})
  const water=(x,z)=>z < -135 && z > -662
  return {...here,wet:water,ground:(x,z)=>here.under(x,800,z)}
}

test('a teleport lands on the roof or the street nearest the spot, never inside or in the water',()=>{
  const here=city()
  // On the tower's roof, at rest on it.
  assert.deepEqual(landing(5,5,here).map(n=>+n.toFixed(2)),[5,80.82,5])
  // On the street beside it.
  assert.deepEqual(landing(60,10,here).map(n=>+n.toFixed(2)),[60,-19.18,10])
  // At the roof's edge, wherever it lands it stands: on the roof, or out on the street.
  for (const x of [19.8,20,20.3]) {
    const [lx,ly,lz]=landing(x,0,here)
    assert(Math.abs(ly-80.82) < .01 && Math.abs(lx) < 20 || Math.abs(ly+19.18) < .01 && Math.abs(lx) > 20.3,x+': '+[lx,ly])
    assert(here.clear(lx,ly,lz),'no room at '+x)
  }
  // On the narrow wall: not a place to stand, so the street beside it.
  const [wx,wy]=landing(120,0,here)
  assert(Math.abs(wy+19.18) < .01 && Math.abs(wx-120) > .4,String([wx,wy]))
  // By the river: on its bank, never in it.
  const bank=landing(60,-140,here)
  assert(bank && !here.wet(bank[0],bank[2]) && Math.abs(bank[1]+19.18) < .01,String(bank))
  // Out in the river there is nowhere near: the map's pin goes to land first.
  assert.equal(landing(60,-400,here),null)
  const pin=aim(60,-400,here)
  assert(pin && !here.wet(...pin) && here.within(...pin,INSET),String(pin))
  assert(landing(...pin,here))
  // Past the city's edges, the pin comes back inside them.
  const edge=aim(1400,0,here)
  assert(here.within(...edge,INSET) && edge[0] < 960,String(edge))
})

test('a teleport passes over what moves, what is wet and where a body has no room',()=>{
  const within=()=>true, clear=()=>true
  const flat={y:0,water:false}
  // A car at the spot: the street beside it.
  const car=(x,z)=>Math.abs(x) < 2 && Math.abs(z) < 1 ? {y:1.4,water:false,moving:true} : flat
  const [x,y,z]=landing(0,0,{ground:car,clear,within})
  assert(Math.abs(x) >= 2.7 || Math.abs(z) >= 1.7,String([x,z]))
  assert.equal(y,.02)
  // A pond reads as water.
  const pond=(x,z)=>Math.hypot(x,z) < 10 ? {y:-1,water:true} : flat
  const dry=landing(0,0,{ground:pond,clear,within})
  assert(Math.hypot(dry[0],dry[2]) >= 10.7)
  // A spot with no room over it: the nearest with room.
  const low=(x,y,z)=>Math.hypot(x,z) > 5
  const roomy=landing(0,0,{ground:()=>flat,clear:low,within})
  assert(Math.hypot(roomy[0],roomy[2]) > 5)
  // Nowhere at all: nothing.
  assert.equal(landing(0,0,{ground:()=>null,clear,within}),null)
  // The search goes out ring by ring, nearest first.
  const steps=[...around(2,6)].map(([x,z])=>+Math.hypot(x,z).toFixed(6))
  assert.deepEqual(steps,[...steps].sort((a,b)=>a-b))
})

test('a streamed city has arrived round a spot when its tiles there are shown or solid',()=>{
  const tile=(i,j,state)=>[i+','+j,{i,j,state}]
  const p={x:TILE*.5,z:TILE*.5}
  assert.equal(arrived(new Map([tile(0,0,'shown'),tile(1,0,'solid'),tile(9,9,'asked')]),p),true)
  assert.equal(arrived(new Map([tile(0,0,'shown'),tile(1,0,'asked')]),p),false)
})

// The city's own race, as the game runs it, and a body for it to watch.
function race(){
  const routes=createRoutes({shapes:[],waterAt:()=>false})
  const motor={position:new Vector3(),velocity:new Vector3(),action:{mode:'air'},cast:(a,b)=>a.distanceTo(b)}
  const sent=[]
  const record=tracker({uuid:()=>crypto.randomUUID(),send:data=>sent.push(data),ids:()=>({session:'s',player:'p'}),
    context:()=>({}),elapsed:()=>routes.elapsed,running:()=>routes.state === 'run'})
  let t=0
  const at=(x,y,z)=>{
    motor.position.set(x,y,z)
    routes.step(t+=1/60,1/60,motor,{})
    for (let news; (news=routes.poll());) record.heard(news)
    record.step(true,1/60)
  }
  const through=([x,y,z,r])=>{at(x-r-6,y-1,z);at(x,y-1,z);at(x+r+6,y-1,z)}
  // What a teleport does to the race (main.js): the restart's reset, then free roam.
  const teleport=(x,y,z)=>{routes.reset();routes.roam();at(x,y,z)}
  return {routes,at,through,teleport,sent}
}

test('a teleport starts no run and records nothing, even onto the start or the course',()=>{
  const r=race()
  // On the summit, the clock waiting.
  r.at(start.x,start.y,start.z)
  assert.equal(r.routes.state,'ready')
  // To the start itself, then off it and through every checkpoint: no run.
  r.teleport(start.x,start.y,start.z)
  r.at(start.x,start.y,start.z)
  r.at(start.x+start.r+4,start.y-10,start.z)
  for (const ring of rings) r.through(ring)
  // To the first checkpoint and through the rest: no run either.
  r.teleport(rings[0][0],rings[0][1],rings[0][2])
  for (const ring of rings.slice(1)) r.through(ring)
  assert.deepEqual([r.routes.state,r.routes.mark,r.routes.roaming,r.routes.finished],['idle',0,true,false])
  assert.deepEqual(r.sent,[])
  // A restart away from the start makes nothing ready; the start does, and the run counts from there.
  r.routes.reset()
  r.at(rings[2][0],rings[2][1],rings[2][2])
  r.at(rings[2][0]+1,rings[2][1],rings[2][2])
  assert.equal(r.routes.state,'idle')
  r.routes.reset()
  r.at(start.x,start.y,start.z)
  r.at(start.x+start.r+4,start.y-10,start.z)
  assert.equal(r.routes.state,'run')
})

test('the map opens from play, the pause menu, its key, the corner map, Map and Y, and closes back',()=>{
  // From play (its key, a tap on the corner map, Y): opened over play, and closed back to it.
  assert.deepEqual(door({}),{open:'play'})
  assert.deepEqual(door({showing:true,from:'play',paused:true,viewing:'atlas'}),{close:'play'})
  // From the pause menu (Map, its key, Y): back to the menu.
  assert.deepEqual(door({paused:true,viewing:'menu'}),{open:'menu'})
  assert.deepEqual(door({showing:true,from:'menu',paused:true,viewing:'atlas'}),{close:'menu'})
})

// A gamepad on stand-ins: the buttons held this frame, then a poll.
function pad(paused){
  const listeners=[],invoked=[],frames=[]
  const held={grip:{set(){}},jump:{set(){}},dive:{set(){}}}
  const state={paused}
  const ui={activity(){},navigate:step=>invoked.push('navigate '+step),unplug(){}}
  const g={index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
  const saved={navigator:globalThis.navigator,document:globalThis.document,window:globalThis.window,
    requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame}
  const view={}
  Object.defineProperty(globalThis,'navigator',{value:{getGamepads:()=>[g]},configurable:true,writable:true})
  Object.assign(globalThis,{document:{hasFocus:()=>true},window:view,
    requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame(){}})
  gamepad((target,type,fn)=>listeners.push({target,type,fn}),state,held,ui,action=>invoked.push(action))
  listeners.find(l=>l.type === 'gamepadconnected').fn({gamepad:g})
  const press=i=>{
    g.buttons[i]={pressed:true,value:1}
    frames.shift()()
    g.buttons[i]={pressed:false,value:0}
    frames.shift()()
  }
  const restore=()=>{
    Object.defineProperty(globalThis,'navigator',{value:saved.navigator,configurable:true,writable:true})
    Object.assign(globalThis,{document:saved.document,window:saved.window,
      requestAnimationFrame:saved.requestAnimationFrame,cancelAnimationFrame:saved.cancelAnimationFrame})
  }
  return {press,invoked,state,restore}
}

test('Y on a gamepad opens and closes the map, in play and paused; B still closes',()=>{
  for (const paused of [false,true]) {
    const p=pad(paused)
    try {
      p.press(3)
      assert.deepEqual(p.invoked,['map'])
      p.press(1)
      assert.deepEqual(p.invoked,paused ? ['map','togglePause'] : ['map'])
    } finally { p.restore() }
  }
})
