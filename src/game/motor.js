import { Vector3, MathUtils } from 'three'
import { geometry } from './motion/geometry.js'
import { body } from './motion/body.js'
import { wallRide } from './motion/bank.js'
import { awning } from './motion/awning.js'
import { strand } from './motion/strand.js'
import { parkour } from './motion/parkour.js'
import { water } from './motion/water.js'
import { winds } from './motion/wind.js'

const G = 23.5
const { clamp } = MathUtils
const home = new Vector3(-1.5,0,13.5)
const flat = v => Math.hypot(v.x,v.z)
const onFoot = state => state === 'ground' || state === 'land'
const pace = input => input.walk ? 2.55 : input.run ? 17.4 : 7.6

export function createMotor(ctx) {
  const geo = geometry(ctx,home)
  const waterAt = ctx.crossing ? ctx.waterAt || ((x,z) => z < -135 && z > -662) : null
  const {wind,leaving,boundary} = winds(ctx)
  const feet = body(geo,waterAt,leaving)
  const p = new Vector3(), v = new Vector3(), ride = new Vector3()
  const grade = new Vector3(), toeGrade = new Vector3()
  const nearby = [], contact = {y:0,grade:null,stairs:false}
  const beam = new Vector3(), along = new Vector3()
  const action = {mode:'ground', age:0, velocity:v, hand:0, anchor:null,
    wall:null, support:null, grade:null, sample:null, impact:0, tension:0, dive:false, touchdown:Infinity, rise:0, crest:0,
    boundary:false, ascent:null, hoist:null, holdDist:0, releaseRise:0}
  const motor = {position:p, velocity:v, yaw:Math.PI, runSpeed:0, action, reset, step, cast:geo.cast}
  const river = waterAt && water(waterAt,feet,p,v,action)
  const canopy = awning(geo,p,v)
  const rope = strand(geo,feet,p,v,action)
  const ascent = wallRide(geo,feet,p,v,action,rope)
  const walls = parkour(geo,feet,p,v,action,wind)
  const intent = new Vector3(), heading = new Vector3(), forward = new Vector3()
  const course = new Vector3(), delta = new Vector3()
  const launch = new Vector3(), deck = new Vector3()
  const overhead = new Vector3(), blockedCourse = new Vector3()
  let pushOff, shoulder, lastYaw, lastPitch, aiming, stepDown
  let blocked, apex, braced, heldDive, dropping, faceTime, lastFace
  let support, grace, buffer, leapTime, wallWait, lastJump, lastGrip, pushing, recast, toe

  function mode(name) {
    lastFace = null
    stepDown = false
    if (name !== 'jump') pushOff = shoulder = null
    if (name !== 'wall') action.lip = null
    if (name !== 'wall' && name !== 'vault') action.wall = action.ironwork = null
    if (name !== 'land' && name !== 'swim') action.impact = 0
    if (name !== 'vault') action.rise = action.crest = 0
    action.mode = name
    action.age = 0
  }

  function reset(position=home,yaw=Math.PI,start=0) {
    if (Array.isArray(position)) p.fromArray(position)
    else p.copy(position)
    v.set(0,0,0)
    motor.yaw = yaw
    motor.runSpeed = grace = buffer = wallWait = pushing = recast = 0
    braced = 0
    heldDive = dropping = toe = false
    leapTime = 100
    lastYaw = lastPitch = null
    aiming = 0
    launch.set(0,0,0)
    lastJump = lastGrip = blocked = false
    feet.reset()
    geo.update(start,p)
    river?.reset()
    feet.separate(p)
    // A requested start can be buried between several stacked roof caps.
    if (!feet.clear(p.x,p.y,p.z)) p.y = feet.below(p.x,1e4,p.z)?.y ?? p.y
    support = feet.below(p.x,p.y+.055,p.z,.11)
    if (support) {
      p.y = support.y
      v.set(support.vx,support.s?.vy || 0,support.vz)
    }
    rope.release()
    rope.reset()
    canopy.clear()
    ascent.clear()
    walls.reset()
    const swimming = river?.contact()
    if (swimming) {
      support = null
      v.set(0,0,0)
    }
    mode(swimming ? 'swim' : support ? 'ground' : 'air')
    apex = p.y
    action.ironCast = null
    action.drop = action.catchSpeed = 0
    action.catchAge = Infinity
    action.clearance = support || swimming ? 0 : 150
    action.impact = 0
    action.wetTouch = false
    river?.observe()
    platform()
    action.dive = action.boundary = action.windup = false
    action.touchdown = Infinity
  }

  function face(x,z,dt) {
    if (Math.abs(x)+Math.abs(z) < .02) return
    const turn = Math.atan2(x,z)-motor.yaw
    const error = Math.atan2(Math.sin(turn),Math.cos(turn))
    motor.yaw += clamp(error*(1-Math.exp(-23*dt)),-14*dt,14*dt)
  }

  function takeOff(vertical) {
    v.y = vertical
    toe = false
    launch.copy(v)
    support = null
    grace = buffer = leapTime = 0
    mode('jump')
  }

  function jump(grip,run) {
    const x = support?.vx || 0, z = support?.vz || 0
    const speed = Math.hypot(v.x-x,v.z-z)
    const go = flat(intent) > .05
    const kick = grip ? (run ? 25 : 19) : go ? (run ? 19 : 12.5) : speed
    if (grip || go) {
      const carry = Math.max(speed,kick)
      // During a quick touchdown, continue the arc through the next step.
      if (grip && speed > 10 && (v.x-x)*heading.x+(v.z-z)*heading.z > speed*.75) {
        v.x = x+(v.x-x)*carry/speed
        v.z = z+(v.z-z)*carry/speed
      } else {
        v.x = x+heading.x*carry
        v.z = z+heading.z*carry
      }
    }
    const lift = grip ? (run ? 22 : 18) : go ? (run ? 24.5 : 21) : 18.5
    takeOff(lift+(support?.s?.vy || 0))
  }

  function catchWall(contact,walking=false,planted=false,press=intent,flow=false) {
    if (dropping || wallWait > 0 || !walls.catchWall(contact,press,buffer > 0,walking,planted,flow)) return false
    rope.release()
    support = null
    braced = pushing = grace = buffer = 0
    motor.yaw = Math.atan2(-action.wall.x,-action.wall.z)
    if (walls.short() || walls.canVault()) mode('vault')
    else mode('wall')
    return true
  }

  // The planted foot can be across a ridge before the pelvis. Sample the
  // heel or toe separately there. The result is reused on the next call.
  function sample(x,z) {
    const floor = feet.below(x,p.y+1,z,2,.055)
    if (!floor) return null
    contact.y = floor.y
    contact.grade = geo.grade(floor.s,x,toeGrade)
    contact.stairs = !!floor.s?.stairs
    return contact
  }

  function nearSlope() {
    for (const s of geo.query(p.x-.62,p.z-.62,p.x+.62,p.z+.62,nearby,p.y-1,p.y+1))
      if (s.player && (s.slope || s.stairs) && Math.abs(geo.top(s,p.x,p.z)-p.y) < 1 &&
          geo.overlap(s,p.x,p.z,.62)) return true
    return false
  }

  function platform() {
    const s = support?.s
    // A capsule can be supported slightly off the centre of a narrow
    // rail. Give the feet the actual tread line, even at a change of grade.
    if ((s?.tag === 'bridge' || s?.tag === 'handrail') && s.w < .68 && s.d > 2.1 && !s.r) {
      const cross = (s.x-p.x)*s.cos-(s.z-p.z)*s.sin
      // Signed distance to the splice collar at the nearer segment end.
      const d = (p.x-s.x)*s.sin+(p.z-s.z)*s.cos
      action.beam = beam.set(s.cos*cross,0,-s.sin*cross)
      action.beamAxis = along.set(s.sin,0,s.cos)
      action.beamRadius = s.w*.5
      action.beamJoint = (d<0?-1:1)*(s.d*.5-.004-Math.abs(d))
    } else {
      action.beam = action.beamAxis = null
      action.beamRadius = 0
      action.beamJoint = null
    }
    action.grade = geo.grade(s,p.x,grade)
    action.sample = support && (action.grade || nearSlope()) ? sample : null
    if (s?.dynamic) {
      action.support = ride.set(support.vx,s.vy,support.vz)
      deck.set(s.x,s.yaw,s.z)
    } else action.support = null
  }

  function follow(dt) {
    const s = support.s
    const dx = s.x-deck.x, dz = s.z-deck.z
    if (dx*dx+dz*dz > (dt*30)**2) return
    // Axis-aligned traffic boxes swap their width and depth at turns.
    // Recover the small relative turn between the two roof frames.
    const angle = s.yaw-deck.y
    const yaw = angle-Math.round(angle/(Math.PI/2))*(Math.PI/2)
    const c = Math.cos(yaw)-1, q = Math.sin(yaw)
    const x = p.x-deck.x, z = p.z-deck.z
    const vx = (dx+x*c+z*q)/dt, vz = (dz+z*c-x*q)/dt
    v.x += vx-support.vx
    v.z += vz-support.vz
    support.vx = vx
    support.vz = vz
  }

  function straight(input) {
    return input.y === 1 && !input.x && !input.walk && !input.jump && !input.dive &&
      !input.dx && !input.dy && aiming <= 0 && !action.boundary
  }

  // The elevated railway piers have a wider plinth. Only help on a
  // square approach. Keep the requested direction for aim and facing.
  function passPier(input,rising) {
    const hx = heading.x, hz = heading.z
    if (!straight(input) || support.s?.dynamic || p.y >= 0 || Math.max(Math.abs(hx),Math.abs(hz)) < .994) return
    const top = p.y+(rising ? 13 : 1.69)
    for (const s of geo.query(p.x-5,p.z-5,p.x+5,p.z+5,nearby,p.y-.01,top)) {
      if (s.tag !== 'rail' || s.roof || s.dynamic || !s.player || s.h < 4 || s.yaw || Math.max(s.w,s.d) > 1.2) continue
      const base = nearby.find(q => q.tag === 'prop' && q.x === s.x && q.z === s.z && q.player && !q.dynamic)
      if (!base) continue
      const dx = s.x-p.x, dz = s.z-p.z
      if (rising) {
        // On the plinth the shaft can pin an upward launch against the
        // underside of the tracks. Tuck around the nearer edge as we rise.
        if (support.s !== base || !nearby.some(q => q.tag === 'rail' && q.roof && q.player &&
          q.minY > p.y+3 && geo.overlap(q,s.x+hx*2,s.z+hz*2,.01))) continue
        const hit = geo.overlap(s,p.x,p.z,.36)
        if (!hit || hit.nx*hx+hit.nz*hz > -.994) continue
        const offset = hit.nz*dx-hit.nx*dz
        const width = (Math.abs(hit.nz)*s.w+Math.abs(hit.nx)*s.d)*.5
        const tuck = (Math.sign(offset) || 1)*(width+.37)-offset
        const x = p.x-tuck*hit.nz, z = p.z+tuck*hit.nx
        if (feet.clear(x,p.y,z)) shoulder = new Vector3(x,0,z)
        return
      }
      const ahead = dx*hx+dz*hz, offset = dx*hz-dz*hx
      if (ahead < 1.2 || ahead > 4.45 || v.dot(heading) < .87*flat(v)) continue
      const width = (Math.abs(hz)*base.w+Math.abs(hx)*base.d)*.5
      const depth = (Math.abs(hx)*base.w+Math.abs(hz)*base.d)*.5
      const need = width+.38-Math.abs(offset)
      const bend = need/Math.max(.03,ahead-depth-.35)
      // Leave glancing blows, late approaches and crowded passages alone.
      if (need < .03 || bend > .48 || need < .31 && Math.abs(v.x*hz-v.z*hx) < .02) continue
      if (nearby.some(q => q !== s && q !== base && !q.dynamic && q.player && q.maxY > p.y+.235 &&
        geo.overlap(q,s.x-hx*1.7,s.z-hz*1.7,2.65))) continue
      const hand = Math.sign(offset) || 1
      if (!feet.clear(s.x-hz*hand*(width+.39),p.y,s.z+hx*hand*(width+.39))) continue
      delta.set(hx-hz*hand*bend,0,hz+hx*hand*bend).setLength(pace(input))
      return
    }
  }

  // Repeated pushes into a flat face can rebuild a sideways run after
  // the impact. Keep a slow slide and release it near the end of the face.
  // The normal response to traffic and movement on a vehicle stay intact.
  function dampSlide({s,nx,nz},input) {
    const inward = -nx*heading.x-nz*heading.z
    const side = Math.abs(nx*s.cos-nz*s.sin)
    if (inward <= .968 || s.r || side > 1e-6 && side < .999999) return 0
    const width = side > .5 ? s.d : s.w
    const along = intent.x*nz-intent.z*nx
    const edge = width*.5-Math.sign(along)*((p.x-s.x)*nz-(p.z-s.z)*nx)
    if (width < .7 || edge <= .24) return 0
    const press = MathUtils.smoothstep(inward,.968,.995)*MathUtils.smoothstep(edge,.24,.6)*
      (1-MathUtils.smoothstep(Math.abs(input.x || 0)/Math.max(.05,flat(intent)),0,.18))
    const stride = Math.abs(along)*pace(input)
    const limit = stride-press*Math.max(0,stride-.4)
    const tangent = clamp(v.x*nz-v.z*nx,-stride,stride)
    if (!press || stride <= .4 || Math.abs(tangent) <= limit) return 0
    const slide = (tangent-clamp(tangent,-limit,limit))*MathUtils.smoothstep(faceTime,.15,.3)
    v.x -= nz*slide
    v.z += nx*slide
    return press
  }

  function walk(dt,input,grip) {
    const driver = support.s?.dynamic && support.s.tag === 'car' ? support : null
    if (driver) follow(dt)
    delta.copy(intent).multiplyScalar(pace(input))
    if (action.mode === 'ground' && (input.run || input.grip)) passPier(input,false)
    delta.x += support.vx-v.x
    delta.z += support.vz-v.z
    // Keep the first skid when touching down, then blend into the stride.
    const remaining = .35-action.age
    if (action.mode === 'land' && remaining > 0)
      delta.multiplyScalar(grip ? 0 : Math.min(1,1.4*dt/remaining))
    else {
      const braking = (v.x-support.vx)*delta.x+(v.z-support.vz)*delta.z < 0
      // Keep the response to a turn short at full stride. A fast stop
      // should still finish within a step of the edge.
      const drive = input.walk ? 28 : input.run ? 94 : 56
      const stop = Math.max(44,Math.min(146,8.3*Math.hypot(v.x-support.vx,v.z-support.vz)))
      delta.clampLength(0,dt*(braking ? Math.max(stop,drive) : drive))
    }
    v.add(delta)
    v.y = support.s?.vy || 0
    wind(p,v,dt,false,heading)
    const onLedge = support.s?.tag === 'parapet'
    const utility = support.s?.tag === 'duct' || support.s?.tag === 'condenser' || support.s?.tag === 'parked'
    const result = feet.move(p,v,dt,support,flat(intent) > .05 ? heading : null)
    support = result.support
    if (driver && support?.s === driver.s) {
      support.vx = driver.vx
      support.vz = driver.vz
    }
    const {side:hit,corner} = result
    const flow = !input.walk && !input.dive && action.mode === 'ground' && support && !support.s?.dynamic
    // Leave the first stride after landing and the initial impact alone.
    const blocker = flow && action.age >= .25 && hit && !corner && !blocked && !dropping && !input.jump && !input.grip &&
      input.y > 0 && aiming <= 0 ? hit.s : null
    faceTime = blocker && blocker === lastFace ? faceTime+dt : 0
    lastFace = blocker
    const pressure = faceTime > .15 ? dampSlide(hit,input) : 0
    const ledge = corner && walls.cornerStep(hit,corner,intent,delta)
    const facing = hit && hit.nx*intent.x+hit.nz*intent.z < -.54
    // In a tight corner the larger impulse can come from a glancing
    // blow. The other wall may be the one the player is pressing into.
    const other = corner?.s.tag === 'building' && (hit.s.tag === 'building' || hit.s.tag === 'prop') &&
      corner.nx*intent.x+corner.nz*intent.z < -.42
    if (hit && (facing || other || ledge === hit || ledge?.s.tag === 'freight') && !grip && !blocked && !dropping) {
      // A normal wall responds in .1 s. Wait for the landing to finish
      // and the feet to stay planted for .17 s before climbing a corner
      // or carrying forward input through the end of a dive.
      // A slow press can plant a foot for a vault or an awning climb.
      const stopped = action.mode === 'ground' && support && flat(v) < .18+.27*pressure
      braced = stopped ? braced+dt : 0
      pushing = facing ? pushing+dt : 0
      const planted = braced >= .17
      const pressing = !input.dive && pushing >= .1
      // Keep the stride from hood to windscreen without bracing twice.
      const hood = flow && hit.s.tag === 'parked' && support.s?.tag === 'parked' && hit.speed > 1.1
      if (planted && corner?.s.tag === 'building' && hit.s.tag === 'building' &&
          Math.abs(corner.nx*hit.nx+corner.nz*hit.nz) < .01) hit.pilaster = true
      if ((planted || pressing || hood) && facing && catchWall(hit,true,planted,intent,flow) ||
          planted && ledge && catchWall(ledge,true,true,delta) ||
          planted && other && catchWall({...corner,braced:true},true,true,intent,flow)) {
        heldDive = !!input.dive
        return
      }
    } else braced = pushing = 0
    if (!support) {
      if (onLedge && input.run && flat(v) > 4 && intent.lengthSq() > .25) takeOff(5.3)
      else {
        mode('air')
        stepDown = utility
      }
    }
    else {
      if (!onLedge && support.s?.tag === 'parapet' && !input.run) v.multiplyScalar(.36)
      motor.runSpeed = Math.hypot(v.x-support.vx,v.z-support.vz)
      if (action.mode === 'land' && remaining <= 0) mode('ground')
    }
  }

  // Steer by banking into a turn. Rotate the horizontal momentum, then
  // let line tension, gravity and the player's pumping set its magnitude.
  function steer(dt,amount,dive,grip,power,cruise) {
    if (amount < .04) return
    let speed = flat(v)
    // Lean into a long fall when the player holds a direction. Trade
    // vertical speed for forward speed without changing kinetic energy.
    if (!dive && !action.anchor && v.y < -15 && action.clearance > 58 &&
        action.drop > 5 && speed > 3 && v.dot(heading) > speed*.9) {
      const drive = clamp((grip ? 26 : 21)-speed,0,dt*16*amount)
      v.x += drive*v.x/speed
      v.z += drive*v.z/speed
      v.y = -Math.sqrt(Math.max(0,v.y*v.y-drive*(2*speed+drive)))
      speed += drive
    }
    // Bank in free flight after a release. Linear acceleration alone
    // barely changes the direction of a fast pass between towers.
    const glide = !grip && !dive && action.releaseRise > 0
    // A release can leave a whole block of fast, shallow flight. Carry
    // the swing's corner clearance through that coast while steering.
    if (glide && speed > 55 && action.catchAge < 5 && v.dot(heading) > speed*.94)
      ascent.skim(heading,speed)
    if ((grip || glide) && speed > (glide ? 12 : 2) &&
        v.x*heading.x+v.z*heading.z > (glide ? -.13*speed : 0)) {
      const dot = v.x*heading.x+v.z*heading.z
      const angle = Math.atan2(heading.x*v.z-heading.z*v.x,dot)
      const cap = glide ? 2.4 : action.anchor ? 3.8 : 3.55
      const yaw = clamp(angle*(glide ? 7 : 10),-cap,cap)*amount*dt
      const c = Math.cos(yaw), q = Math.sin(yaw)
      v.set(v.x*c+v.z*q,v.y,v.z*c-v.x*q)
      if (action.anchor && speed < (power ? 28 : 22)) {
        const drive = Math.min((power ? 28 : 22)-speed,dt*14*amount)
        v.x += drive*v.x/speed
        v.z += drive*v.z/speed
      }
      return
    }
    const dot = v.x*heading.x+v.z*heading.z
    const target = Math.max(grip ? 22 : dive ? 21 : cruise,speed)
    delta.copy(heading).multiplyScalar(target)
    delta.x -= v.x
    delta.z -= v.z
    delta.clampLength(0,dt*amount*(grip && dot <= 0 ? 112 : glide && dot < 0 ? 61 : dot < 0 || grip ? 32 : 19))
    v.add(delta)
  }

  function fly(dt,input,grip,pitch) {
    const {dive} = input
    const before = v.length()
    const amount = flat(intent)
    const steering = grip && input.locked ? 1 : amount
    // The toes can still touch a low parapet during the first few ticks
    // after takeoff. Finish the push-off once they have cleared its cap.
    if (toe && leapTime < .155 && v.y > 0 && launch.dot(heading) > 0) {
      v.x = launch.x
      v.z = launch.z
    }
    if ((action.anchor || action.ascent) && (!grip || buffer > 0)) {
      const release = !dive && !action.boundary && !action.ascent && !ascent.aiming() &&
        (input.gripUp || !input.grip || buffer > 0)
      ascent.clear()
      if (buffer > 0) {
        v.y = Math.max(6,v.y+6)
        v.addScaledVector(heading,2)
        buffer = 0
      }
      recast = grip ? .31 : 0
      if (release) rope.launch(heading,true)
      else rope.release()
      mode('air')
    }
    if (action.mode === 'jump' && action.age >= .32) mode('air')
    if (!grip || buffer > 0) ascent.clear()
    const rising = grip && ascent.guide(heading,input.run,dt)
    if (!rising && grip) ascent.align(heading)
    if (rising && action.anchor && action.mode !== 'swing') mode('swing')
    if (!action.anchor && action.mode === 'swing') mode('air')
    if (action.ironCast && (!straight(input) || heading.dot(action.ironCast) > -.98))
      pushOff = action.ironCast = null
    if (pushOff && leapTime > pushOff.span+.0001) pushOff = null
    const ready = grip && recast <= 0 && !rising && !pushOff && leapTime >= .1
    if (ready && ascent.approach(heading,input.run,steering)) mode('swing')
    if (ready && !action.anchor) {
      course.set(v.x,0,v.z).normalize()
      if (steering > .05 || flat(v) < 3) course.copy(heading)
      else course.lerp(heading,.28).normalize()
      if (rope.attach(dt,course,pitch,input.run)) mode('swing')
    }
    const gravity = dive ? G*2.15 : G
    // Retain the short-hop trajectory. A longer fall builds toward
    // terminal velocity with drag proportional to vertical speed squared.
    const falling = !action.anchor && !rising && v.y < -29
    const terminal = dive ? 108 : 105
    const drag = falling ? clamp((v.y*v.y-900)/(terminal*terminal-900),0,1) : 0
    v.y -= dt*gravity*(1-drag)
    // Leaving a low pipe on foot should not launch a jog into a sprint.
    // Restore free flight immediately at a roof edge or on a fresh cast.
    if (stepDown && (grip || dive || !feet.below(p.x,p.y,p.z,1.5,.02))) stepDown = false
    if (!rising) steer(dt,steering,dive,grip,input.run,stepDown ? pace(input) : 12)
    if (action.anchor && !rope.swing(dt,heading,steering,input.run,pitch,rising,ascent.aiming())) {
      if (rising || ascent.aiming()) rope.release(.12)
      else rope.launch(heading,false)
      mode('air')
    }
    if (dive) rope.cancel()
    else rope.follow(dt)
    if (dive) {
      // Dive gravity starts immediately. Keep the first push off a ledge
      // so a simultaneous jump and dive can clear the takeoff surface.
      if (leapTime >= .09 || flat(launch) < 5) v.y -= clamp(v.y+4,0,dt*190)
      // A hands-free dive brakes into a landing. Steer to carry speed.
      const brake = Math.exp(-1.1*(1-amount)*dt)
      v.x *= brake
      v.z *= brake
    }
    v.multiplyScalar(1-dt*.025)
    const limit = dive ? 57 : grip && input.run ? 52 : 44
    // A fast catch carries its surplus speed through subsequent throws.
    // A free fall may keep accelerating even after reaching cruise speed.
    const retention = action.catchAge < 5 && before > 55 ? 2.4 : 8
    const speed = falling ? Math.hypot(v.y,Math.min(limit,flat(v))) : limit
    v.clampLength(0,Math.max(limit,before-retention*dt,Math.min(114,speed)))
    ascent.ramp(heading,dt)
    canopy.rise(heading,G)
    wind(p,v,dt,true,heading)
    // Sweep the short tuck with the body. It carries no lateral
    // momentum into the cast and yields immediately to manual input.
    if (shoulder) {
      if (leapTime > .101 || !straight(input) || !grip || action.anchor || v.y < 12) shoulder = null
      else {
        delta.subVectors(shoulder,p).setY(0).multiplyScalar(1/Math.max(dt,.11-leapTime)).clampLength(0,v.y*.51)
        v.x = delta.x
        v.z = delta.z
      }
    }
    // A shallow outward arc lets the line take up on the next real
    // wall contact. Sweep every tick and leave the height to gravity.
    if (pushOff) {
      const back = 4.01*(leapTime-dt*.5)/pushOff.span
      v.x = launch.x-action.ironCast.x*back
      v.z = launch.z-action.ironCast.z*back
    }
    const {support:floor,side,impact,head} = feet.move(p,v,dt,false,steering > .05 ? heading : null,grip)
    if (shoulder || pushOff && side && !grip) v.x = v.z = 0
    toe = !!side && side.s.maxY-p.y < 1.2
    if (side || head) rope.cancel()
    if (grip && head) {
      blocked = true
      overhead.copy(p)
      blockedCourse.copy(heading)
      if (rising) ascent.block()
      recast = .48
      rope.release()
      mode('air')
    }
    if (grip && recast <= 0 && !head && !floor && !rising) {
      const prior = action.anchor
      if (ascent.enter(side,heading,input.run) && (prior !== action.anchor || !prior))
        mode(action.anchor ? 'swing' : 'air')
    }
    if (action.anchor && !rope.visible()) {
      rope.release(.13)
      mode('air')
    }
    if (river?.contact()) {
      ascent.clear()
      if (river.enter(dive)) {
        if (!action.anchor) mode('air')
      } else {
        rope.release()
        mode('swim')
        action.impact = action.splash
        motor.runSpeed = flat(v)
      }
      return
    }
    if (floor) {
      ascent.clear()
      rope.release()
      support = floor
      mode('land')
      action.impact = impact
      motor.runSpeed = Math.hypot(v.x-support.vx,v.z-support.vz)
    } else if (grip || blocked || dive || !catchWall(side)) {
      action.dive = !!dive
      action.touchdown = feet.touchdown(p,v,gravity,action)
    }
  }

  function climb(dt,grip,input) {
    // The line, a jump or a dive can interrupt even a mantle. Only a
    // deliberate jump kicks away. Releasing the wall simply lets go.
    if (walls.short() && (grip || buffer > 0)) {
      // Over a low ledge, launch in the chosen direction as on foot.
      v.set(0,0,0)
      jump(grip,input.run)
      wallWait = .16
    } else if (walls.short() && intent.dot(action.wall) > .2) {
      v.set(0,Math.min(0,v.y),0)
      mode('air')
      wallWait = .12
    } else if (grip) {
      if (action.mode === 'wall' && action.ironwork && straight(input) && intent.dot(action.wall) < -.98)
        action.ironCast = action.wall
      pushOff = walls.launch(heading,input.run,dt)
      const rise = input.run ? 22 : 18
      takeOff(pushOff ? Math.min(rise,pushOff.rise/pushOff.span+G*(pushOff.span+dt)*.5) : rise)
      wallWait = .33
    } else if (buffer > 0) {
      walls.rebound(heading)
      takeOff(18.5)
      wallWait = .33
    } else if (input.dive && !heldDive) {
      // A fresh dive lets go. Finish the fall before reaching again,
      // keeping the separate lockout for a deliberate kick or head hit.
      dropping = true
      v.y = -5
      mode('air')
      wallWait = .22
    } else if (action.mode === 'vault' && (!walls.covering() || intent.dot(action.wall) <= -.18)) {
      const floor = walls.vault(dt)
      if (floor === null) return
      support = floor
      v.set(0,0,0)
      if (floor && walls.short()) {
        v.copy(intent).multiplyScalar(pace(input)*.82)
        motor.runSpeed = flat(v)
      }
      if (floor && walls.covering()) pushing = .1
      mode(floor ? 'ground' : 'air')
    } else if (intent.dot(action.wall) > -.18) {
      if (walls.covering()) v.x = v.z = 0
      v.y = Math.min(v.y,0)
      mode('air')
      wallWait = .12
    } else if (walls.canVault()) mode('vault')
    else if (!walls.ascend(dt,intent,input.dive ? 0 : G)) {
      mode('air')
      wallWait = .19
    }
  }

  function swim(dt,input,grip,cast) {
    if ((buffer > 0 || grip && (cast || action.age >= .18)) && river.launchClear()) {
      jump(grip,input.run)
      v.y = Math.max(v.y,16.3)
      face(v.x,v.z,dt)
      return
    }
    const result = river.swim(dt,intent,input,wind,heading)
    if (walls.mount(result.side,intent)) {
      mode('vault')
      motor.yaw = Math.atan2(-action.wall.x,-action.wall.z)
    } else if (result.support && result.support.y > -22.2) {
      support = result.support
      mode('ground')
    } else {
      motor.runSpeed = flat(v)
      face(v.x,v.z,dt)
    }
  }

  function step(t,dt,input={},viewYaw=0,viewPitch=0) {
    if (!(dt > 0)) return
    if (river) {
      action.splashAge += dt
      action.wetTouch = false
    }
    action.catchAge += dt
    advance(t,dt,input,viewYaw,viewPitch)
    if (!action.ascent && action.mode !== 'jump') action.ironCast = null
    if (support || action.mode === 'swim' || action.wall) {
      apex = p.y
      action.clearance = 0
    } else {
      apex = v.y > 0 ? p.y : Math.max(apex,p.y)
      const near = feet.below(p.x,p.y+.03,p.z,151)
      const lead = v.y < 0 ? feet.below(p.x+v.x*.22,p.y+.03,p.z+v.z*.22,151) : null
      action.clearance = clamp(p.y-Math.max(near?.y ?? -22.2,lead?.y ?? -22.2),0,150)
    }
    // A visual cue only. Keep the jump and the first stride immediate.
    action.windup = !!input.run && !input.x && !input.y && !input.walk && !input.dive && !input.grip &&
      action.mode === 'ground' && !motor.runSpeed && support?.s?.tag === 'building' &&
      support.s.roof && !action.support && !action.sample
    action.drop = apex-p.y
    river?.observe()
  }

  function advance(t,dt,input,viewYaw,viewPitch) {
    if (!input.dive) {
      heldDive = false
      if (support || input.grip || input.jumpDown) dropping = false
    }
    geo.update(t,p,dt)
    // Carry the rider's relative stride through acceleration and stops,
    // including the frame in which they jump off the car.
    if (support?.s?.tag === 'tram') {
      v.x += support.s.vx-support.vx
      v.z += support.s.vz-support.vz
      support.vx = support.s.vx
      support.vz = support.s.vz
    }
    motor.runSpeed = 0
    action.age += dt
    action.touchdown = Infinity
    action.dive = false
    wallWait -= dt
    recast -= dt
    leapTime += dt
    buffer -= dt
    grace = support ? .11 : grace-dt
    const turned = lastYaw !== null && (viewYaw !== lastYaw || input.locked && viewPitch !== lastPitch)
    aiming = turned ? .14 : aiming-dt
    lastYaw = viewYaw
    lastPitch = viewPitch
    const x = input.x || 0, y = input.y || 0
    forward.set(-Math.sin(viewYaw),0,-Math.cos(viewYaw))
    intent.set(-forward.z*x+forward.x*y,0,forward.x*x+forward.z*y).clampLength(0,1)
    heading.copy(intent.lengthSq() > .0025 ? intent : forward).normalize()

    action.boundary = boundary(p,heading)
    const held = !!(input.grip || input.gripDown) && !input.gripUp && !input.dive && !action.boundary
    const cast = input.gripDown || (held && !lastGrip)
    // Under a reachable platform, let a forward press climb clear
    // before the held line launches. Keep explicit jumps available.
    const sheltered = held && !support?.s?.dynamic && walls.shelter(intent,!!support)
    // Once a cast hits a solid ceiling, keep walking and steering available.
    // Resume pulling when the player turns, moves clear or casts again.
    if (blocked && (!held || cast || sheltered || heading.dot(blockedCourse) < .95 ||
        Math.hypot(p.x-overhead.x,p.z-overhead.z) > 1.1)) {
      blocked = false
      recast = 0
    }
    // Keep a held line clear of the canvas until the feet have landed.
    // A new cast still interrupts the pull immediately.
    const grip = held && !blocked && !sheltered && (cast || !walls.covering())
    if (cast && !action.anchor) {
      recast = 0
      rope.release()
    }
    if (input.jumpDown || (input.jump && !lastJump)) buffer = .14
    lastJump = !!input.jump
    lastGrip = held
    if (action.mode === 'swim') {
      swim(dt,input,grip,cast)
      platform()
      return
    }
    if (action.lip && !action.wall) {
      // Between push-off and catch the player has no wall to kick.
      // If forward is released in mid-reach, arrest the outward spring
      // at the deck, then let go. Steering, a dive or a cast still wins.
      const catchOnly = action.lip.rail && !intent.lengthSq()
      if (!grip && !input.dive && (catchOnly || intent.dot(walls.normal) < -.18)) {
        if (!walls.cross(dt,G) || catchOnly && action.wall) {
          mode('air')
          wallWait = .19
        }
        platform()
        return
      }
      // A cancelled reach under canvas carries no automatic kick away.
      if (action.lip.tread && intent.dot(walls.normal) <= 0) v.x = v.z = 0
      mode('air')
      wallWait = .19
      dropping = !!input.dive
    }
    if (action.wall) {
      climb(dt,grip,input)
      if (action.wall && walls.curved()) face(-action.wall.x,-action.wall.z,dt)
      platform()
      return
    }

    walls.approach(support,intent)
    const ready = grip && support && feet.clear(p.x,p.y+.6,p.z)
    if (support && !support.s?.dynamic && (braced >= .17 || ready && flat(v) <= .18) && buffer <= 0 &&
        !blocked && !input.dive && wallWait <= 0 && walls.canvas(intent,G)) {
      support = null
      braced = pushing = grace = 0
      motor.yaw = Math.atan2(-walls.normal.x,-walls.normal.z)
      mode('wall')
      if (!walls.cross(dt,G)) mode('air')
      platform()
      return
    }
    if ((grace > 0 && buffer > 0) ||
        (ready && (cast || action.mode !== 'land' || action.age >= .10))) {
      const lip = support && (grip || intent.lengthSq() > .1) && canopy.start(heading)
      if (grip && support?.s?.tag === 'prop') passPier(input,true)
      jump(grip,input.run)
      if (lip) v.y = Math.max(v.y,canopy.speed)
    } else if (support && ctx.movers && (p.y < 0 || support.s?.tag === 'bridge' || support.s?.portal)) {
      const s = support.s
      const pressing = action.mode === 'ground' && !input.dive && !grip && intent.lengthSq() > .36 ? heading : null
      const lift = s?.dynamic && (s.portal || leaving(p,s)) ?
        feet.dismount(p,v,s,G,heading) :
        feet.hurdle(p,v,G,input.walk ? null : pressing,s?.dynamic ? null : pressing)
      if (lift) takeOff(lift)
    }
    if (onFoot(action.mode)) {
      walk(dt,input,grip)
      if (!action.wall) face(intent.x,intent.z,dt)
    } else {
      fly(dt,input,grip,viewPitch)
      if (action.ascent) {
        ascent.measure()
        motor.yaw = Math.atan2(-action.ascent.x,-action.ascent.z)
      } else if (!action.wall && !action.ironCast) face(v.x,v.z,dt)
    }
    platform()
  }

  reset()
  return motor
}
