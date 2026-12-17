// Going somewhere from the big map: in free roam only, to the nearest place
// to stand by the spot picked, a roof or the street, never inside a
// building or in the water, at rest, with the view behind. The player is
// put there as a restart puts them on the summit (play.js), and the course
// is off after, as after a finish, so no run starts from there: a run
// starts only from its own start, after a restart.
import { world, INSET, TILE } from '../courses/place.js'

// Whether the player may be moved now: in free roam, or before a run's
// clock has started (on the summit, the clock waiting) or after a run was
// given up. Never during a run, at its finish, or on a course a player
// made, nor while one is being made or loaded.
export function free({state, roaming=false, course=false}) {
  if (course) return false
  if (roaming) return true
  return state === 'idle' || state === 'ready' || state === 'left'
}

// Points round a spot, nearest first, as [dx, dz]: the spot, then rings
// `step` metres apart out to `reach`.
export function* around(step, reach) {
  yield [0,0]
  for (let r = step; r <= reach+1e-9; r += step) {
    const n = Math.max(6,Math.round(2*Math.PI*r/step))
    for (let i = 0; i < n; i++) {
      const a = 2*Math.PI*i/n
      yield [r*Math.cos(a),r*Math.sin(a)]
    }
  }
}

// Where the map's pin goes for a spot picked: the nearest point inside the
// city's edges and on dry land, as [x, z], or null when there is none
// within `reach` metres. `within(x, z, inset)`: the city's edges;
// `wet(x, z)`: the water, if any.
export function aim(x, z, {within, wet=null}, reach=800) {
  for (const [dx,dz] of around(8,reach)) {
    const px = x+dx, pz = z+dz
    if (within(px,pz,INSET+4) && !wet?.(px,pz)) return [px,pz]
  }
  return null
}

// How far round a body a floor must be level, and how level, in metres.
const SIDE = .7, LEVEL = .3

// A place to stand at or near (x, z), as [x, y, z] for the feet, or null:
// the highest floor there, not water nor moving, level a stride each way,
// with room for a body over it, inside the city's edges. `ground(x, z)`:
// the highest floor, {y, water, moving}, or null; `clear(x, y, z)`: room for
// a body standing at y.
export function landing(x, z, {ground, clear, within, wet=null}, reach=60) {
  for (const [dx,dz] of around(2,reach)) {
    const px = x+dx, pz = z+dz
    if (!within(px,pz,INSET) || wet?.(px,pz)) continue
    const floor = ground(px,pz)
    if (!floor || floor.water || floor.moving) continue
    const level = [[SIDE,0],[-SIDE,0],[0,SIDE],[0,-SIDE]].every(([sx,sz])=>{
      const by = ground(px+sx,pz+sz)
      return by && !by.water && Math.abs(by.y-floor.y) <= LEVEL
    })
    if (level && clear(px,floor.y+.02,pz)) return [px,floor.y+.02,pz]
  }
  return null
}

// Whether a streamed city has arrived round a point: every tile within
// `r` metres of it shown and solid, as the way to a course's start waits.
export function arrived(tiles, p, r=180) {
  for (const tile of tiles.values()) {
    const x0 = tile.i*TILE, z0 = tile.j*TILE
    const near = Math.max(x0-p.x,0,p.x-x0-TILE) < r && Math.max(z0-p.z,0,p.z-z0-TILE) < r
    if (near && tile.state !== 'shown' && tile.state !== 'solid') return false
  }
  return true
}

// Above everything the city builds, to look down for its highest floor.
const TOP = 800

// The city's own checks, from the game's collision, as the course maker
// asks them (courses/place.js).
export function grounds(ctx, motor) {
  const here = world(ctx,motor)
  const water = ctx.crossing ? ctx.waterAt : null, pond = ctx.pond
  return {
    within:here.within,
    clear:here.clear,
    wet:water ? (x,z) => water(x,z) : null,
    ground(x,z) {
      const floor = here.under(x,TOP,z)
      if (floor && pond?.at?.(x,z) && floor.y < pond.level) return {...floor,water:true}
      return floor
    }
  }
}
