import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {free,resized,sent} from '../src/render/free.js'
import {pad,bufferOf} from '../src/render/pad.js'
import {packer,unpacker} from '../src/world/parcel.js'
import {release} from '../src/render/release.js'
import {shed} from '../src/render/trickle.js'
import {Layer} from '../src/island/build.js'

const MB = 1<<20
const held = () => process.memoryUsage().arrayBuffers
const moves = typeof ArrayBuffer.prototype.transfer === 'function'

test('a freed array gives its bytes back at once, without a collection',{skip:!moves},() => {
  const before = held(), a = new Float32Array(8*MB).fill(1)
  assert(held()-before >= 32*MB)
  assert.equal(free(a),32*MB)
  assert(held()-before < MB,'The store is gone while the array is still in hand')
  assert.equal(a.length,0)
  assert.equal(free(a),0,'Freed twice, nothing happens')
})

test('only an array that is the whole of its own store is freed',() => {
  const store = new Float32Array(16).fill(3)
  const part = store.subarray(4,8), shared = new Float32Array(new SharedArrayBuffer(64))
  assert.equal(free(part),0)
  assert.equal(free(shared),0)
  assert.equal(free(null),0)
  assert.equal(free([1,2,3]),0)
  assert.deepEqual([...store],new Array(16).fill(3),'Its neighbours are still read')
  assert.equal(shared.length,16)
})

test('a resized array holds what it held, and the old one is let go',() => {
  const a = Uint16Array.from([1,2,3,4])
  const longer = resized(a,6)
  assert(longer instanceof Uint16Array)
  assert.deepEqual([...longer],[1,2,3,4,0,0])
  if (moves) assert.equal(a.length,0)
  const shorter = resized(longer,2)
  assert.deepEqual([...shorter],[1,2])
  const part = new Float32Array([5,6,7,8]).subarray(1)
  assert.deepEqual([...resized(part,4)],[6,7,8,0],'A part of a store is copied')
  assert.deepEqual([...part],[6,7,8])
})

test('where a store cannot be moved, nothing is freed and a resize is a copy',async () => {
  const transfer = ArrayBuffer.prototype.transfer
  delete ArrayBuffer.prototype.transfer
  try {
    const old = await import('../src/render/free.js?without')
    const a = Float32Array.from([1,2,3])
    assert.equal(old.free(a),0)
    assert.deepEqual([...a],[1,2,3])
    assert.deepEqual([...old.resized(a,5)],[1,2,3,0,0])
    assert.deepEqual([...old.resized(a,2)],[1,2])
    assert.deepEqual([...a],[1,2,3])
  } finally { if (transfer) ArrayBuffer.prototype.transfer = transfer }
})

// Some walls, as a tile's builder draws them: more than a layer starts with room for.
function drawn() {
  const layer = new Layer({glass:1})
  for (let k = 0; k < 900; k++) {
    const at = layer.n
    layer.grow(4,6)
    for (let i = 0; i < 4; i++) {
      layer.pos.set([k+i,i*2.5,k%7],3*(at+i))
      layer.nrm.set([127,0,-127],3*(at+i))
      layer.col.set([k%256,i*60,9],3*(at+i))
      layer.srf.set([k/8,i/4,.5],3*(at+i))
      layer.uv.set([i/3,k/900],2*(at+i))
      layer.more.glass[at+i] = k
    }
    layer.idx.set([at,at+1,at+2,at,at+2,at+3],layer.ni)
    layer.n += 4
    layer.ni += 6
  }
  return layer
}
const fields = g => Object.fromEntries([['index',g.index],...Object.entries(g.attributes)].map(([k,a]) => [k,[a.array.constructor.name,a.itemSize,a.normalized,[...a.array]]]))

test('a layer made for the last time is the same geometry, and keeps none of its scratch',() => {
  const kept = drawn(), last = drawn()
  const before = held()
  const a = kept.geometry(), b = last.geometry(true)
  assert.deepEqual(fields(b),fields(a))
  assert.equal(b.attributes.position.count,3600)
  assert.equal(last.pos,null)
  assert.deepEqual(fields(kept.geometry()),fields(a),'One made without the word can be made again')
  if (moves) {
    const out = [b.index,...Object.values(b.attributes)].reduce((sum,x) => sum+x.array.byteLength,0)
    const scratch = [kept.pos,kept.nrm,kept.col,kept.srf,kept.uv,kept.idx,kept.more.glass].reduce((sum,x) => sum+x.byteLength,0)
    // Both layers' geometries and the kept layer's own scratch were made since: the last layer's scratch is not among them.
    assert(scratch > out/2)
    assert(held()-before <= 3*out+1024,`${held()-before} bytes held for ${out} of geometry`)
  }
})

test('a padded field\'s first array is handed to whoever lets it go',() => {
  const g = new T.BufferGeometry(), normal = Int16Array.from([1,2,3,4,5,6]), position = new Float32Array(6)
  g.setAttribute('position',new T.BufferAttribute(position,3))
  g.setAttribute('normal',new T.BufferAttribute(normal,3,true))
  const spent = []
  pad(g,undefined,null,a => spent.push(a))
  assert.deepEqual(spent,[normal],'Only the one a padded copy has replaced')
  assert.deepEqual([...g.attributes.normal.data.array],[1,2,3,0,4,5,6,0])
  free(spent[0])
  assert.deepEqual([...g.attributes.normal.data.array],[1,2,3,0,4,5,6,0])
})

// What a worker sends of a tile: a geometry, padded for the card or not.
function sentOver(pads) {
  const g = new T.BufferGeometry(), n = 30000
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(3*n).fill(2),3))
  g.setAttribute('normal',new T.BufferAttribute(new Int8Array(3*n).fill(5),3,true))
  g.setAttribute('surface',new T.Float16BufferAttribute(new Uint16Array(3*n).fill(7),3))
  g.setIndex(new T.BufferAttribute(new Uint32Array(n).fill(1),1))
  if (pads) pad(g,undefined,null,free)
  const {pack,transfer} = packer(), parcel = pack({solid:g},'island')
  const there = structuredClone(parcel,{transfer:transfer()})
  const u = unpacker()
  u.prepare(there)
  return u(there).solid
}

test('a worker\'s geometry gives its bytes back as each buffer reaches the card',{skip:!moves},() => {
  for (const pads of [false,true]) {
    const g = sentOver(pads), start = held()
    const buffers = [g.index,...Object.values(g.attributes)].map(bufferOf)
    assert.equal(!!g.attributes.normal.isInterleavedBufferAttribute,pads)
    let back = 0
    for (const b of buffers) {
      b.onUpload(sent)
      const array = b.array
      back += array.byteLength
      b.onUploadCallback()
      assert.equal(b.array,null)
      assert.equal(array.length,0)
      assert(start-held() >= back,`${start-held()} bytes back of the ${back} sent`)
    }
    assert(back >= 750000)
    assert.equal(g.attributes.position.count,30000,'What is drawn is still known')
  }
})

test('letting a scene go frees the padded copies made for it, and no array of the scene\'s own',() => {
  for (const way of [scene => release({scene,pads:true}),scene => shed(scene,{pads:true})]) {
    const scene = new T.Scene(), g = new T.BufferGeometry(), n = 6
    const own = {
      position:new Float32Array(3*n).fill(2),normal:new Int16Array(3*n).fill(5),color:new Uint8Array(3*n).fill(9),
      surface:new Uint16Array(3*n).fill(7),uv:new Float32Array(2*n).fill(1),index:Uint16Array.from([0,1,2,3,4,5])
    }
    g.setAttribute('position',new T.BufferAttribute(own.position,3))
    g.setAttribute('normal',new T.BufferAttribute(own.normal,3,true))
    g.setAttribute('color',new T.BufferAttribute(own.color,3,true))
    g.setAttribute('surface',new T.Float16BufferAttribute(own.surface,3))
    g.setAttribute('uv',new T.BufferAttribute(own.uv,2))
    g.setIndex(new T.BufferAttribute(own.index,1))
    scene.add(new T.Mesh(g,new T.ShaderMaterial({vertexColors:true})))
    way(scene)
    const made = ['normal','color','surface'].map(k => g.attributes[k].data.array)
    for (const a of [g.index,...Object.values(g.attributes)]) bufferOf(a).onUploadCallback?.()
    for (const k of ['position','normal','color','surface','uv']) assert.equal(bufferOf(g.attributes[k]).array,null,k)
    if (moves) for (const a of made) assert.equal(a.length,0,'A copy made for the card is given back')
    // Whoever built the mesh may still read what it built it from.
    assert.deepEqual([...own.position],new Array(3*n).fill(2))
    assert.deepEqual([...own.normal],new Array(3*n).fill(5))
    assert.deepEqual([...own.color],new Array(3*n).fill(9))
    assert.deepEqual([...own.surface],new Array(3*n).fill(7))
    assert.deepEqual([...own.uv],new Array(2*n).fill(1))
    assert.deepEqual([...own.index],[0,1,2,3,4,5])
  }
})
