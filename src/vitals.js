// Anonymous load funnel and failure counts. Each page reports the stages it
// reaches and any failure as a tally: no session, browser or network ID, no
// user agent, only a coarse device class and GPU family.
import {mapName} from './map.js'
export const stages=['page','scene','world','frame','input','failed']
export const families=['apple','adreno','mali','powervr','xclipse','intel','nvidia','amd','software','other','none']
export const devices=['phone','tablet','desktop']
export const times=['5','10','20','40','80','more']
// The frame rate a page kept over its first half minute of play, in bands
// named by their lower edge (55 is 55 to 60, the game's own step rate),
// with the city it was in.
export const rates=['0','10','15','20','25','30','35','40','45','50','55']
export const cities=['manhattan','sunset']
export const rated=30
// Where Auto chose its own start (graphics.js): from the step kept in this
// browser, from a measure that started lower, or one that left the top.
export const starts=['kept','lower','top']

export function family(gl){
  if(!gl)return 'none'
  let name=''
  try{
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    name=String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER)).toLowerCase()
  }catch{/* A lost context has no name. */}
  for(const [key,test] of [['software',/swiftshader|llvmpipe|softpipe|software|basic render/],['apple',/apple/],
    ['adreno',/adreno/],['mali',/mali|immortalis/],['powervr',/powervr/],['xclipse',/xclipse/],
    ['nvidia',/nvidia|geforce|quadro|tegra/],['amd',/amd|radeon/],['intel',/intel/]])if(test.test(name))return key
  return 'other'
}

// Thirty-two bits tell two messages apart in a tally. The text that follows
// is cut to 80 printable characters, with every address reduced to a file
// name and any query or fragment removed.
export function describe(error){
  let text=String(error?.message??error??'unknown')
  text=text.replace(/\b(?:https?|blob|file|data):[^\s'")]+/g,url=>{
    try{return new URL(url).pathname.split('/').pop()||'url'}catch{return 'url'}
  }).replace(/[?#][^\s'")]*/g,'').replace(/[^\x21-\x7e]+/g,' ').trim()||'unknown'
  let hash=0x811c9dc5
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),0x01000193)
  return (hash>>>0).toString(16).padStart(8,'0')+' '+text.slice(0,80)
}

// Stages before the first frame wait in a queue, so a visit that loads
// normally costs two requests: one at the first frame, one at the first
// input. A failure goes out at once, and a page left while loading sends
// what it reached as it is hidden.
export function tally({send,allowed=()=>true,device='desktop',city=null,now=()=>performance.now()}){
  const reached=new Set(),seen=new Set()
  const urgent=new Set(['frame','input','failed'])
  let gpu='none',queue=[],pending=false
  // Drawn frames of play and the seconds they took, until the rate is sent.
  let frames=0,seconds=0,rate=cities.includes(city),start=null
  function flush(){
    pending=false
    const events=queue
    queue=[]
    if(events.length&&allowed())send({version:1,device,gpu,events})
  }
  function add(kind,detail,soon){
    // A request holds at most six events. A full queue goes out first.
    if(queue.length>=6)flush()
    queue.push([kind,detail])
    if(soon&&!pending){
      pending=true
      queueMicrotask(flush)
    }
  }
  return {
    // The GPU family is known once the renderer exists.
    gpu(gl){gpu=family(gl)},
    stage(name){
      if(reached.has(name)||!stages.includes(name))return
      reached.add(name)
      add('stage',name,urgent.has(name))
      if(name==='frame'){
        const seconds=now()/1000
        add('time',times.find(limit=>seconds<Number(limit))??'more',true)
      }
    },
    lost(){add('lost',reached.has('frame')?'play':'load',true)},
    // How Auto started, if it chose: sent with the rate, in a request of
    // its own after it, as the rate and that start together.
    started(how){if(starts.includes(how))start=how},
    // Once per drawn frame of play: the seconds since the last one. A gap
    // of a second or more is a pause or a hidden page, not a frame. After
    // `rated` seconds of play the average rate goes out once, in a request
    // of its own, so a Worker that does not know it refuses nothing else.
    played(span){
      if(!rate||!(span>0&&span<1))return
      frames++
      seconds+=span
      if(seconds<rated)return
      rate=false
      const fps=frames/seconds
      const band=rates.findLast(edge=>fps>=Number(edge))
      if(!allowed())return
      send({version:1,device,gpu,events:[['rate',city+' '+band]]})
      if(start)send({version:1,device,gpu,events:[['start',city+' '+start+' '+band]]})
    },
    error(error){
      const detail=describe(error)
      if(seen.has(detail)||seen.size>=4)return
      seen.add(detail)
      add('error',detail,true)
    },
    flush
  }
}

export function vitals(){
  const current=!!__PLAY_ORIGIN__&&location.origin===__PLAY_ORIGIN__
  const coarse=matchMedia('(pointer:coarse)').matches
  const report=tally({
    device:!coarse?'desktop':Math.min(screen.width,screen.height)<600?'phone':'tablet',city:mapName,
    allowed:()=>current&&!navigator.webdriver,
    send(data){
      fetch('/vitals',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(data),keepalive:true,credentials:'omit',referrerPolicy:'origin'})
        .catch(()=>{})
    }
  })
  addEventListener('error',e=>report.error(e.error??e.message))
  addEventListener('unhandledrejection',e=>report.error(e.reason))
  addEventListener('pagehide',report.flush)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)report.flush()})
  return report
}
