import * as T from 'three'
import {size, pigments, brushes} from './swatches/brush.js'
import {surfaces} from './swatches/materials.js'
import {plates} from './budget.js'
import {alone, free} from './free.js'

// Linear RGBA measures tone, warmth, relief and gloss. 128 is neutral on all plates.
// share: the plates' share of their painted size (render/budget.js).
export function swatches(share = 1) {
  const stride = size * size * 4
  const pixels = new Uint8Array(stride * surfaces.length)
  const fields = pigments()
  surfaces.forEach((draw, layer) => {
    const page = new Uint8ClampedArray(pixels.buffer, layer * stride, stride)
    draw(brushes(page, fields, layer))
  })
  const {data, width, height} = plates({data: pixels, width: size, height: size, depth: surfaces.length}, share)
  // Painted here and held by nothing else: the full size goes back the
  // moment a smaller one takes its place, and what is kept as it reaches
  // the card (render/free.js, render/release.js).
  if (data !== pixels) free(pixels)
  const map = alone(new T.DataArrayTexture(data, width, height, surfaces.length))
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.colorSpace = T.NoColorSpace
  map.needsUpdate = true
  return map
}
