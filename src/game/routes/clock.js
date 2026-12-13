import { Vector3 } from 'three'

const style = `
.ink-route {
  --left:env(safe-area-inset-left,0px);
  --top:env(safe-area-inset-top,0px);
  --paper:#ffedcf;
  --light:#ffbd75;
  --ink:#201b34;
  position:fixed;
  inset:0;
  z-index:1;
  color:var(--paper);
  font:500 14px/1.2 Barlow,sans-serif;
  pointer-events:none;
  user-select:none;
  -webkit-user-select:none;
}
.ink-route[hidden], .ink-route [hidden] {display:none!important}
.ink-route .watch {
  position:absolute;
  top:calc(var(--top) + clamp(12px, 2.4vh, 28px));
  left:calc(var(--left) + clamp(12px, 2vw, 36px));
  white-space:nowrap;
}
.ink-route .face {
  width:164px;
  box-sizing:border-box;
  padding:8px 15px 9px 14px;
  display:grid;
  grid-template-columns:92px 37px;
  align-items:center;
  gap:1px 6px;
  background:#161328e8;
  clip-path:polygon(2% 3%,91% 0,84% 2%,100% 1%,97% 87%,98% 83%,97% 95%,52% 100%,0 95%,1% 52%,0 60%);
}
.ink-route .leg, .ink-route time {
  font:italic 800 17px/1 'Barlow Condensed',sans-serif;
  text-transform:uppercase;
}
.ink-route .leg {color:var(--light);letter-spacing:.015em}
.ink-route time {
  font-size:28px;
  font-variant-numeric:tabular-nums;
  letter-spacing:.015em;
}
.ink-route time.long {font-size:22px}
.ink-route .total {justify-self:center}
.ink-route .quill {width:33px;height:22px;justify-self:center}
.ink-route .note {
  display:table;
  margin:-3px 0 0 5px;
  padding:4px 11px 6px;
  font-size:14px;
  color:var(--ink);
  background:var(--paper);
  clip-path:polygon(1% 8%,100% 0,99% 57%,100% 45%,99% 93%,12% 100%,15% 97%,0 100%);
}
.ink-route .note:empty {display:none}
.ink-route .tip {
  --l:29px;--r:29px;--b:42px;--t:22px;
  position:absolute;
  width:56px;
  margin:-14px 0 0 -28px;
  left:clamp(calc(var(--left) + var(--l)),var(--x),calc(100% - env(safe-area-inset-right,0px) - var(--r)));
  top:clamp(calc(var(--top) + var(--t)),var(--y),calc(100% - env(safe-area-inset-bottom,0px) - var(--b)));
  text-align:center;
  filter:drop-shadow(0 1px 1px #160e23aa);
}
.ink-route .tip.thumbs {
  --edge:clamp(18px,5vw,60px);
  --base:clamp(20px,6vh,64px);
  --l:calc(var(--edge) + 138px);
  --r:calc(var(--edge) + 122px);
  --b:calc(var(--base) + 104px);
  --t:87px;
}
.ink-route .tip.by-watch {--t:142px}
@media(max-aspect-ratio:1/1),(max-width:500px) {
  .ink-route .tip.thumbs {--l:29px;--r:29px;--b:calc(var(--base) + 206px)}
}
.ink-route .tip svg {display:block;width:32px;height:28px;margin:auto}
.ink-route .tip.past svg {filter:drop-shadow(0 1px 2px #130c24)}
.ink-route .range {
  display:inline-block;
  color:var(--paper);
  font:italic 800 15px/1 'Barlow Condensed',sans-serif;
  padding:3px 7px 4px;
  background:#161328df;
  clip-path:polygon(0 8%,100% 0,96% 91%,3% 100%);
}
@media(max-height:480px),(max-width:450px){
  .ink-route .watch {transform-origin:top left;transform:scale(.9)}
}
@media(max-width:720px) {
  body:has(.ink-route:not([hidden])) .ink-controls.touch :is(.cue,output) {
    top:calc(101px + var(--top));
    left:50%;
  }
}
`

const markup = `<style>${style}</style>
  <div class="watch">
    <div class="face">
      <span class="leg"></span>
      <span class="total" aria-live="polite"></span>
      <time role="timer"></time>
      <svg class="quill" viewBox="0 0 38 24" aria-hidden="true">
        <path fill="#39d7be" d="M4 9Q13 10 16 17Q9 16 7 13L13 14Q6 12 4 9M22 17Q25 11 34 9L27 14L32 13Q26 17 22 17M12 18L16 19L12 20Z M21 19L27 18L25 20Z"/>
        <path fill="#ffbd75" d="M1 2C6 6 17 3 17 17Q14 11 10 10L14 10Q6 9 1 2M21 17C20 4 29 9 37 2L31 9L24 12L30 10Z"/>
        <path fill="#fff1d6" d="M2 3Q16 5 16 12Q13 8 2 3M22 12Q24 7 35 4Z"/>
      </svg>
    </div>
    <span class="note" role="status"></span>
  </div>
  <div class="tip" aria-hidden="true">
    <svg viewBox="0 0 32 28">
      <path fill="#201b34" d="M0 0Q17 4 32 14Q21 23 1 28L10 15Z"/>
      <path fill="#ffbe61" d="M3 3L29 14Q20 20 4 25Q8 19 15 14Z"/>
      <path fill="#fff1d2" d="M4 3L30 14L22 13Z M6 23Q15 18 17 14L22 15Z"/>
      <path fill="#47d8c7" d="M2 11L10 14L1 19L5 14Z"/>
    </svg>
    <span class="range"></span>
  </div>`

const two = n=>String(n).padStart(2,'0')
const time = n=>Math.floor(n/6000)+':'+two(Math.floor(n/100)%60)+'.'+two(n%100)
const text = (node,value)=>{ if (node.textContent!==value) node.textContent=value }

function note(run,device) {
  const {course,mark,legs,perLeg,elapsed,t,passed,best,splits}=run
  if (mark===course.length) {
    if (t-passed<3.3) return !best ? 'Loop complete' :
      splits.at(-1)<best.at(-1) ? 'Faster by '+((best.at(-1)-splits.at(-1))/100).toFixed(2)+' s' :
      'Best  '+time(best.at(-1))
    return device?.contains('keys') ? 'R  Retry  ·  T  Free roam' : 'Pause to retry or end run'
  }
  if (!elapsed) {
    if (best) return 'Best  '+time(best.at(-1))
    if (device?.contains('keys')) return 'Hold E and follow the wings'
    if (device?.contains('controller')) return 'Hold RT and follow the wings'
    return 'Follow the painted wings'
  }
  if (mark && mark%perLeg===0 && t-passed<2.4) {
    const i=splits.length-1
    const delta=splits[i]-(best?.[i]||0)
    const label=best ? (delta>0?'+':delta<0?'−':'')+(Math.abs(delta)/100).toFixed(2)+' s' : time(splits[i])
    return legs[i]+'  '+label
  }
  return ''
}

export function clock() {
  const root = document.createElement('aside')
  const controls = document.querySelector('.ink-controls')
  root.className='ink-route'
  root.setAttribute('aria-label','Time trial')
  root.innerHTML=markup
  const get = s=>root.querySelector(s)
  const leg=get('.leg'),total=get('.total'),timer=get('time'),caption=get('.note')
  const tip=get('.tip'),arrow=get('.tip svg'),range=get('.range')
  const ghost=get('.quill').cloneNode(true)
  tip.insertBefore(ghost,range)
  const local = new Vector3()
  document.body.append(root)

  // Keep the direction to a missed turn on screen, including directly
  // behind the camera. With the wings in sight the pointer disappears.
  function guide(camera,target,motor) {
    if (!target) { tip.hidden=true; return }
    const {point}=target
    const d=camera.position.distanceTo(point)
    const projection=camera.projectionMatrix.elements
    local.copy(point).applyMatrix4(camera.matrixWorldInverse)
    let x=local.x*projection[0], y=-local.y*projection[5]
    const inView=local.z<0 && Math.abs(x)<-.91*local.z && Math.abs(y)<-.88*local.z
    tip.hidden=inView && d<132 && (!motor || motor.cast(camera.position,point,.03)>d-.4)
    if (tip.hidden) return
    if (local.z>0) {
      x+=Math.sign(x||1)*local.z
      y*=.23
    }
    const scale=inView ? -local.z : Math.max(.0001,Math.hypot(x/.83,y/.69))
    const px=.5+.5*x/scale, py=.5+.5*y/scale
    tip.style.setProperty('--x',px*100+'%')
    tip.style.setProperty('--y',py*100+'%')
    tip.classList.toggle('thumbs',!!controls?.classList.contains('touch'))
    tip.classList.toggle('by-watch',px*innerWidth<246)
    tip.classList.toggle('past',inView)
    arrow.style.display=inView?'none':''
    ghost.style.display=inView?'':'none'
    if (!inView) arrow.style.transform='rotate('+Math.atan2(y,x*camera.aspect)+'rad)'
    const meters=motor ? motor.position.distanceTo(point) : d
    text(range,Math.round(meters)+' m')
  }

  function draw(camera,run) {
    root.hidden=false
    const {mark,elapsed,course,best,perLeg,legs,splits}=run
    const record=best && splits.at(-1)<best.at(-1)
    text(leg,mark===course.length ? (record?'New best':'Finish') : legs[Math.floor(mark/perLeg)])
    text(total,mark+' / '+course.length)
    timer.classList.toggle('long',elapsed>=600)
    text(timer,time(Math.round(elapsed*100)))
    text(caption,note(run,controls?.classList))
    guide(camera,course[mark],run.motor)
  }
  return {draw,hide(){root.hidden=true}}
}
