import {DataUtils,InterleavedBuffer,InterleavedBufferAttribute} from 'three'

// An Apple graphics card takes vertex fields in steps of four bytes. Where
// a field's step is another length (three 16-bit numbers, three bytes, one
// 16-bit key), the browser makes a second, padded copy of its whole buffer
// at the first draw, and keeps the first one beside it. Padded here instead,
// the buffer is used as it is, and a shader reads the same numbers from it.
// Other cards take the packed form, which is the smaller one.
// spent: told the array a padded copy has taken the place of.
export function padded(a,spent=null){
  const {array,itemSize,count}=a,bytes=array?.BYTES_PER_ELEMENT
  if(!array||a.isInterleavedBufferAttribute||a.isInstancedBufferAttribute||bytes*itemSize%4===0)return a
  const step=Math.ceil(bytes*itemSize/4)*4/bytes,out=new array.constructor(count*step)
  for(let i=0,j=0;j<out.length;j+=step)for(let k=0;k<itemSize;k++)out[j+k]=array[i++]
  spent?.(array)
  const buffer=new InterleavedBuffer(out,step).setUsage(a.usage)
  // The renderer asks the buffer, not the field, whether it holds half floats.
  // Read on this side, such a field gives their raw bits: it is only drawn.
  if(a.isFloat16BufferAttribute)buffer.isFloat16BufferAttribute=true
  const b=new InterleavedBufferAttribute(buffer,itemSize,0,a.normalized)
  b.name=a.name
  return b
}

// What is uploaded for a field, padded or not.
export const bufferOf=a=>a.isInterleavedBufferAttribute?a.data:a

// The island's far tier keeps the cell of the tile that hides it (a 16-bit
// float) as a field beside its colour (three bytes) and its surface (kind,
// glow and shade, three 16-bit floats). Padded, each of the three has room
// to spare: here the kind goes into the colour's fourth byte, glow, shade
// and the cell fill the surface's four places, and the cell's own field
// goes, four bytes a vertex. A colour of four numbers gives the material
// its other program (USE_COLOR_ALPHA), which reads them where they now are
// (render/wash.vert), the same numbers to the bit. A geometry whose kinds
// are not whole numbers from 0 to 255, or whose fields another shares
// (done), is left as it is. Returns whether it was folded.
export function folded(geometry,done=new Map(),spent=null){
  const {color,surface,cell}=geometry.attributes
  if(!cell?.isFloat16BufferAttribute||cell.itemSize!==1||!surface?.isFloat16BufferAttribute||surface.itemSize!==3||
    !(color?.array instanceof Uint8Array)||color.itemSize!==3||!color.normalized||color.isInterleavedBufferAttribute||
    [color,surface,cell].some(a=>done.has(a)||!(a.array instanceof Uint8Array||a.array instanceof Uint16Array)))return false
  const n=color.count,rgb=color.array,s=surface.array,c=cell.array
  for(let i=0;i<n;i++){
    const k=DataUtils.fromHalfFloat(s[3*i])
    if(!(k>=0&&k<=255&&Math.floor(k)===k)||Object.is(k,-0))return false
  }
  const tint=new Uint8Array(4*n),body=new Uint16Array(4*n)
  for(let i=0;i<n;i++){
    tint[4*i]=rgb[3*i];tint[4*i+1]=rgb[3*i+1];tint[4*i+2]=rgb[3*i+2];tint[4*i+3]=DataUtils.fromHalfFloat(s[3*i])
    body[4*i]=s[3*i+1];body[4*i+1]=s[3*i+2];body[4*i+2]=c[i]
  }
  for(const a of [color,surface,cell])spent?.(a.array)
  const colours=new InterleavedBuffer(tint,4).setUsage(color.usage),rest=new InterleavedBuffer(body,4).setUsage(surface.usage)
  rest.isFloat16BufferAttribute=true
  geometry.setAttribute('color',Object.assign(new InterleavedBufferAttribute(colours,4,0,true),{name:color.name}))
  geometry.setAttribute('surface',Object.assign(new InterleavedBufferAttribute(rest,3,0,false),{name:surface.name}))
  geometry.deleteAttribute('cell')
  return true
}

// Pads the fields of a geometry that is only drawn from here on. done: the
// fields padded so far, for those that geometries share. only: which fields.
// spent: told each array a padded copy has replaced, which nothing else may
// hold (a worker lets them go at once: render/free.js). The far tier's
// fields are folded first, where they can be (folded, above).
export function pad(geometry,done=new Map(),only=null,spent=null){
  if(geometry&&!only)folded(geometry,done,spent)
  if(geometry)for(const [name,a] of Object.entries(geometry.attributes)){
    if(only&&!only.includes(a))continue
    if(!done.has(a))done.set(a,padded(a,spent))
    const b=done.get(a)
    if(b!==a)geometry.setAttribute(name,b)
  }
}
