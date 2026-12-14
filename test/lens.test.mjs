import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createLens} from '../src/game/camera.js'

const tick=1/60
// An open sky: every probe of the lens comes back clear.
function flight(aspect,{captured=false,dive=false,under=false,mark=null,watch=mark,look=()=>null,seconds=4,ctx={}}={}){
  const camera=new PerspectiveCamera(50,aspect,.1,4000)
  const position=new Vector3(0,270,0),velocity=new Vector3(0,0,-50)
  const action={mode:'air',age:0,velocity,hand:0,anchor:null,wall:null,support:null,grade:null,sample:null,
    impact:0,tension:0,dive,touchdown:Infinity,clearance:150,drop:0,releaseRise:0,catchAge:Infinity,
    catchSpeed:0,ascent:null,hoist:null}
  const motor={position,velocity,action,yaw:Math.PI,cast:(a,b)=>a.distanceTo(b)}
  const lens=createLens(camera,motor,ctx)
  lens.reset({yaw:0,pitch:.3,zoom:6.1})
  const frames=[],seen=new Vector3()
  for(let i=1;i<=seconds/tick;i++){
    const t=i*tick
    // Fall, then hold the glide slope that leads down through the ring.
    // A dive gets down sooner and comes in flatter.
    if(under)velocity.y=Math.max(-70,velocity.y-50.5*tick)
    else if(!dive)velocity.y=Math.max(-33,velocity.y-23.5*tick)
    else velocity.y=position.y>190?Math.max(-44,velocity.y-50.5*tick):velocity.y+(-13-velocity.y)*.08
    position.addScaledVector(velocity,tick)
    action.age=t
    action.drop=270-position.y
    action.clearance=Math.min(150,position.y)
    lens.look({locked:captured,...look(t)})
    const next=typeof mark==='function'?mark(position):mark
    const point=typeof watch==='function'?watch(position):watch
    lens.update(tick,{dive},position,next)
    camera.updateMatrixWorld(true)
    const at=point&&seen.copy(point).project(camera)
    frames.push({t,y:at?.y,x:at?.x,away:point?position.distanceTo(point):Infinity,yaw:lens.yaw,pitch:lens.pitch,
      tilt:camera.rotation.x,size:1.7/(2*lens.arm*Math.tan(camera.fov*Math.PI/360)),arm:lens.arm,fov:camera.fov})
  }
  return frames
}
const ring=new Vector3(0,170,-190)
// A column of light stands from the street to the sky: the race gives the
// point on it level with the player.
const level=new Vector3()
const column=at=>p=>level.set(0,p.y,at)
const screens={wide:16/9,phone:9/19.5}
// Once the eye has had a moment to turn, and until the ring is about to be passed.
const judged=frames=>frames.filter(f=>f.t>.9&&f.away>30)

test('a race ring ahead and below stays inside the frame on a long fall',()=>{
  for(const [name,aspect] of Object.entries(screens))for(const captured of [false,true])for(const dive of [false,true]){
    const label=`${name}${captured?', mouse captured':''}${dive?', diving':''}`
    const worst=Math.max(...judged(flight(aspect,{captured,dive,mark:ring})).map(f=>Math.abs(f.y)))
    assert(worst<.78,`${label}: the ring reached ${worst.toFixed(2)} of the half height`)
  }
  // Without a race the same dive leaves the ring over the top edge.
  const lost=Math.max(...judged(flight(screens.wide,{dive:true,watch:ring})).map(f=>f.y))
  assert(lost>1,'The check must cover a fall that looked away: '+lost.toFixed(2))
})

test('a race column ahead stays on screen with the skyline through a dive',()=>{
  for(const [name,aspect] of Object.entries(screens))for(const captured of [false,true])for(const dive of [false,true]){
    const label=`${name}${captured?', mouse captured':''}${dive?', diving':''}`
    const raced=judged(flight(aspect,{captured,dive,under:dive,mark:column(-400)}))
    const worst=Math.max(...raced.map(f=>f.y))
    assert(worst<.78,`${label}: the way ahead reached ${worst.toFixed(2)} of the half height`)
    assert(Math.min(...raced.map(f=>f.y))>-.3,`${label}: and the view did not swing up past it`)
  }
  // Without a race the same dive stares at the street.
  const plain=judged(flight(screens.wide,{dive:true,under:true,watch:column(-400)}))
  assert(Math.max(...plain.map(f=>f.y))>1.2&&Math.max(...plain.map(f=>-f.tilt))>1)
})

// How far the ring moves the eye, tick by tick, against the same flight without it.
const turned=(raced,plain)=>raced.map((f,i)=>f.tilt-plain[i].tilt)
const jumps=list=>Math.max(...list.map((x,i)=>i?Math.abs(x-list[i-1]):0))

test('the race turns the eye only, and gives way to a hand on the view',()=>{
  for(const captured of [false,true]){
    const free=flight(screens.phone,{captured}),raced=flight(screens.phone,{captured,mark:ring})
    for(let i=0;i<free.length;i++){
      assert.equal(raced[i].yaw,free[i].yaw,'The heading is the player\'s')
      assert.equal(raced[i].pitch,free[i].pitch,'So is the aim that picks an anchor')
    }
  }
  // A ring behind the view is no reason to look up or down.
  const behind=flight(screens.wide,{mark:new Vector3(0,170,190)}),plain=flight(screens.wide)
  assert(behind.every((f,i)=>Math.abs(f.tilt-plain[i].tilt)<1e-9))
  // Dragging the view down takes over from where the eye is, without a jump,
  // and the eye stays where the hand put it.
  const drag=t=>t>2&&t<2.5?{dy:.02}:null
  for(const captured of [false,true]){
    const held=flight(screens.wide,{captured,dive:true,under:true,mark:column(-400),look:drag})
    const start=held.findIndex(f=>f.t>2)
    const steps=held.map((f,i)=>i?f.tilt-held[i-1].tilt:0).slice(start,start+30)
    assert(steps.every(step=>step<.001&&step>-.05),'The view fought the hand: '+steps.map(x=>x.toFixed(3)))
    assert(-held[start+30].tilt>-held[start-1].tilt+.4,'The player could not look down past the mark')
  }
  // With the mouse captured, a view the player chose to point down stays theirs.
  const chosen={captured:true,dive:true,under:true,look:t=>t<.2?{dy:.05}:null}
  const own=flight(screens.wide,chosen).at(-1),kept=flight(screens.wide,{...chosen,mark:column(-400)}).at(-1)
  assert(-own.tilt>.85,'The check needs a view held well down')
  assert(-kept.tilt>=own.pitch-1e-9,`The race lifted a chosen view from ${own.pitch.toFixed(2)} to ${(-kept.tilt).toFixed(2)}`)
})

test('a mark passed, changed or left far overhead moves the view gently',()=>{
  // One mark below, and past it the next one level and far off.
  const pair=p=>p.z>-100?level.set(0,p.y-25,-100):level.set(0,p.y,-500)
  const moved=turned(flight(screens.wide,{dive:true,under:true,mark:pair}),flight(screens.wide,{dive:true,under:true}))
  assert(jumps(moved)<.032,'The eye snapped '+jumps(moved).toFixed(3)+' rad in a tick to a new mark')
  assert(moved.at(-1)>.3,'and it holds the new one')
  for(const options of [{dive:true,mark:ring},{under:true,mark:ring},{dive:true,under:true,mark:column(-190)}]){
    const raced=flight(screens.wide,{...options,seconds:5}),plain=flight(screens.wide,{...options,mark:null,seconds:5})
    const worst=jumps(turned(raced,plain))
    assert(worst<.046,'The eye snapped '+worst.toFixed(3)+' rad in a tick')
    assert(Math.abs(turned(raced,plain).at(-1))<.02,'and it comes back to the player\'s own view')
  }
})

test('speed does not carry the eye away from the figure on a tall screen',()=>{
  const phone=flight(screens.phone).at(-1),wide=flight(screens.wide).at(-1)
  assert(wide.arm>6.3,'A wide screen pulls back from the chosen 6.1 m with speed')
  assert(phone.arm<6.1,'A tall one stays at '+phone.arm.toFixed(2)+' m')
  assert(phone.size>.18,'The figure is '+phone.size.toFixed(3)+' of the height')
})

test('at the peak of a run the picture is asked for speed lines, every frame of it',()=>{
  const asked=[]
  const pace={peak:0}
  const ctx={actor:{pace},flourish:(kind,at,strength)=>asked.push({kind,strength,ahead:-at.z})}
  flight(screens.wide,{ctx,seconds:1})
  assert.equal(asked.length,0,'None off the peak')
  pace.peak=1
  flight(screens.wide,{ctx,seconds:1})
  assert(asked.length>=60)
  assert(asked.every(x=>x.kind==='lines'&&x.strength>.5&&x.strength<=1&&x.ahead>20),'They converge where the flight is going')
  // Fainter as the peak comes and goes.
  pace.peak=.5
  flight(screens.wide,{ctx,seconds:.1})
  assert(asked.at(-1).strength<.4&&asked.at(-1).strength>.2)
})
