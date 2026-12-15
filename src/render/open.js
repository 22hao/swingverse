// Opening the graphics context. A browser can hand out a context that is
// already lost. On iPads and iPhones one GPU error is enough: WebKit keeps
// a shared GPU connection per power preference, and once it has failed every
// new context on it starts lost, after a reload too, until the browser is
// closed (https://bugs.webkit.org/show_bug.cgi?id=328185). A context asked
// for with the other preference has a connection of its own. Both name the
// same GPU on a phone or tablet.
//
// So a context lost at birth is asked for again, on a fresh canvas, as a
// canvas only ever has one context: with the other preference at once, then
// with each once more after a pause, in case the browser is restarting its
// GPU process. A first context that is alive takes no extra step.
export const tries=[
  {power:'high-performance',wait:0},
  {power:'default',wait:0},
  {power:'high-performance',wait:1000},
  {power:'default',wait:2000}
]
// No try starts later than this: each one can itself hang for seconds.
export const limit=8000

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))

// Whether this canvas's context exists and is lost.
function stillborn(canvas){
  try{return !!canvas.getContext('webgl2')?.isContextLost()}catch{return false}
}

// make(canvas,power) builds the renderer and throws when it cannot.
// replace(canvas) puts a fresh canvas in its place and returns it. Resolves
// to the renderer and the number of the try that gave it. A failure that is
// not a lost context, or the last try's, is thrown as it came.
export async function openContext(canvas,make,replace,{now=()=>performance.now(),sleep=pause}={}){
  const begun=now()
  for(let i=0;;i++){
    try{return {renderer:make(canvas,tries[i].power),tried:i+1}}
    catch(error){
      const next=tries[i+1]
      if(!next||!stillborn(canvas)||now()-begun+next.wait>limit)throw error
      canvas=replace(canvas)
      if(next.wait)await sleep(next.wait)
    }
  }
}
