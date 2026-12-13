import { Vector3, MathUtils } from 'three'
import { hooks } from './hooks.js'

const { clamp, smoothstep } = MathUtils

// A one-way rope constraint. Take up slack as we approach, pay in line
// under load, and keep the tangential velocity on release.
export function strand(geo,body,p,v,action) {
  const {pick,clear} = hooks(geo)
  const origin = new Vector3(), axis = new Vector3(), tangent = new Vector3()
  const course = new Vector3(), aim = new Vector3(), drift = new Vector3()
  let fast = 0
  let length, last, hand = 1, delay = 0
  let turn = 0, span, elapsed

  function reset() {
    drift.set(0,0,0)
    last = null
    hand = 1
    delay = 0
  }

  function cancel() {
    turn = action.releaseRise = 0
  }

  function release(wait=0) {
    cancel()
    if (action.anchor) {
      last = action.anchor
      hand = -action.hand
    }
    if (wait <= .31) drift.set(0,0,0)
    delay = wait
    action.hand = 0
    action.tension = 0
    action.anchor = null
    fast = 0
  }

  function attach(dt,heading,pitch,power) {
    delay -= dt
    if (delay > 0 && drift.lengthSq() > 0 && drift.dot(heading) < .72) delay = 0
    if (delay > 0) return false
    drift.set(0,0,0)
    origin.copy(p).y += 1.28
    const angle = clamp(pitch,-.93,.93)
    aim.copy(heading).multiplyScalar(Math.cos(angle)).y = -Math.sin(angle)
    const anchor = pick(origin,aim,v,last,hand,power,action.clearance)
    if (!anchor) {
      delay = .065
      return false
    }
    cancel()
    course.copy(heading)
    axis.subVectors(anchor,origin)
    length = axis.length()
    action.hand = axis.x*course.z-axis.z*course.x > 0 ? 1 : -1
    action.anchor = anchor
    catchSpeed()
    return true
  }

  function catchSpeed() {
    const speed = v.length()
    fast = smoothstep(speed,51,80)
    if (v.y < -49 && fast > 0 && action.catchAge > .68) {
      action.catchSpeed = speed
      action.catchAge = 0
    }
  }

  function hoist(point,heading) {
    origin.copy(p).y += 1.28
    if (!clear(origin,point)) return false
    release()
    if (heading) course.copy(heading)
    action.anchor = point.clone()
    action.hand = hand
    length = origin.distanceTo(point)
    if (v.y < -29) catchSpeed()
    return true
  }

  // On the way up, finish the pull as the line goes slack. Turn the
  // existing velocity through the arc over several ticks. Tapping an
  // unloaded line, falling away from one or dropping a wall grip earns
  // no lift. Release near the bottom for distance, later for height.
  function launch(heading,manual) {
    const speed = v.length(), across = Math.hypot(v.x,v.z)
    const angle = Math.atan2(v.y,across)
    const weight = smoothstep(action.age,.102,.285)*smoothstep(action.tension,.08,.54)*
      smoothstep(speed,13,31)*smoothstep(across,8,19)*smoothstep(angle,-.22,.195)
    const rush = smoothstep(speed,57,97)
    const limit = manual ? .99-.246*rush : .82-.24*rush
    const power = manual ? 1 : smoothstep(speed,24,40)
    const pull = power*weight*clamp((limit-angle)*.8,0,(manual ? .329 : .225)+.028*rush)
    const rise = speed*Math.sin(angle+pull)
    const travel = speed*Math.cos(angle+pull)
    release(manual ? 0 : coast(heading,rise,travel/Math.max(.001,across)))
    if (weight > 0) action.releaseRise = Math.max(0,rise)
    turn = pull
    span = .145+.032*rush
    elapsed = 0
  }

  function follow(dt) {
    if (!turn) return
    const a = 1-elapsed/span
    elapsed = Math.min(span,elapsed+dt)
    const b = 1-elapsed/span
    const angle = turn*((a*a-b*b)*1.5-.5*(a*a*a-b*b*b))
    if (elapsed === span) turn = 0
    const across = Math.hypot(v.x,v.z)
    if (across < 3) {
      turn = 0
      return
    }
    const c = Math.cos(angle), s = Math.sin(angle)
    const scale = Math.max(0,c-s*v.y/across)
    v.set(v.x*scale,v.y*c+across*s,v.z*scale)
  }

  function coast(heading,rise,scale) {
    if (action.age < .22 || course.dot(heading) < .4) return .12
    // Leave space for the upswing. Allow a deliberate recast or a turn
    // to interrupt the coast. Look far enough ahead to clear the next
    // roof, without throwing again while the feet are still near this one.
    drift.copy(heading)
    const free = clamp((rise+5)/23.5,.22,1.08+.19*smoothstep(v.length(),55,90))
    const lead = free+.32
    const steps = Math.ceil(lead/.09)
    let wait = free
    for (let i=2; i<=steps; ++i) {
      const t = i*lead/steps
      const x = p.x+t*v.x*scale, z = p.z+t*v.z*scale
      const y = p.y+t*(rise-11.75*t)
      const floor = body.below(x,y+9,z,24,1.35)
      const gap = y-(floor?.y ?? -22.2)
      if (gap < 15 && !(t < .55 && rise > 15 && gap > 3)) {
        const early = Math.max(.135,t-.5)
        wait = Math.min(wait,early+(free-early)*smoothstep(gap,4,15))
        if (wait <= .135) break
      }
    }
    return wait
  }

  function visible() {
    origin.copy(p).y += 1.28
    return clear(origin,action.anchor)
  }

  function swing(dt,heading,steer,powered,pitch,rising,approach) {
    const {anchor,age} = action
    origin.copy(p).y += 1.28
    axis.subVectors(anchor,origin)
    const ahead = axis.dot(course), dist = axis.length()
    if (dist < 4 || axis.y < .95 || !clear(origin,anchor)) return false
    const across = Math.hypot(v.x,v.z)
    const over = ahead < -clamp(.43*across,8,19)
    if (!rising && !approach && ahead < 1 && across > 52 && v.y > -25 &&
        axis.y < .42*dist) return false
    if (!rising && age > .23 && steer > .6 && course.dot(heading) < -.25) return false
    if (!rising && age > .35 && (over || age > 2.45 || (v.dot(course) < 0 && age > 1))) return false
    axis.multiplyScalar(1/dist)
    // A short remaining drop preloads the line for a late catch.
    const time = action.clearance/Math.max(1,-v.y)
    const urgency = fast*(1-smoothstep(time,.08,.34))
    const taut = smoothstep(age+.055*urgency,.066-.056*fast,.18-.092*fast)
    // Pump along the swing plane. Steering across that plane changes the
    // orbit, including around the corners of buildings.
    tangent.copy(course).lerp(heading,steer)
    tangent.addScaledVector(axis,-tangent.dot(axis))
    tangent.multiplyScalar(1/Math.max(.48,tangent.length()))
    if (tangent.y < 0) tangent.y *= .3
    const power = (powered ? 5.8 : 3.4)+14*(1-smoothstep(across,15,powered ? 43 : 36))
    if (!rising) v.addScaledVector(tangent,power*taut*dt)

    // Keep a little daylight beneath the boots when the bottom of a long
    // arc would hit asphalt or a low roof. Only reel toward the real grip.
    const lead = .52
    const floor = body.below(p.x+lead*v.x,p.y+10,p.z+lead*v.z)
    const near = body.below(p.x,p.y+1,p.z)
    const surface = Math.max(floor?.y ?? -20,near?.y ?? -20)
    const low = clamp((surface+7-p.y-v.y*lead)/5,0,1)
    // While under tension, the lower arc bends more gently than free
    // fall. Check for narrow obstacles between here and the next rooftop.
    let hazard = 0
    for (let i=2; i<=4 && hazard<1; ++i) {
      const t = .23*i
      const y = p.y+t*(v.y-7*t)
      const roof = body.below(p.x+t*v.x,y+13,p.z+t*v.z,25,1.2)
      if (roof) hazard = Math.max(hazard,1-smoothstep(y-roof.y,1,5))
    }
    const lift = smoothstep(axis.y,.08,.58)
    const drive = (powered ? 19 : 11)-clamp(pitch,-.82,.84)*6+Math.max(0,-pitch)*6
    const takeUp = Math.max(drive+(31-drive)*low,38*hazard)
    const reel = rising || approach ? (powered ? 34 : 25)*taut :
      takeUp*lift*smoothstep(ahead,-12,5)*taut
    length = Math.max(3,dist-.75,Math.min(length,dist)-reel*dt)
    const radial = v.dot(axis)
    const side2 = Math.max(0,v.lengthSq()-radial*radial)
    // Solve the sphere at the end of this step. Only the radial component
    // may change. Limit the first catch so a fast dive rounds into the arc.
    const radius = Math.sqrt(Math.max(0,length*length-side2*dt*dt))
    const base = Math.min(powered ? 175 : 150,84+side2/dist)
    const reserve = v.y < 0 ? Math.min(1400,v.y*v.y/Math.max(4,action.clearance-7)) : 0
    const cap = base+fast*(Math.max(260+side2/dist,reserve)-base)
    const load = clamp((dist-radius)/dt-radial,0,dt*cap)*taut
    const work = -load*(2*radial+load)
    v.addScaledVector(axis,load)
    // Feed part of the kinetic energy absorbed by a stretched line back
    // into the swing plane. Bound the pump to round out the turn.
    if (fast && work > 0 && v.y < 0 && !rising && !approach) {
      tangent.copy(course).lerp(heading,steer)
      tangent.addScaledVector(axis,-tangent.dot(axis)).normalize()
      const along = v.dot(tangent)
      const pump = Math.sqrt(along*along+work*fast*.93)-Math.abs(along)
      // Let the line brake into a facade instead of pumping against it.
      const lead = Math.max(5,Math.min(14,v.length()*.16))
      if (body.clear(p.x+tangent.x*lead,p.y+v.y*.10,p.z+tangent.z*lead))
        v.addScaledVector(tangent,Math.min(pump,dt*(340+450*urgency)))
    }
    if (!rising && steer > .05) {
      // Apply the steering input in the tangent plane of the line. This
      // counters an off-axis pull while preserving the radial constraint.
      const across = heading.x*v.z-heading.z*v.x
      const limit = Math.max(0,v.dot(heading))*.18+.35
      if (Math.abs(across) > limit) {
        tangent.set(-heading.z,0,heading.x)
        tangent.addScaledVector(axis,-tangent.dot(axis))
        const delta = (clamp(across,-limit,limit)-across)/Math.max(.06,tangent.lengthSq())
        const turn = (150+fast*230)*dt
        v.addScaledVector(tangent,clamp(delta,-turn,turn)*steer)
      }
    }
    const tension = clamp((load/dt+reel)*.022,0,1)
    action.tension += (tension-action.tension)*(1-Math.exp(-dt*14))
    return true
  }
  return {reset,attach,swing,release,hoist,visible,launch,follow,cancel}
}
