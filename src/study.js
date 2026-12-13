import {beat} from './game/play.js'

// Only in the offline capture target. Replay the game's fixed input clock,
// so slow readback never alters footing, swing timing, traffic or sound.
export function study(ctx,game){
  const {motor,actor,lens,state}=game
  const {renderer,camera}=ctx
  let grip=false,jump=false
  function draw(frame={}){
    const {reset,input={},steps=1,ticks,paint,night,challenge}=frame
    if(frame.width&&frame.height)ctx.resize(frame.width,frame.height)
    if(paint!=null)state.paint=!!paint
    if(night!=null)state.night=!!night
    if(challenge!=null&&!!challenge!==game.challengeOn)game.challenge()
    if(reset){
      grip=jump=false
      game.reset(frame)
    }
    const sound=[]
    const n=ticks?.length??steps
    for(let i=0;i<n;i++){
      const r=ticks?ticks[i]:input
      const move={x:0,y:0,...r,grip:!!r.grip,jump:!!r.jump,
        gripDown:r.grip&&!grip,gripUp:!r.grip&&grip,jumpDown:r.jump&&!jump}
      grip=move.grip
      jump=move.jump
      game.step(move,r)
      if(frame.sound)sound.push(game.listen())
    }
    game.render(n*beat,frame.hide??true)
    const {mode,anchor,age,hand,impact,tension,wall}=motor.action
    return {t:game.t,position:motor.position.toArray(),v:motor.velocity.toArray(),
      heading:motor.yaw,mode,anchor:anchor?.toArray(),age,hand,impact,tension,wall:wall?.toArray(),
      eye:actor.eyes.toArray(),camera:camera.position.toArray(),yaw:lens.yaw,pitch:lens.pitch,
      rise:lens.rise,arm:lens.arm,fov:camera.fov,frame:renderer.info.render.frame,
      calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,reversed:camera.reversedDepth,mark:game.listen().mark,sound}
  }
  return {draw}
}
