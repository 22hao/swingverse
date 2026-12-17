import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,writeState,readState,stateSize,encodeUp,readUp,encodeFrame,encodeWelcome,readDown,modeOf,moveOf,since,aloft,
  modes,moves,BASE,LONGEST,RATE,UP_STATE,FRAME,WELCOME,GROUND,AIR,SWING,LAND,SWIM,WALLRUN,HOIST,LONG} from '../src/crowd/wire.js'
import {createRoom,tidy,cities} from '../src/crowd/room.js'

const state=more=>Object.assign(blank(),{time:1234,x:812.25,y:96.5,z:-2301.75,vx:12,vy:-30,vz:44,yaw:1.2,dye:3,outfit:4,person:2},more)
const back=s=>{
  const view=new DataView(new ArrayBuffer(LONGEST))
  const n=writeState(view,0,s),out=blank()
  assert.equal(readState(view,0,out),n)
  assert.equal(stateSize(view,0),n)
  return {out,n}
}
const near=(a,b,by)=>assert.ok(Math.abs(a-b)<=by,a+' is not within '+by+' of '+b)

test('a state comes back as it was sent, within what the format holds', () => {
  const s=state({mode:SWING,hand:2,ax:14.5,ay:61.25,az:-33,tension:.6,age:.75,touchdown:1.3,clearance:42,dive:false,windup:true})
  const {out,n}=back(s)
  assert.equal(n,BASE+6)
  for(const k of ['time','x','y','z','mode','hand','dye','outfit','person','ax','ay','az','windup','dive','wet','move'])assert.equal(out[k],s[k],k)
  near(out.vx,12,1.5);near(out.vy,-30,2);near(out.vz,44,2.5)
  near(out.yaw,1.2,Math.PI/256)
  near(out.tension,.6,1/30)
  near(out.age,.75,1/120)
  near(out.touchdown,1.3,1/100)
  near(out.clearance,42,.31)
  assert.equal(out.quality,0)
  assert.equal(out.impact,0)
})

test('what a byte means follows from what the player is doing', () => {
  // In the air the fall is the time to touchdown, and none in sight says so.
  let {out}=back(state({mode:AIR,touchdown:Infinity,quality:.8,tension:.9,impact:20}))
  assert.equal(out.touchdown,Infinity)
  assert.equal(out.impact,0)
  near(out.quality,.8,1/30)
  assert.equal(out.tension,0)
  // On the ground it is how hard the ground was met.
  ;({out}=back(state({mode:LAND,impact:27.3,touchdown:.4})))
  near(out.impact,27.3,.13)
  assert.equal(out.touchdown,Infinity)
  ;({out}=back(state({mode:SWIM,impact:80})))
  near(out.impact,63.75,.01)
  assert.ok(aloft(AIR)&&aloft(SWING)&&!aloft(GROUND)&&!aloft(LAND)&&!aloft(SWIM))
  // A long time at one thing reads as long.
  ;({out}=back(state({mode:GROUND,age:90})))
  assert.equal(out.age,LONG)
})

test('a state is as long as what it has to say', () => {
  assert.equal(back(state({mode:GROUND})).n,BASE)
  assert.equal(back(state({mode:SWING,hand:1})).n,BASE+6)
  assert.equal(back(state({mode:GROUND,move:moves.indexOf('skid'),moveAge:.2})).n,BASE+1)
  const {out,n}=back(state({mode:AIR,move:WALLRUN,moveAge:.5,wall:2.5,hand:1,ax:1,ay:2,az:3}))
  assert.equal(n,LONGEST)
  near(out.moveAge,.5,1/120)
  near(out.wall,2.5,Math.PI/256)
  assert.equal(out.move,WALLRUN)
  // With no move there is no age of one.
  assert.equal(back(state({moveAge:3,wall:1})).out.moveAge,0)
})

test('nothing out of range is ever written', () => {
  const wild=state({x:1e9,y:-1e9,z:NaN,vx:Infinity,vy:-900,vz:undefined,yaw:-50,mode:99,hand:7,dye:99,outfit:99,person:99,
    move:99,age:-4,touchdown:-2,clearance:1e6,tension:8,ax:1e7,ay:NaN,az:-1e7,moveAge:NaN,wall:NaN})
  const {out}=back(wild)
  for(const [k,v] of Object.entries(out))if(k!=='touchdown')assert.ok(typeof v==='boolean'||Number.isFinite(v),k)
  assert.ok(out.mode<modes.length&&out.move<moves.length&&out.hand===0&&out.person<4)
  assert.ok(Math.abs(out.vy)<=128)
})

test('the game\'s movement is named as the wire names it', () => {
  assert.equal(modes[modeOf({mode:'swing'})],'swing')
  assert.equal(modeOf({mode:'no such'}),GROUND)
  assert.equal(modeOf(null),GROUND)
  for(const mode of ['ground','air','swing','wall','vault','swim','jump','land'])assert.equal(modes[modeOf({mode})],mode)
  assert.equal(moves[moveOf({move:'zip'})],'zip')
  assert.equal(moveOf({move:null}),0)
  assert.equal(moveOf({move:'no such'}),0)
  assert.equal(moveOf({move:'hoist'}),0)
  // Riding up on the line is sent as a move of its own.
  assert.equal(moveOf({move:null,hoist:.2}),HOIST)
  assert.equal(moveOf({move:null,hoist:null}),0)
  assert.equal(moves.length<=16,true)
})

test('an update is one well-formed state, and nothing else is taken', () => {
  for(const s of [state({mode:GROUND}),state({mode:SWING,hand:1,ax:3,ay:9,az:1}),state({mode:AIR,move:WALLRUN,hand:2})]){
    const up=new Uint8Array(encodeUp(s))
    const bytes=readUp(up)
    assert.ok(bytes)
    assert.equal(bytes.length,up.length-1)
    const out=blank()
    readState(new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),0,out)
    assert.equal(out.x,s.x)
    assert.equal(out.mode,s.mode)
    // One byte more or fewer is refused, as is another type.
    assert.equal(readUp(up.slice(0,-1)),null)
    assert.equal(readUp(Uint8Array.from([...up,0])),null)
    const other=up.slice();other[0]=UP_STATE+1
    assert.equal(readUp(other),null)
  }
  assert.equal(readUp(new Uint8Array(0)),null)
  assert.equal(readUp(new Uint8Array(200)),null)
  assert.equal(readUp('state'),null)
})

test('a frame carries states of different lengths, and those who left', () => {
  const list=[state({mode:GROUND}),state({mode:SWING,hand:1,ax:5,ay:40,az:9}),state({mode:AIR,move:WALLRUN,moveAge:.3,wall:1})]
  const entries=list.map((s,i)=>[100+i,readUp(new Uint8Array(encodeUp(s)))])
  const frame=encodeFrame(777,entries,[5,6])
  const seen=[],gone=[]
  let time=0
  const type=readDown(frame.buffer,{onState:(id,s)=>seen.push([id,s.mode,s.hand,s.move,s.x]),onGone:id=>gone.push(id),onTime:t=>{time=t}})
  assert.equal(type,FRAME)
  assert.equal(time,777)
  assert.deepEqual(seen,list.map((s,i)=>[100+i,s.mode,s.hand,s.move,s.x]))
  assert.deepEqual(gone,[5,6])
  // Cut anywhere, it is refused, and nothing past the cut is read.
  for(let cut=1;cut<frame.length;cut++)assert.equal(readDown(frame.slice(0,cut).buffer,{}),0,'cut at '+cut)
  let id=0
  assert.equal(readDown(encodeWelcome(9,2,31),{onWelcome:(i,room,people,rate)=>{id=i;assert.deepEqual([room,people,rate],[2,31,RATE])}}),WELCOME)
  assert.equal(id,9)
  assert.equal(since(65530,4),10)
  assert.equal(since(4,65530),-10)
})

test('the room passes on only what it has read and checked', () => {
  const room=createRoom({city:'sunset'})
  const heard=[]
  const a=room.join({send(){}},0),b=room.join({send:m=>heard.push(m)},0)
  const s=state({mode:SWING,hand:1,ax:30,ay:80,az:10,x:9e4,outfit:7,dye:7,move:moves.indexOf('zip'),moveAge:.4,age:.3,tension:.8})
  assert.ok(room.receive(a,encodeUp(s),10))
  // Anything malformed is refused.
  assert.equal(room.receive(a,new Uint8Array(encodeUp(s)).slice(0,-2),20),false)
  room.step(200)
  const got=[]
  readDown(heard.at(-1).buffer.slice(heard.at(-1).byteOffset,heard.at(-1).byteOffset+heard.at(-1).byteLength),{onState:(id,o)=>got.push({id,...o})})
  assert.equal(got.length,1)
  const o=got[0]
  assert.equal(o.id,a.id)
  // Pulled into the city, and into the game's lists.
  assert.equal(o.x,cities.sunset.x[1])
  assert.equal(o.outfit,0)
  assert.equal(o.dye,0)
  // The rest goes on as sent.
  assert.equal(o.mode,SWING)
  assert.equal(moves[o.move],'zip')
  near(o.moveAge,.4,1/120);near(o.age,.3,1/120);near(o.tension,.8,1/30)
  assert.equal(o.ay,80)
  // A line longer than any in the game is no line.
  const far=tidy(state({hand:1,ax:900,ay:900,az:0}),cities.sunset)
  assert.equal(far.hand,0)
  assert.ok(b)
})
