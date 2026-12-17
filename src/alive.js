// A page the browser ended. While it is in sight a page keeps a note in the
// tab's own storage: its city, the last loading stage it reached and when,
// and when it last wrote. It takes the note away as it is hidden or left,
// so a note still there when the tab opens the game again is of a page
// that ended in sight without a word: the browser ended it, as an iPhone
// does a page that holds too much (island/index.js). That page is counted
// then, once, by the page that found its note (vitals.js):
//   manhattan input 5         its city, its last stage, the seconds since
//   manhattan input 5 again   the page before it in the tab was ended too
// The note holds nothing else, and goes with the tab.
export const key='swing-alive'
// The stages a note can hold; start: a page that has reached none yet.
export const reaches=['start','page','scene','world','frame','input']
// The seconds from the stage to the last word, each band by its lower edge.
export const lasted=['0','5','10','15','20','30','60','120','300','600']
// A page in sight writes this often (ms), and a note older than recent is
// of another sitting: a tab brought back long after, not a page just ended.
export const beat=2000,recent=10*60e3

// store: the tab's storage; wall: the time of day in ms, which a page that
// follows another can compare with it.
export function life({store,city,cities,wall=Date.now}){
  const set=value=>{try{value===null?store.removeItem(key):store.setItem(key,value)}catch{/* Storage can be refused. */}}
  let died=null,before=0
  try{
    const note=JSON.parse(store.getItem(key)??'null'),t=wall()
    if(note&&cities.includes(note.city)&&reaches.includes(note.stage)&&Number.isFinite(note.at)&&Number.isFinite(note.t)&&
      note.t>=note.at&&t>=note.t&&t-note.t<=recent){
      died=note.city+' '+note.stage+' '+lasted.findLast(edge=>note.t-note.at>=Number(edge)*1000)+(note.n>0?' again':'')
      before=1
    }
  }catch{/* No note, or not one of ours. */}
  let stage='start',at=wall(),shown=true,over=!cities.includes(city)
  const write=()=>{if(shown&&!over)set(JSON.stringify({city,stage,at,t:wall(),n:before}))}
  if(over)set(null)
  else write()
  return {
    // What to count of the page before this one, or null.
    died,
    // A stage reached.
    stage(name){
      if(!reaches.includes(name)||name===stage)return
      stage=name
      at=wall()
      write()
    },
    // Still here.
    beat:write,
    // Hidden or left: no note, until it is seen again.
    hid(){
      shown=false
      set(null)
    },
    seen(){
      shown=true
      write()
    },
    // The page failed and has said so itself.
    end(){
      over=true
      set(null)
    }
  }
}
