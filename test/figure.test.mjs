import test from 'node:test'
import assert from 'node:assert/strict'
import {cadence,poseHold} from '../src/player/cadence.js'
import {moves,moveOf,landingOf,director} from '../src/player/phases.js'
import {createScene} from '../src/sound/scene.js'

const vector=()=>({x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z}})
function figure(){
  const bones=['root','hip','upperleg_l','foot_l','spine_01','upperarm_l','hand_l','head'].map(name=>({
    name,quaternion:{...vector(),w:1,set(x,y,z,w){this.x=x;this.y=y;this.z=z;this.w=w}},position:vector()
  }))
  // The solver stand-in writes the clock into every joint.
  const solve=t=>{for(const b of bones)b.quaternion.x=b.position.y=t}
  const shown=name=>bones.find(b=>b.name===name).quaternion.x
  return {bones,solve,shown}
}
// Play seconds of one action at a display rate. Returns the arm and leg
// drawings that reached the screen.
function play(hz,seconds,action,stunt=null,events={}){
  const {bones,solve,shown}=figure()
  const hold=poseHold(bones)
  const arm=[],leg=[]
  const frames=Math.round(seconds*hz)
  for(let i=0;i<frames;i++){
    const t=(i+1)/hz
    Object.assign(action,events[i])
    hold.restore()
    for(const b of bones)assert.equal(b.quaternion.x,i?i/hz:0,'The solvers must find their own last pose')
    solve(t)
    hold.apply(t,1/hz,i===0,action,stunt)
    arm.push(shown('upperarm_l'));leg.push(shown('upperleg_l'))
  }
  return {arm,leg}
}
const distinct=list=>new Set(list).size

test('the figure holds twelve drawings a second at any display rate',()=>{
  cadence.twos=true
  for(const hz of [30,60,120,144]){
    const {arm,leg}=play(hz,2,{mode:'air',age:1})
    // A new action plays its first drawings on ones.
    const count=distinct(arm)
    assert(count>=23&&count<=24+Math.ceil(.07*hz),`${count} drawings in two seconds at ${hz} Hz`)
    assert.deepEqual(arm,leg,'In the air the whole figure is held together')
    for(let i=1;i<arm.length;i++)assert(arm[i]>=arm[i-1],'A held drawing never runs backwards')
    const late=arm.map((pose,i)=>(i+1)/hz-pose)
    assert(Math.max(...late)<1/12+1e-9,'No drawing is held for longer than a twelfth of a second')
  }
})

test('on ones every frame is a new drawing',()=>{
  cadence.twos=false
  const {arm}=play(60,1,{mode:'air',age:1})
  assert.equal(distinct(arm),60)
  cadence.twos=true
})

test('legs keep their footing on the roof while the upper body is held',()=>{
  const {arm,leg}=play(60,1,{mode:'ground',age:1})
  assert.equal(distinct(leg),60,'Planted shoes follow the roof on every frame')
  assert(distinct(arm)<=17,'The arms are drawn on twos')
  const beam=play(60,1,{mode:'ground',age:1,beam:{}})
  assert.equal(distinct(beam.arm),60,'A balance on a cable is never held')
  const wall=play(60,1,{mode:'wall',age:1})
  assert.equal(distinct(wall.arm),60,'Hands on a wall are never held')
  const roll=play(60,1,{mode:'land',age:1},'roll')
  assert(distinct(roll.leg)<=17,'A roll holds the whole figure')
})

test('a catch, a release and a landing are keyed on their own frame',()=>{
  const anchor={}
  const at=31
  const {arm}=play(60,1,{mode:'air',age:1,hand:0,anchor:null},null,{[at]:{mode:'swing',hand:1,anchor}})
  const t=(at+1)/60
  assert.equal(arm[at],t,'The catch shows on the tick it happens')
  assert.equal(arm[at+1],t+1/60,'and the frames after it play on ones')
  assert.equal(arm[at+2],t+2/60)
  const later=arm.slice(at+8)
  assert(distinct(later)<later.length*.3,'then the count settles back on twos')
})

test('landings are graded by the fall and the speed along the roof',()=>{
  assert.equal(landingOf(3,2),'step')
  assert.equal(landingOf(15,12),'crouch')
  assert.equal(landingOf(35,1),'three')
  assert.equal(landingOf(35,12),'roll')
})

test('each move the motor names is drawn by one set of poses',()=>{
  const v={x:0,y:0,z:0,lengthSq:()=>0}
  assert.deepEqual(Object.keys(moves).sort(),['corner','launch','perch','point','roll','skid','zip'])
  assert.equal(moveOf({mode:'swing',anchor:{},hand:1}),null)
  assert.equal(moveOf({mode:'air',anchor:{},move:'zip'}),'zip')
  assert.equal(moveOf({mode:'air',anchor:{},move:'point'}),'point')
  assert.equal(moveOf({mode:'air',anchor:null,move:'zip'}),null,'A zip needs its line')
  assert.equal(moveOf({mode:'swing',anchor:{},move:'corner'}),'corner')
  assert.equal(moveOf({mode:'jump',move:'launch'}),'launch')
  assert.equal(moveOf({mode:'ground',move:'perch'}),'perch')
  assert.equal(moveOf({mode:'ground',move:'skid'}),'skid')
  assert.equal(moveOf({mode:'land',move:'roll'}),'roll')
  assert.equal(moveOf({mode:'air',move:'roll'}),null)
  assert.equal(moveOf({mode:'air',move:'toString'}),null,'An unknown name is no move')

  const direct=director()
  const action={mode:'air',move:'zip',moveAge:0,anchor:{},hand:1,velocity:v,age:.2}
  let view=direct(action,1/60,true)
  assert.equal(view.mode,'swing','A zip is drawn on its line')
  assert.equal(view.move,'zip')
  assert.equal(view.moveAge,0)
  assert.equal(view.hand,1,'Every other field reads through')
  action.moveAge=.25
  view=direct(action,1/60,false)
  assert.equal(view.moveAge,.25,'The motor keeps the count')
  action.move=null
  action.anchor=null
  view=direct(action,1/60,false)
  assert.equal(view.mode,'air')
  assert.equal(view.move,null)
  assert.equal(action.mode,'air','The motor state itself is never written')

  // Arriving on a point with the stick at rest, she stays crouched on it.
  const perch=director()
  const pulled={mode:'air',move:'point',moveAge:.3,anchor:{},hand:1,velocity:{x:0,y:0,z:50},age:.3}
  perch(pulled,1/60,true)
  Object.assign(pulled,{mode:'land',move:null,anchor:null,hand:0,velocity:{x:0,y:0,z:0}})
  assert.equal(perch(pulled,1/60,false).windup,true)
  pulled.mode='ground'
  assert.equal(perch(pulled,1/60,false).windup,true)
  pulled.velocity={x:0,y:0,z:3}
  assert.equal(perch(pulled,1/60,false).windup,false,'A step off the point stands her up')
  pulled.velocity={x:0,y:0,z:0}
  assert.equal(perch(pulled,1/60,false).windup,false)

  // A motor that names a move without counting it is timed here.
  const plain={mode:'land',move:'roll',velocity:v,age:0}
  const second=director()
  second(plain,1/60,true)
  assert.equal(second(plain,1/60,false).moveAge,1/60)
})

test('landings and flourishes are heard',()=>{
  function listen(frames){
    const cue=createScene(),heard=[]
    let t=0
    for(const frame of frames){
      t+=1/60
      const now=new Set()
      cue({t,x:0,y:40,z:0,...frame},(id,name,age,rate,loop,l,r)=>{if(!loop&&l+r>0)now.add(name)})
      heard.push(now)
    }
    return new Set(heard.flatMap(s=>[...s]))
  }
  const air={mode:'air',age:1,speed:30,vy:-20}
  const fall=n=>Array.from({length:n},()=>air)
  const land=(impact,act=null)=>Array.from({length:40},(_,i)=>({mode:'land',age:i/60,impact,speed:8,act}))
  const soft=listen([...fall(4),...land(5)])
  assert(soft.has('land')&&!soft.has('land2'))
  const hard=listen([...fall(4),...land(40,'roll')])
  assert(hard.has('land2')&&hard.has('scuff1')&&hard.has('cloth3'),'A roll is a hit, a scrape and cloth')
  const three=listen([...fall(4),...land(40,'three')])
  assert(three.has('tar5'),'A hand comes down beside the shoes')
  const twist=listen([...fall(4),...Array.from({length:30},()=>({...air,act:'twist'}))])
  assert(twist.has('cloth2')&&twist.has('whip'))
  assert(!listen(fall(40)).has('whip'))
  const zip=listen([...fall(4),...Array.from({length:30},()=>({...air,hand:1,act:'zip'}))])
  assert(zip.has('snap')&&zip.has('spool'),'A zip is a line thrown and reeled in')
  const launch=listen([...fall(4),...Array.from({length:30},()=>({...air,act:'launch'}))])
  assert(launch.has('release'))
  const swing=vy=>({mode:'swing',age:.5,hand:1,tension:.9,speed:45,vy})
  const arc=listen([...Array.from({length:20},()=>swing(-12)),...Array.from({length:20},()=>swing(6))])
  const cast=listen(Array.from({length:40},()=>swing(-12)))
  assert(arc.has('cloth1')||arc.has('cloth2')||arc.has('cloth3')||arc.has('cloth4'),'The bottom of a fast arc is heard')
  assert(![...cast].some(name=>name.startsWith('cloth')))
})
