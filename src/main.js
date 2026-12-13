import {Texture} from 'three'
import {load} from './load.js'
import {makeStage} from './render/index.js'
import {release} from './render/release.js'
import {city} from './world.js'
import {play,beat} from './game/play.js'
import {controls} from './game/controls.js'
import {createSound} from './sound.js'
import {study} from './study.js'
import {playStats} from './game/stats.js'

const canvas=document.getElementById('scene')
const screen=document.getElementById('dawn')
const dial=document.getElementById('dawn-progress')
const message=document.getElementById('dawn-message')
const proof=__CAPTURE__&&new URLSearchParams(location.search).has('proof')
let lost=false
const later=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()))
const low=proof?new URLSearchParams(location.search).has('low'):
  matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4

function progress(value){
  const v=Math.max(Number(dial.getAttribute('aria-valuenow')),Math.round(value*100))
  dial.setAttribute('aria-valuenow',v)
  dial.style.setProperty('--fraction',v/100)
}

function failed(reason){
  screen.classList.remove('ready')
  screen.classList.add('error')
  message.textContent=reason
  screen.querySelector('button').hidden=false
}

canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  lost=true
  failed('The graphics connection was lost.')
})
screen.querySelector('button').onclick=()=>location.reload()

function realtime(ctx,game){
  const sound=createSound()
  const stats=playStats(sync)
  const {state}=game
  const ui=controls(canvas,{
    stats,
    toggleStats(){stats?.enable(!stats.enabled);sync()},
    togglePaint(){state.paint=!state.paint;sync()},
    toggleNight(){state.night=!state.night;sync()},
    togglePause(){state.paused=!state.paused;if(state.paused)stats?.idle();sync()},
    toggleSound(){sound.toggle();sync()},
    toggleChallenge(){stats?.reset(false);game.challenge();resume()},
    summit(){stats?.reset();game.summit();resume()},
    reset(){stats?.reset();game.reset();resume()}
  })

  let prev=performance.now(),lastStep=prev,pending=0,refresh=false,resize=false
  let frames=0,duration=0,scale=1,minScale=.54,good=0

  function fit(){
    const {clientWidth:w,clientHeight:h}=canvas
    const budget=low?1100000:3110400
    const nominal=Math.min(devicePixelRatio,Math.sqrt(budget/(w*h)))
    // A half-size buffer is still legible on a large display. On a small
    // window it erases the linework, street signs and even the sling.
    minScale=Math.max(.54,Math.min(1,Math.sqrt((low?430000:695000)/(w*h))/nominal))
    scale=Math.max(minScale,scale)
    ctx.resize(w*nominal*scale,h*nominal*scale)
    resize=refresh=false
    frames=0;duration=0
  }

  function resume(){
    ui.reset()
    state.paused=false
    sync()
  }
  function sync(){
    ui.sync({...state,stats:stats?.enabled,sound:sound.enabled,challenge:game.challengeOn,boundary:game.motor.action.boundary})
    sound.update(game.listen())
    pending=0;lastStep=prev=performance.now()
    refresh=true
  }

  function balance(elapsed){
    duration+=Math.min(.28,elapsed);frames++
    if(frames<9||duration<1.18)return
    const fps=frames/duration
    duration=frames=0
    const target=low?33:48
    let next=scale
    if(fps<target&&scale>minScale){
      next=Math.max(minScale,scale*Math.max(.81,Math.sqrt(fps/target)))
      good=0
    }else if(fps>55&&scale<1&&++good>3){
      next=Math.min(1,scale+.075)
      good=0
    }else if(fps<=55)good=0
    if(Math.abs(next-scale)>.014){scale=next;resize=true}
  }

  addEventListener('resize',()=>{resize=true})
  document.addEventListener('visibilitychange',()=>{
    lastStep=prev=performance.now()
    pending=0
    frames=duration=0
  })
  fit()
  sync()
  function paint(now){
    if(lost)return
    requestAnimationFrame(paint)
    if(document.hidden)return
    // A queued callback may predate a reset or resume.
    now=Math.max(now,prev)
    const elapsed=(now-prev)*.001
    prev=now
    if((state.paused||!elapsed)&&!refresh&&!resize)return
    if(!state.paused)pending+=Math.min(elapsed,12*beat)
    // Rounded timestamps can alternate missed and double ticks at 60 Hz.
    // Within 1 ms of a tick, favour a regular cadence and carry the error.
    const span=(now-lastStep)*.001
    const expected=Math.max(1,Math.round(elapsed/beat))
    const regular=Math.abs(span-beat)<=.001||Math.abs(elapsed-expected*beat)<=.001
    const slack=regular?.001:0
    // Cap physics catch-up to avoid a spiral on slow devices. Apportion
    // the visible wall time across those ticks for actual playtime and FPS.
    const clock=Math.max(beat,Math.min(elapsed,3)/12)
    let n=0
    while(pending+1e-8+(n<expected?slack:-slack)>=beat&&n<12){
      const input=ui.read()
      game.step(input,ui.look(beat))
      stats?.step(input,ui.device,game.motor.action,game.challengeOn,game.finished,beat,clock)
      pending-=beat
      n++
      if(sound.enabled)sound.update(game.listen())
    }
    // Count new game frames. Fast displays may call paint several times per tick.
    if(n){
      stats?.painted()
      balance(span)
      lastStep=now
    }
    if(!n&&!refresh&&!resize)return
    if(resize)fit()
    refresh=false
    ui.sync({sound:sound.enabled,challenge:game.challengeOn,boundary:game.motor.action.boundary})
    game.render(n*beat,ui.hide)
  }
  requestAnimationFrame(paint)
}

async function start(){
  progress(.018)
  // Materials can compile while their paintings and the actor download.
  // Keep the same texture objects when the decoded images arrive.
  const sky=new Texture(),art={east:new Texture(),flight:new Texture()}
  let downloaded=0,built=0,loadError
  const loading=load(n=>{
    downloaded=.2*n
    progress(built+downloaded)
  },low,{sundown:sky,...art}).catch(error=>{loadError=error})
  async function checkpoint(){
    await later()
    if(loadError)throw loadError
  }
  await checkpoint()
  const ctx=makeStage(canvas,{sky,art,low})
  const w=canvas.clientWidth,h=canvas.clientHeight
  const factor=proof?1:Math.min(devicePixelRatio,Math.sqrt((low?1100000:3110400)/(w*h)))
  ctx.resize(w*factor,h*factor)
  built=.06
  progress(built+downloaded)
  await checkpoint()
  await city(ctx,async n=>{
    built=.06+n*.60
    progress(built+downloaded)
    // The last checkpoint precedes source release and the shadow bake.
    if(n===1)await loading
    await checkpoint()
  })
  const {asset}=await loading
  progress(.87);await later()
  const game=play(ctx,asset)
  ctx.shapes.length=0
  if(!proof)game.summit()
  ctx.prime()
  release(ctx,game.actor.root)
  // A linked shader can still stall the first turn when its geometry and
  // samplers reach the driver for the first time. Exercise the other sides
  // on a small buffer under the loading screen, without advancing the game.
  if(!proof){
    const {camera}=ctx, q=camera.quaternion.clone()
    const spot=camera.position.clone(),pivot=game.motor.position
    const yAxis=pivot.clone().set(0,1,0)
    const scale=Math.min(factor,320/Math.max(1,w,h))
    ctx.resize(w*scale,h*scale)
    for(const turn of [1,2,3]){
      const yaw=turn*Math.PI/2
      camera.position.copy(spot).sub(pivot).applyAxisAngle(yAxis,yaw).add(pivot)
      camera.quaternion.copy(q)
      camera.rotateOnWorldAxis(yAxis,yaw)
      game.render(0,true)
      progress(.93+.017*turn)
      await later()
    }
    camera.position.copy(spot)
    camera.quaternion.copy(q)
    ctx.resize(w*factor,h*factor)
    ctx.cut?.()
  }
  progress(.985);await later()
  game.render(0,proof)
  if(lost)return
  progress(1)
  await later()
  if(proof){
    screen.hidden=true
    window.study=study(ctx,game)
  }else{
    screen.classList.add('ready')
    realtime(ctx,game)
  }
}

start().catch(error=>{
  console.error(error)
  failed(String(error).includes('WebGL')?
    'This scene needs a browser with WebGL 2 enabled.':'The scene could not load.')
})
