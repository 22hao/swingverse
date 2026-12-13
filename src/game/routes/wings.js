import * as T from 'three'
import { rng } from '../../world/batch.js'

const { PI, sin, min, max } = Math
const ramp = (a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const ink = [.09,.065,.205], jade = [.06,.78,.69], mint = [.57,1.11,.89]
const yolk = [1.26,.69,.16], cream = [1.37,1.24,.78]

// Drag one loaded flat brush across rough paper. Separate bristles run dry
// at different points in the pass. The same tiny swatch works on every bend.
function bristles() {
  const w=256, h=64, data=new Uint8Array(w*h*2), random=rng(307)
  for (let j=0;j<h;j++) {
    const pressure=sin(PI*j/h)**.68
    const gap=random()>.9 || j===42 || j===41 ? .23 : 1
    const rise=random()*.23*(1-pressure)
    const lift=.65+.32*random()+.17*pressure
    let dry=0
    for (let i=0;i<w;i++) {
      const s=i/w
      dry=.85*dry+.15*random()
      const tooth=.34*(random()-.5)+dry-.49
      const pigment=ramp(rise,rise+.03,s)*(1-ramp(lift-.04,lift+.04+tooth*.08,s))
      const stain=ramp(.07,.44,pressure+tooth)*(.94+tooth)
      // A few hairs leave parallel furrows. The heavier pools of pigment
      // stay visible at a distance even when the fine scratches disappear.
      const drag=j+1.5*sin(s*7+j*.12)+2.4*s
      const groove=ramp(.83,1,sin(drag*.67))*ramp(.1,.7,s)
      const pool=.64+.18*sin(drag*.31)+.13*sin(j*.81-s*8)+tooth*.51
      const index=2*(i+j*w)
      data[index]=255*min(1,stain*gap*pigment)*(1-.55*groove)
      data[index+1]=255*max(0,min(1,pool-.32*groove))
    }
  }
  const map=new T.DataTexture(data,w,h,T.RGFormat)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipMapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// The active pair, an advance glimpse around the next bend and the last
// pair opening out on contact are all painted into a single draw.
export function wings(ctx) {
  // Peak load is 18 preview strokes, 39 for a turn and 44 opening out.
  const steps=16, capacity=104, stride=9
  const data=new Float32Array((steps+1)*2*capacity*stride)
  const buffer=new T.InterleavedBuffer(data,stride).setUsage(T.DynamicDrawUsage)
  const geometry=new T.BufferGeometry()
  for (const [name,n,offset] of [['position',3,0],['uv',2,3],['pigment',4,5]])
    geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,n,offset))
  const index=[]
  for(let j=0;j<capacity;j++) for(let k=0;k<steps;k++) {
    const i=2*(j*(steps+1)+k)
    index.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  geometry.setIndex(index)
  const material=new T.ShaderMaterial({
    side:T.DoubleSide, forceSinglePass:true, depthWrite:false, transparent:true,
    uniforms:{paper:{value:bristles()}},
    vertexShader:`
      attribute vec4 pigment;
      varying vec4 tint;
      varying vec2 edge;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        edge=uv;
        tint=pigment;
        tint.a*=smoothstep(2.3,8.,-p.z);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D paper;
      varying vec4 tint;
      varying vec2 edge;
      void main(){
        vec2 grain=texture2D(paper,edge).rg;
        gl_FragColor=vec4(tint.rgb*(.63+.09*grain.r+.52*grain.g),grain.r*tint.a);
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Flight path'
  mesh.visible=mesh.frustumCulled=false
  mesh.renderOrder=7
  ctx.scene.add(mesh)
  const base=new T.Vector3(), point=new T.Vector3(), ahead=new T.Vector3(), offset=new T.Vector3()
  const right=new T.Vector3(), up=new T.Vector3(), near=new T.Vector3()
  let count, size, opacity, open, phase, lean

  // A bow in depth keeps the outside tips back. Inside the stroke,
  // a little flutter travels from shoulder to tip.
  function brush(side,color,alpha,width,x0,y0,x1,y1,x2,y2) {
    const curl=.38*sin(phase+side*.34)
    for(let i=0;i<=steps;i++) {
      const s=i/steps, q=1-s
      const x=x0*q*q+2*x1*q*s+x2*s*s
      const y=y0*q*q+2*y1*q*s+y2*s*s
      const dx=(x1-x0)*q+(x2-x1)*s, dy=(y1-y0)*q+(y2-y1)*s
      const tooth=.055*sin(117*s+side*18*x0)+.046*sin(39*s+24*side*y2)
      const load=sin(PI*s)**.56*(1.41-1.03*s+tooth)
      const d=width*load/max(.01,Math.hypot(dx,dy))
      for(let edge=0;edge<2;edge++) {
        const u=d*(edge*2-1)
        const a=x-dy*u, b=y+dx*u
        const wing=side ? min(1,a*.16) : 0
        const lift=wing*(curl-.14*side+lean*side+open*1.8)+.11*sin(phase+wing*5)
        const span=side ? side*(a+open*(2.2+.3*a)) : a
        point.copy(base)
          .addScaledVector(right,span*size)
          .addScaledVector(up,(b+lift+open*open+(side?0:2.4*open))*size)
          .addScaledVector(near,(1.4*wing*wing+.18*b+.29*side*wing)*size)
        data[count++]=point.x
        data[count++]=point.y
        data[count++]=point.z
        data[count++]=s
        data[count++]=edge
        data[count++]=color[0]
        data[count++]=color[1]
        data[count++]=color[2]
        data[count++]=alpha*opacity
      }
    }
  }

  function wing(sign,preview,finish) {
    const tip=1.86+.26*sign+.59*sin(phase-1.13+sign*.32)
    const back=preview ? jade : yolk
    const light=preview ? mint : cream
    // A tucked shoulder opens into a fan of three flight feathers.
    brush(sign,ink,.98,.74,1.12,-.83,1.72,1.22,4.88,1.44)
    brush(sign,ink,.94,.44,2.55,.74,4.67,1.31,6.27,tip+.31)
    brush(sign,ink,.89,.4,1.34,-.76,2.13,-.97,3.69,-.52)
    brush(sign,jade,1,.53,1.43,-.62,2.04,.56,4.62,.24)
    brush(sign,jade,1,.36,1.55,-.54,2.05,-.75,3.58,-.42)
    brush(sign,back,1,.43,1.19,-.75,1.51,1.38,4.65,1.65)
    brush(sign,back,1,.46,2.18,.86,4.14,.96,6.52,tip+.46)
    brush(sign,light,1,.235,1.58,-.26,1.72,1.17,4.02,1.5)
    brush(sign,light,1,.17,2.64,1.31,5.16,1.33,6.31,tip+.54)
    if (preview) return
    brush(sign,jade,.97,.23,2.64,.55,4.35,.21,5.98,tip-.79)
    brush(sign,mint,.9,.13,2.15,-.2,3.19,.27,4.97,.35)
    brush(sign,mint,.93,.07,1.97,-.47,2.65,-.47,3.44,-.53)
    brush(sign,light,.98,.18,2.13,.79,4.41,.41,5.68,tip-.43)
    brush(sign,light,.99,.091,1.56,.98,2.71,1.86,3.76,1.66)
    brush(sign,back,.97,.084,3.66,1.95,5.76,1.73,6.84,tip+.93)
    brush(sign,jade,.94,.13,1.68,-.93,2.01,-1.16,2.88,-1.21)
    brush(sign,light,.92,.089,4.23,.57,5.34,.71,6.48,tip-.21)
    if (finish) {
      brush(sign,light,1,.18,.31,-.82,1.35,-.78,2.54,-.48)
      brush(sign,back,1,.14,.1,-1.03,1.55,-.01,2.82,-.74)
    }
    if (open>0) {
      // A few fibres leave the brush when the wrist whips it back up.
      for (let j=0;j<5;j++) {
        const x=.8+j*.81, y=.22*j+1.5*sin(j*8+sign)*open
        brush(sign,j%2 ? mint : cream,.93,.08,x,y,x+.84,y+.11,x+1.94,y+open)
      }
    }
  }

  // Over the studio the two halves meet again in Rook's painted bird.
  function heron() {
    brush(0,ink,.98,.51,-1.42,-.73,-.11,-1.26,1.48,-.57)
    brush(0,jade,1,.12,-.15,-1.05,-.84,-1.59,-2.22,-1.63)
    brush(0,mint,1,.09,.12,-1.08,-.52,-1.59,-1.7,-1.94)
    brush(0,ink,1,.35,-.36,-1,1.13,-.36,-.23,.55)
    brush(0,ink,1,.34,-.11,.27,-.79,1.61,.64,1.22)
    brush(0,cream,1,.32,-1.32,-.74,-.14,-1.18,1.47,-.56)
    brush(0,mint,1,.2,-.28,-.86,1.04,-.37,-.26,.52)
    brush(0,cream,1,.18,-.1,.25,-.68,1.51,.62,1.21)
    brush(0,ink,.98,.15,-1.08,1.54,-.48,1.6,.28,1.42)
    brush(0,cream,1,.09,-1.18,1.72,-.49,1.7,.38,1.39)
    brush(0,cream,1,.232,-.34,1.1,.21,1.58,.69,1.23)
    brush(0,yolk,1,.147,.41,1.22,.9,1.19,1.85,.97)
    brush(0,ink,.99,.09,.16,1.34,.33,1.39,.46,1.33)
  }

  // On a blind bend the opposite street is often still out of shot when
  // it's time to bank. Leave a short sweep of paint on the exit side.
  function bend(course,i,age,distance) {
    if (!i || !course[i+1]) return
    point.subVectors(course[i].point,course[i-1].point).normalize()
    const turn=ramp(.18,.41,1-ahead.dot(point))
    const a=turn*ramp(.22,.4,Math.abs(lean))*ramp(18,32,distance)*ramp(.08,.34,age)
    if (a<.015) return
    const s=lean<0?1:-1
    const x=10.41+.31*sin(phase*1.72)
    const y=.5+2.6*ahead.dot(up)
    brush(s,ink,a,.29,4.88,.06,7.2,-.98,x+.49,y-.08)
    brush(s,yolk,a,.19,4.76,.25,7.2,-.92,x+.51,y+.09)
    brush(s,cream,a,.093,6.72,-.13,8.36,-.32,x+.62,y+.09)
    brush(s,yolk,a,.17,x-1.24,y+.69,x-.6,y+.08,x+.61,y+.06)
    brush(s,cream,a,.13,x-1.29,y-1.34,x+.13,y-.5,x+.63,y+.1)
  }

  function pair(camera,run,i,order) {
    const {course,t,passed}=run
    if (!course[i]) return
    const preview=order>0, finish=i===course.length-1
    const age=t-passed
    if (order<0 && age>.63) return
    base.copy(course[i].point)
    phase=t*2.82+3.71*i
    base.y+=.17*sin(phase*.6)
    ahead.subVectors(course[i+1]?.point||course[0].point,base).normalize()
    lean=-.49*ahead.dot(right)
    open=order<0 ? ramp(0,.44,age) : 0
    base.addScaledVector(ahead,open*3.3)
    const distance=camera.position.distanceTo(base)
    // At the far end of the avenue the tips still clear her outstretched
    // arms. On the approach the wings regain their full sense of scale.
    const small=.72*max(1,distance/90), full=max(1,distance/52)
    size=finish?1.11:.91
    if (preview) {
      size*=small
      opacity=.66*(1-ramp(99,154,distance))
      // Two marks can line up exactly when looking down a long street.
      point.subVectors(course[run.mark].point,camera.position)
      const depth=point.length()
      offset.subVectors(base,camera.position).normalize().sub(point.normalize())
      const gap=Math.hypot(offset.dot(right),2.3*offset.dot(up))*min(52,depth)
      opacity*=ramp(5.3,9.6,gap)
    } else if (order===0) {
      const wake=ramp(0,.19,age)
      size*=small+(full-small)*wake
      opacity=(.66+.34*wake)*(1-ramp(115,145,distance))
    } else {
      size*=full
      opacity=1-ramp(.05,.49,age)
    }
    if (opacity<.01) return
    wing(-1,preview,finish)
    wing(1,preview,finish)
    if (finish && !preview) heron()
    if (!order) bend(course,i,age,distance)
  }

  function draw(camera,run) {
    count=0
    right.set(1,0,0).applyQuaternion(camera.quaternion)
    up.set(0,1,0).applyQuaternion(camera.quaternion)
    near.set(0,0,1).applyQuaternion(camera.quaternion)
    pair(camera,run,run.mark+1,1)
    pair(camera,run,run.mark,0)
    pair(camera,run,run.mark-1,-1)
    mesh.visible=count>0
    if (!count) return
    geometry.setDrawRange(0,count/(stride*2*(steps+1))*steps*6)
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0,count)
    buffer.needsUpdate=true
  }
  return {draw,hide(){mesh.visible=false}}
}
