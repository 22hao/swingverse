import {sin,mix,smooth} from './atelier.js'

// The top of the arc between two lines. The body opens out of the release,
// holds one clear shape while it is weightless, then gathers and sends the
// next hand up for the line on the way down. Each shape below is a pair of
// drawings, at the crest and on the descent, in the acrobat's own terms:
//   lean, cant, hip turn, rib fold, rib twist, chin
//   trailing leg and leading leg: lift, open, turn, knee, toe, bank
//   near arm and far arm: lift, open, cross, bend, grip, twist, wrist
const shapes=[
  // Arch. Chest to the sky, arms thrown wide, one knee driven high.
  [[[-16,7,12,-13,-15,-10],[-27,13,6,31,34,5],[63,15,14,104,10,-7],
     [-28,81,2,15,.03,16,-17],[-41,73,4,19,.05,11,-13]],
   [[9,4,7,6,-9,10],[-12,12,6,44,29,5],[48,17,13,88,14,-6],
     [-19,62,6,22,.06,14,-14],[-33,58,5,24,.08,10,-12]]],
  // Hurdle. A long split in the line of travel, opposite elbow driving.
  [[[21,-6,-13,7,-21,-4],[-47,9,5,71,31,4],[86,11,10,24,6,-5],
     [74,27,16,41,.31,14,-6],[-56,42,7,27,.22,9,-13]],
   [[30,-4,-8,9,-12,8],[-24,11,6,52,28,4],[66,14,12,57,11,-6],
     [48,34,13,36,.22,13,-9],[-42,46,6,26,.16,9,-13]]],
  // Float. Leaning back on the air, both shoes ahead, hands low and open.
  [[[-9,-5,8,14,10,-17],[49,14,7,31,17,4],[76,19,12,63,7,-6],
     [-9,64,5,13,.04,13,-19],[-26,71,3,17,.06,9,-15]],
   [[6,-3,6,12,7,2],[31,13,7,39,22,4],[58,18,12,81,10,-6],
     [-4,55,7,19,.07,12,-15],[-21,60,5,21,.09,9,-13]]],
  // Star. A cartwheel of limbs, cocked over toward the old hand.
  [[[4,23,-9,-4,13,-6],[-9,33,8,12,27,6],[21,36,12,31,19,-7],
     [38,112,3,9,.02,18,-12],[-17,96,3,12,.03,12,-15]],
   [[14,12,-5,4,8,6],[-11,21,7,36,26,5],[42,22,12,72,13,-6],
     [22,81,6,18,.05,15,-13],[-24,74,4,19,.07,10,-13]]]
]
export const hangShapes=shapes.length

// A turn about the spine keeps the limbs close to the axis. The pencil is
// upright for a twist and laid along the course for a roll.
const spinShape=[[5,9,6,7,-8,-4],[-7,5,3,13,38,3],[47,9,6,96,27,-4],
  [41,13,43,116,.52,9,4],[36,16,38,109,.47,12,6]]

export function hang({spine,pelvis,leg,arm,pitch,yaw,roll}) {
  const pose=shapes[0][0].map(row=>row.slice())
  const [torso,back,front,near,far]=pose
  const face={}

  // Wait for the release to finish its follow-through. Give way to a long
  // fall, a dive and the ground.
  function weight(beat,v,action) {
    const room=smooth(2.5,7,action.clearance??0)*smooth(.24,.5,action.touchdown??Infinity)
    return smooth(.16,.4,beat.age)*smooth(-25,-15,v.y)*room
  }

  function draw(beat,v,bank,shape) {
    const h=beat.hand
    const z=beat.variation*2-1
    const [crest,fall]=shapes[shape%shapes.length]
    // Settle into the crest a little early and keep it past the top.
    const drop=smooth(-1.5,-13,v.y)
    const breath=sin(2.3*beat.age+3*beat.variation)
    for(let r=0;r<5;r++) for(let k=0;k<pose[r].length;k++)
      pose[r][k]=mix(crest[r][k],fall[r][k],drop)
    // The next hand goes up for the line as the fall begins. The eyes
    // have already left for the far side of the street.
    const send=smooth(-3,-12,v.y)
    const lean=torso[0]+4*z+2*breath
    const cant=h*(torso[1]+3*z)-21*bank
    const base=roll(cant).multiply(pitch(lean))
    const hip=base.clone().multiply(yaw(h*torso[2]))
    const chest=base.clone().multiply(pitch(torso[3])).multiply(yaw(h*(torso[4]+16*send)+13*bank))
    const head=roll(.4*cant).multiply(pitch(.45*lean+torso[5]+9*send))
      .multiply(yaw(-h*(9+13*send)+17*bank))
    pelvis.set(-h*.03,.905+.014*breath,-.05-.03*drop)
    spine(hip,chest,head)
    back[0]+=3*breath
    front[3]-=5*breath
    leg(h,base,...back)
    leg(-h,base,...front)
    near[6]+=6*breath
    far[6]-=5*breath
    // The old hand was the near one. The far hand takes the next line.
    far[0]=mix(far[0],128+9*z,send)
    far[1]=mix(far[1],33,send)
    far[2]=mix(far[2],15,send)
    far[3]=mix(far[3],27,send)
    far[4]=mix(far[4],.16,send)
    near[0]=mix(near[0],-36,.6*send)
    near[1]=mix(near[1],48,.6*send)
    arm(h,...near)
    arm(-h,...far)
    face.aimX=.33*bank-.25*h*send
    face.aimY=mix(.3,-.12,drop)+.2*send
    face.furrow=-.12-.2*send
    face.drag=.3*h*breath
    face.jolt=mix(-.5,.4,drop)
    return face
  }

  // Draw the limbs in for the fast part of a turn and let them out again
  // into the shape that follows.
  function spin(beat,bank,level) {
    const h=beat.hand
    const [t,a,b,l,r]=spinShape
    // A roll keeps the line of the release: laid back, shoes first.
    const lean=mix(t[0],-63,level)
    const base=roll(h*t[1]-14*bank).multiply(pitch(lean))
    pelvis.set(0,.93,-.03-.06*level)
    spine(base.clone().multiply(yaw(h*t[2])),base.clone().multiply(pitch(t[3])).multiply(yaw(h*t[4])),
      roll(-9*bank).multiply(pitch(mix(t[5],-38,level))))
    leg(h,base,...a)
    leg(-h,base,mix(b[0],8,level),b[1],b[2],mix(b[3],29,level),b[4],b[5])
    // One fist leads a roll. Both elbows fold across the ribs in a twist.
    arm(h,mix(l[0],158,level),mix(l[1],12,level),mix(l[2],17,level),mix(l[3],14,level),l[4],l[5],l[6])
    arm(-h,...r)
    face.aimX=.3*bank
    face.aimY=.1
    face.furrow=-.4
    face.drag=.6*h
    face.jolt=.2
    return face
  }
  return {weight,draw,spin}
}
