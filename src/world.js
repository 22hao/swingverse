import {manhattan} from './world/manhattan.js'
import {bridge} from './world/bridge.js'
import {river} from './world/river.js'
import {blocks} from './world/blocks.js'
import {uptown} from './world/uptown.js'
import {borough} from './world/borough.js'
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

// Build the skyline in layers. Yield between districts on small machines
// so the loader stays responsive while we make the procedural atlases.
export async function city(ctx,progress){
  ctx.expanded=true
  ctx.borough=true
  ctx.crossing=true
  const proof=typeof __CAPTURE__!=='undefined'&&__CAPTURE__&&typeof location!=='undefined'
    ? new URLSearchParams(location.search) : null
  const pigments=proof?.has('proof')&&proof.has('originalColors') ? null : palette(ctx)
  const order=[manhattan,bridge,river,blocks,landmark,street,trees,uptown,rail,foundry,roofs,
    links,tank,studio,garden,utility,rigging,details,hoists,loft,vapor,borough,sidewalk]
  ctx.readbacks=[]
  let start=performance.now()
  for(let i=0;i<order.length;i++){
    const result=await order[i](ctx)
    if(result?.cars){
      const {cars}=result
      ctx.movers=(t,p)=>{
        const moving=trains(t,ctx.borough).concat(cars(t,p,100))
        if(ctx.bridgeCars && (!p || Math.abs(p.x+p.z+252) < 135))moving.push(...ctx.bridgeCars(t,p))
        if(ctx.trams && (!p || p.z< -92 && p.x>190 && p.x<440))moving.push(...ctx.trams(t,p))
        return ctx.vessels && (!p || p.z < -65) ? moving.concat(ctx.vessels(t,p)) : moving
      }
    }
    if(performance.now()-start>83||i===order.length-1){
      pack(ctx)
      pigments?.add()
      ctx.prime?.()
      if(progress)await progress((i+1)/order.length)
      start=performance.now()
    }
  }
  pigments?.finish()
  for(const read of ctx.readbacks)read()
  ctx.readbacks=null
  release(ctx)
  ctx.finish()
}
