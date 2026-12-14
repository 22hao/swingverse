import {manhattan} from './world/manhattan.js'
import {bridge} from './world/bridge.js'
import {river} from './world/river.js'
import {riverMasts} from './world/masts.js'
import {blocks} from './world/blocks.js'
import {uptown} from './world/uptown.js'
import {borough} from './world/borough.js'
import {downtown} from './world/downtown.js'
import {heights} from './world/heights.js'
import {el} from './world/el.js'
import {landmark} from './world/landmark.js'
import {street} from './world/street.js'
import {trees} from './world/trees.js'
import {rail,trains} from './world/rail.js'
import {foundry} from './world/foundry.js'
import {roofs} from './world/roofs.js'
import {links} from './world/links.js'
import {tank} from './world/tank.js'
import {studio} from './world/studio.js'
import {garden} from './world/garden.js'
import {utility} from './world/utility.js'
import {rigging} from './world/rigging.js'
import {details} from './world/details.js'
import {hoists} from './world/hoists.js'
import {loft} from './world/loft.js'
import {vapor} from './world/vapor.js'
import {sidewalk} from './world/sidewalk.js'
import {pack} from './render/pack.js'
import {palette} from './render/palette.js'
import {release} from './render/release.js'
import {perf} from './perf.js'

// Build the skyline in layers. Yield between districts on small machines
// so the loader stays responsive while we make the procedural atlases.
export async function city(ctx,progress){
  ctx.expanded=true
  ctx.borough=true
  ctx.crossing=true
  const proof=typeof __CAPTURE__!=='undefined'&&__CAPTURE__&&typeof location!=='undefined'
    ? new URLSearchParams(location.search) : null
  const pigments=proof?.has('proof')&&proof.has('originalColors') ? null : palette(ctx)
  const order=[manhattan,bridge,river,riverMasts,blocks,landmark,street,trees,uptown,rail,foundry,roofs,
    links,tank,studio,garden,utility,rigging,details,hoists,loft,vapor,borough,downtown,heights,el,sidewalk]
  ctx.readbacks=[]
  let start=performance.now()
  for(let i=0;i<order.length;i++){
    const began=perf.now()
    const result=await order[i](ctx)
    perf.span('build '+order[i].name,began)
    if(result?.cars){
      const {cars}=result
      ctx.movers=(t,p)=>{
        const moving=trains(t,ctx.borough).concat(ctx.inlandTrains?.(t)??[],cars(t,p,100))
        if(ctx.bridgeCars && (!p || Math.abs(p.x+p.z+252) < 135))moving.push(...ctx.bridgeCars(t,p))
        if(ctx.trams && (!p || p.z< -92 && p.x>190 && p.x<440))moving.push(...ctx.trams(t,p))
        return ctx.vessels && (!p || p.z < -65) ? moving.concat(ctx.vessels(t,p)) : moving
      }
    }
    if(performance.now()-start>83||i===order.length-1){
      const packing=perf.now()
      pack(ctx)
      pigments?.add()
      ctx.prime?.()
      perf.span('pack and prime',packing)
      if(progress)await progress((i+1)/order.length)
      start=performance.now()
    }
  }
  let began=perf.now()
  pigments?.finish()
  for(const read of ctx.readbacks)read()
  ctx.readbacks=null
  release(ctx)
  began=perf.span('readbacks and release',began)
  ctx.finish()
  perf.span('shadow bake',began)
  freeze(ctx)
}

// A batch built without dynamic: true never moves: the static shadow bake
// already relies on it. Stop recomputing its transform every frame.
function freeze(ctx){
  const {scene}=ctx,frozen=[]
  scene.updateMatrixWorld(true)
  scene.matrixAutoUpdate=false
  scene.traverse(o=>{
    if(o.userData.dynamic!==false||!o.matrixAutoUpdate)return
    o.matrixAutoUpdate=false
    frozen.push(o)
  })
  // The capture build checks the promise and names any batch that moved.
  if(typeof __CAPTURE__!=='undefined'&&__CAPTURE__){
    const pose=o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()].join()
    const poses=frozen.map(pose)
    let frame=0
    ctx.tick(()=>{
      if(++frame%120)return
      frozen.forEach((o,i)=>{if(pose(o)!==poses[i])console.error('A static batch moved: '+o.name)})
    })
  }
}
