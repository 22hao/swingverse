import * as T from 'three'
import {paintStudio,contacts} from './light.js'
import {swatches} from './swatches.js'
import {makeShadows} from './shadows.js'
import {firmament} from './sky.js'
import {film} from './finish.js'
import {radiance} from './radiance.js'
import {air} from './air.js'

const prop=value=>({value})
export function makeStage(canvas,{sky,art={},low=false,quality=1}){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,depth:false,powerPreference:'high-performance',
    reversedDepthBuffer:true})
  renderer.info.autoReset=false
  const camera=new T.PerspectiveCamera(44,1,.097,7800)
  // Keep centimetre details stable at the other end of the river. The
  // driver can use a floating-point reversed Z buffer for the view even
  // though the orthographic light maps use conventional comparison.
  const precision=renderer.capabilities.reversedDepthBuffer
  function lightPass(fn,arg){
    if(!precision)return fn(arg)
    const buffer=renderer.state.buffers.depth
    buffer.setReversed(false)
    buffer.setClear(1)
    try{return fn(arg)}
    finally{buffer.setReversed(true)}
  }
  const scene=new T.Scene(),ticks=[],shapes=[]
  const u={time:prop(0),night:prop(0),sun:prop(new T.Vector3(.26,.225,-.94).normalize()),
    focus:prop(4.65),wind:prop(.55),lit:prop(1),paint:prop(1),sunRay:prop(new T.Vector3()),
    dusk:prop(0),vision:prop(0),weave:prop(swatches())}
  const ctx={canvas,renderer,scene,camera,low,u,art,quality,shapes,
    tick(fn){ticks.push(fn)},
    solid(x,y,z,w,h,d,{yaw=0,r=0,slope=0,tag='building',grip=true,roof=true,camera=true,player=true}={}){
      shapes.push({x,y,z,w,h,d,yaw,r,tag,grip,roof,camera,player,slope})
    },
    movers:()=>[],
    box:(x,y,z,w,h,d,who)=>ctx.solid(x,y,z,w,h,d,{tag:'prop',grip:false,roof:false,camera:who!=='player',player:who!=='camera'}),
    disc:(x,y,z,r,h,who)=>ctx.solid(x,y,z,r*2,h,r*2,{r,tag:'prop',grip:false,roof:false,camera:who!=='player',player:who!=='camera'})
  }
  const shadow=makeShadows(ctx)
  radiance(ctx)
  paintStudio(ctx)
  const bakeContacts=contacts(ctx)
  firmament(ctx,sky)
  air(ctx)
  const print=film(ctx)
  let feet
  ctx.finish=()=>{
    feet=bakeContacts()
    lightPass(shadow.bake)
  }
  ctx.resize=(w,h)=>{
    w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h))
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    print.resize(w,h)
  }
  ctx.render=(t,dt,p,actor)=>{
    renderer.info.reset()
    u.time.value=t
    camera.updateMatrixWorld()
    u.sunRay.value.copy(u.sun.value).transformDirection(camera.matrixWorldInverse)
    for(const fn of ticks)fn(t,dt,camera,p)
    feet?.(actor)
    lightPass(shadow.update,actor)
    print.expose(actor)
  }
  return ctx
}
