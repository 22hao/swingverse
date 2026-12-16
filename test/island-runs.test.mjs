import test from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,BufferAttribute,Mesh,MeshBasicMaterial,PerspectiveCamera} from 'three'
import {runner,splitMode} from '../src/island/perf/runs.js'
import {SQUARE} from '../src/island/perf/chunks.js'

// Five squares along x, 64 m apart, each a run of 30 corners.
function squares(){
  const c=new Float32Array(5*SQUARE)
  for(let k=0;k<5;k++)c.set([30*k,30,64*k+32,5,32,46,64*k,0,64*k+64,64],k*SQUARE)
  return c
}
function context(multi,refuses=false){
  const calls=[]
  let error=0
  const gl={UNSIGNED_SHORT:5123,UNSIGNED_INT:5125,
    getExtension:name=>multi&&name==='WEBGL_multi_draw'?{multiDrawElementsWEBGL:(mode,counts,co,type,offsets,oo,n)=>{
      if(refuses){error=1281;return}
      calls.push(['multi',Array.from(counts.slice(0,n)),Array.from(offsets.slice(0,n)),type])}}:null,
    getError(){const e=error;error=0;return e},
    drawElements(mode,count,type,offset){calls.push(['one',count,offset])}}
  return {gl,calls}
}
// A camera at x looking down -z over the squares' row from 100 m off.
function camera(x,fov=20){
  const cam=new PerspectiveCamera(fov,1,1,2000)
  cam.position.set(x,20,140)
  cam.lookAt(x,20,0)
  cam.updateMatrixWorld()
  return cam
}
function mesh(){
  const g=new BufferGeometry()
  g.setIndex(new BufferAttribute(new Uint16Array(150),1))
  return new Mesh(g,new MeshBasicMaterial())
}
// What the renderer does round one draw.
function draw(m,cam,gl){
  m.onBeforeRender(null,null,cam,m.geometry)
  const r=m.geometry.drawRange
  gl.drawElements(4,r.count,gl.UNSIGNED_SHORT,2*r.start)
  const range=[r.start,r.count]
  m.onAfterRender(null,null,cam,m.geometry)
  return range
}

test('a squared mesh draws the run of each square in view, all in one draw',()=>{
  const {gl,calls}=context(true),runs=runner(gl),m=mesh(),on=new Uint8Array([1,1,1,1,1])
  runs.attach(m,squares(),on)
  assert.equal(runs.multi,true)
  // A narrow view of the middle square and its neighbours' edges: three
  // runs, each its own, in one draw.
  assert.deepEqual(draw(m,camera(160),gl),[30,90])
  assert.deepEqual(calls.pop(),['multi',[30,30,30],[60,120,180],5123])
  // Square 2 out of reach: the two others.
  on[2]=0
  draw(m,camera(160),gl)
  assert.deepEqual(calls.pop(),['multi',[30,30],[60,180],5123])
  // Put back for any other pass: the whole geometry.
  assert.deepEqual([m.geometry.drawRange.start,m.geometry.drawRange.count],[0,Infinity])
  // One square in view: a plain draw of it.
  on.fill(0);on[1]=1
  assert.deepEqual(draw(m,camera(160),gl),[30,30])
  assert.deepEqual(calls.pop(),['one',30,60])
  // A view of none of them draws nothing.
  on.fill(1)
  const away=camera(160);away.lookAt(160,20,400);away.updateMatrixWorld()
  assert.deepEqual(draw(m,away,gl),[0,0])
  // The next plain draw of another mesh is its own.
  gl.drawElements(4,12,gl.UNSIGNED_SHORT,0)
  assert.deepEqual(calls.at(-1),['one',12,0])
})

test('without the extension a page draws by reach, each run on its own',()=>{
  const {gl,calls}=context(false),runs=runner(gl,'view'),m=mesh(),on=new Uint8Array([1,1,0,1,1])
  runs.attach(m,squares(),on,[0,1,2,3,4].map(k=>({sphere:[64*k+32,5,32,46],members:[k]})))
  assert.deepEqual([runs.multi,runs.mode],[false,'reach'])
  draw(m,camera(160,90),gl)
  assert.deepEqual(calls.splice(0),[['one',60,0],['one',60,180]])
})

test('desktops draw by view; half of phones and tablets by view and half by reach, where the browser can draw several runs at once',()=>{
  assert.deepEqual(splitMode(null,false,.2),{mode:'reach',drawn:false})
  assert.deepEqual(splitMode('view',false,.2),{mode:'reach',drawn:false})
  assert.deepEqual(splitMode(null,true,.2),{mode:'view',drawn:true})
  assert.deepEqual(splitMode(null,true,.7),{mode:'reach',drawn:true})
  assert.deepEqual(splitMode('reach',true,.2),{mode:'reach',drawn:false})
  assert.deepEqual(splitMode('view',true,.7),{mode:'view',drawn:false})
  assert.deepEqual(splitMode('sideways',true,.7),{mode:'reach',drawn:true})
  // A desktop, with no coarse pointer: by view, uncounted, unless it asks.
  assert.deepEqual(splitMode(null,true,.7,false),{mode:'view',drawn:false})
  assert.deepEqual(splitMode('reach',true,.2,false),{mode:'reach',drawn:false})
  assert.deepEqual(splitMode(null,false,.2,false),{mode:'reach',drawn:false})
  assert.deepEqual(splitMode(null,true,.7,true),{mode:'reach',drawn:true})
  assert.equal(runner(context(false).gl,'view').mode,'reach')
})

test('by reach, a layer draws each larger ground on and in view, neighbours joined; anything else whole',()=>{
  const {gl,calls}=context(true),runs=runner(gl,'reach'),m=mesh(),on=new Uint8Array(5).fill(1)
  // Ground of squares 0 and 1, of 2 and 3, and of 4.
  const groups=[{sphere:[64,5,32,78],members:[0,1]},{sphere:[192,5,32,78],members:[2,3]},{sphere:[288,5,32,46],members:[4]}]
  runs.attach(m,squares(),on,groups)
  assert.equal(runs.mode,'reach')
  assert.deepEqual(draw(m,camera(160),gl),[0,120])
  assert.deepEqual(calls.pop(),['one',120,0])
  // The first ground out of reach: the second alone.
  on[0]=on[1]=0
  assert.deepEqual(draw(m,camera(160),gl),[60,60])
  // The first and the last: two runs, in one draw.
  on.fill(1);on[2]=on[3]=0
  draw(m,camera(160,90),gl)
  assert.deepEqual(calls.pop(),['multi',[60,30],[0,240],5123])
  // A mesh without larger ground draws whole.
  const whole=mesh()
  runs.attach(whole,squares())
  assert.deepEqual(draw(whole,camera(160),gl),[0,Infinity])
})

test('a browser that refuses a draw of several runs draws the page by reach, each run on its own',()=>{
  const {gl,calls}=context(true,true),runs=runner(gl,'view'),m=mesh()
  runs.attach(m,squares(),new Uint8Array(5).fill(1),[{sphere:[160,5,32,200],members:[0,1,2,3,4]}])
  assert.equal(runs.multi,true)
  draw(m,camera(160),gl)
  assert.deepEqual([runs.multi,runs.mode],[false,'reach'])
  assert.deepEqual(draw(m,camera(160),gl),[0,150])
  assert.deepEqual(calls.pop(),['one',150,0])
})
