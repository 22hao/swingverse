// "Wet Paint" — 32 bars at 80, with a second 16-bar part for flight.
// The two choruses share bass changes so that part can enter at any time.
import { rate, sin, reset, random, signal, track, rms, filter,
  place, keys, vibes, pluck, brass, bow, skin, cymbal, palms, plate } from './studio.mjs'
import { song } from '../../src/sound/scene.js'

const beat = .75
const loose = (s=.012) => s*(2*random()-1)
const at = q => .21 + beat*q
const pocket = q => at(q)+loose(.011)+[0,.046,.017,.041][Math.round(4*q)%4]

// A rising top voice threaded through the inner changes. Bass and
// right hand sit apart, letting the sevenths move by half-steps.
const changes = [
  // quarter, bass, voicing from the third up, strings
  [ 0,37,[53,56,60,63], [65,72,75]],  // Dbmaj9
  [ 4,36,[51,58,62,67], [63,70,74]],
  [ 6,36,[52,58,61,68], [64,70,73]],
  [ 8,29,[53,56,60,63,67], [65,68,72]],
  [12,39,[54,58,61,65], [66,70,73]],
  [14,32,[54,60,65,70], [66,72,77]],
  [16,37,[53,60,63,68], [65,72,75]],
  [20,34,[56,60,61,65], [68,73,77]],
  [22,39,[55,61,65,72], [67,73,77]],
  [24,32,[55,60,63,70], [67,72,75]],
  [28,31,[53,58,61,65], [65,70,73]],
  [30,36,[52,58,61,68], [64,70,73]],
  [32,29,[53,56,63,67], [65,68,72]],
  [36,34,[53,56,60,61], [65,68,73]],
  [38,39,[55,61,65,70], [67,70,73]],
  [40,36,[55,58,62,63], [67,70,74]],
  [42,29,[56,60,63,70], [68,72,75]],
  [44,34,[56,60,61,65], [68,73,77]],
  [46,39,[55,61,65,72], [67,73,77]],
  [48,32,[55,60,63,70], [67,72,75]],
  [52,31,[51,58,62,67], [63,70,74]],
  [54,36,[52,58,61,68], [64,70,73]],
  [56,29,[53,56,60,63,67],[65,68,72]],
  [58,34,[53,56,60,61], [65,68,73]],
  [60,39,[56,61,65,70], [68,73,77]],
  [62,39,[55,61,65,72], [67,73,77]],
]

function band(piano,bass,strings) {
  const dynamics = [.91,.78,.84,.64,.72,.63,.78,.69,.83,.91,.7,.75,.88,.72,.72,.69,
    .78,.67,.72,.77,.8,.7,.82,.66,.7,.66,.82,.81,.75,.72,.8,.69]
  const answers = [1.75,3.5,1.5,1.75,2.5,3.5,2.75,.75,2.5,1.75,2.25,1.75,2.75,1.5,3.25,1.75]
  for (const offset of [0,64]) {
    for (const [j,[start,base,notes,pad]] of changes.entries()) {
      const q = offset+start
      const length = (changes[j+1]?.[0]??64)-start
      const bar = Math.floor(q/4)
      const lean = j>0 && j%5===2 && offset===0 ? -.105 : 0
      const hit = (time,duration,touch,voices)=>{
        const strum = .009 + random()*.021
        for (const [i,n] of voices.entries()) {
          const when = time + i*strum + loose(.008)
          place(piano,when,keys(n,duration+loose(.05),touch+loose(.078)),1,(n-58)*.027-.11)
        }
      }
      hit(at(q)+lean+loose(.016),length*beat*(bar%3===2?.83:.68),dynamics[bar],notes)
      if (length===4 && bar!==0 && bar!==16) {
        const answer = answers[bar%16]
        hit(pocket(q+answer)+.023,Math.min(.58,beat*(4-answer)*.65),.46,notes.slice(1))
      } else if (length===2 && j%3===1 && bar>3) {
        hit(pocket(q+1.5),.18,.42,notes.slice(-2))
      }
      const fade = bar<2?.09:bar<4?.41:bar<8?.32:bar<12?.74:bar<16?1:
        bar<20?.37:bar<24?.15:bar<28?.72:bar<31?.94:.49
      for (let i=0;i<3;i++) for (const side of [-1,1]) {
        const key = pad[i]+(i===0 && bar%4<2?-12:0)
        place(strings,at(q)-.29+loose(.065),bow(key,length*beat-.06,fade+loose(.065)),1,side*(.48+random()*.32))
      }
      const strength = bar<2?.34:bar<4?.73:bar>=16 && bar<18?.77:1
      const low = (time,key,duration,touch,bend=.12)=>{
        const voice=pluck(key,duration*beat,touch*strength,true,bend)
        place(bass,pocket(q+time)+.014,voice,1)
      }
      const long = bar<3 || (bar>=16 && bar<19)
      low(0,base,length*(long?.88:bar%2?.55:.43),.98)
      if (length===4 && !long) {
        const before = bar%3===1?1.75:2.5
        low(before,base+12,.36,.65,.39)
        if (bar%3!==2) low(3,base,.42,.81)
        if ([4,6,8,12,20,24,28].includes(bar))
          low(3.5,changes[j+1][1]+1,.39,.61,.67)
      } else if (length===2 && !long && j%3!==1) {
        const next = changes[(j+1)%changes.length][1]
        low(j%2?1.5:1.75,j%2?base+7:next-1,j%2?.34:.16,j%2?.67:.5,-.45)
      }
    }
  }
}

// Quarter in the bar, pitch, duration in beats, touch, bend in semitones.
// Long rests leave a place for the train and the tail of the plate.
const guitarLine = [
  [0,.28,68,.27,.63],[0,.73,75,.96,.86,-.46],[0,1.8,72,.6,.68],[0,2.63,70,.32,.5],[0,3.13,68,.67,.61],
  [1,.71,67,.42,.49],[1,1.23,70,.56,.72,-.8],[1,2.15,73,.67,.78],[1,3.03,72,.82,.54],
  [2,.19,68,1.7,.73,-.67],[2,2.63,63,.47,.53],[2,3.33,65,.72,.59],
  [3,1.12,66,.23,.48],[3,1.53,70,.29,.62,-.45],[3,2.14,72,.85,.6],
  [5,3.45,65,.22,.42],[5,3.77,67,.18,.43],
  [6,.11,68,1.15,.64,-.9],[6,1.61,72,.29,.46],[6,2.23,70,.86,.64],[6,3.13,67,.68,.68],
  [7,.12,65,.91,.55],[7,1.03,61,.35,.45],[7,1.61,58,.48,.39],
  [8,.31,60,.22,.55],[8,.69,67,1.31,.74,-.52],[8,2.63,68,.62,.73],[8,3.51,70,.34,.64],
  [9,.13,72,1.21,.83],[9,1.47,73,.46,.58],[9,2.16,70,.62,.62,-.59],[9,3,67,.7,.52],
  [11,1.47,70,.44,.48],[11,1.99,73,.43,.57],[11,2.57,77,1.17,.61,-.7],
  [13,2.85,68,.56,.64],[13,3.47,72,.42,.51],[14,.08,75,1.5,.7,-.5],
  [14,1.78,72,.45,.51],[14,2.5,70,.28,.53],[14,3.17,65,.56,.63,-.44],
  [15,.51,68,.35,.54],[15,1.11,70,.87,.5],[15,2.19,67,1.48,.57],
  [16,.3,68,.24,.61],[16,.66,75,1.16,.73,-.54],[16,2.02,72,.48,.64],[16,2.7,70,1.26,.59],
  [17,1.26,67,.25,.53],[17,1.64,70,.32,.56],[17,2.14,73,.77,.63],[17,3.09,76,.28,.44,-.49],
  [18,.27,75,.89,.76],[18,1.55,72,.25,.51],[18,2.08,68,1.2,.66,-.6],
  [19,.34,66,.39,.61],[19,1.15,65,.86,.53],[19,2.54,60,.76,.48],
  [21,3.29,61,.31,.6],[21,3.63,65,.35,.44],
  [22,.16,67,.59,.62],[22,1.42,72,1.23,.7,-.95],[22,2.76,70,.3,.47],[22,3.21,68,.82,.58],
  [23,1.77,65,.54,.5],[23,2.41,64,1.21,.57,-.5],
  [25,2.62,70,.29,.51],[25,3.19,67,.41,.43],[26,.1,63,1.64,.56],
  [26,2.45,60,.4,.51],[26,3,63,.67,.55],[27,.15,65,.32,.48],[27,.74,68,1.41,.64,-.43],
  [29,.72,67,.51,.57],[29,1.45,70,.46,.5],[29,2.08,68,.97,.55],
  [30,.21,63,.69,.61],[30,1.16,65,.56,.59],[30,2.17,68,.46,.55],[30,2.78,70,.82,.67,-.77],
  [31,.43,65,1,.47],[31,1.61,61,.32,.49],[31,2.31,60,.58,.46],
]

const hornLine = [
  [4,.32,68,.25,.53],[4,.67,75,1.15,.82,-.81],[4,1.93,72,.57,.71],[4,2.71,70,.82,.68],
  [5,.19,68,.54,.67],[5,.91,65,.66,.58],[5,1.72,68,.32,.52],[5,2.21,67,1.2,.59,-.47],
  [9,3.77,65,.25,.45],[10,.15,67,1.36,.65,-.7],[10,1.69,70,.4,.53],[10,2.22,68,.62,.59],
  [10,3.07,63,.76,.61],[11,.17,65,1.25,.58,-.41],
  [12,.13,63,.23,.52],[12,.54,70,1.06,.7,-.78],[12,1.74,67,.51,.59],
  [12,2.62,68,.47,.6],[12,3.32,72,.62,.74,-.52],[13,.19,70,.7,.68],[13,1.1,67,.76,.58],
  [13,2.16,64,1.33,.49,-.37],
  [20,.98,63,.36,.47],[20,1.52,68,.46,.54],[20,2.13,72,1,.72,-.97],
  [20,3.31,70,.52,.49],[21,.12,65,1.28,.57],[21,1.8,68,.24,.52],[21,2.29,67,.69,.55],
  [24,.51,60,.43,.52],[24,1.21,67,1.16,.67,-.88],[24,2.62,68,.57,.58],[24,3.57,70,.43,.61],
  [25,.22,65,1.84,.62,-.48],[27,3.61,65,.41,.44],[28,.17,67,.52,.53],
  [28,.84,70,.42,.52],[28,1.33,72,1.04,.69,-.65],[28,2.62,70,.55,.53],[28,3.33,67,.59,.47],
  [29,.18,63,1.37,.49,-.7],
]

function solo(guitar,horn,bells) {
  for (const [bar,q,n,dur,touch,bend=-.12] of guitarLine) {
    const time=at(bar*4+q)+loose(.016)
    place(guitar,time,pluck(n,dur*beat,touch,false,bend),1,-.29+loose(.07))
    if (dur>.9 || (bar<4 && dur>.55))
      place(bells,time+.027,vibes(n,dur*beat,.48),1,.37)
  }
  for (const [bar,q,n,dur,touch,bend=-.22] of hornLine) {
    const time=at(bar*4+q)+loose(.012)
    place(horn,time,brass(n,dur*beat-.102,touch,bend),1,.14)
    if (dur>.9) place(bells,time-.012,vibes(n+12,.51,.34),.65,-.34)
  }
  for (const [bar,offset,n] of [[3,3,77],[7,2,73],[11,3,82],[15,3,77],[19,3,75],[23,1,77],[27,2,82],[31,1,77]]) {
    place(bells,pocket(bar*4+offset),vibes(n,1.43,.44),.61,loose(.53))
    place(bells,pocket(bar*4+offset+.5),vibes(n-5,1.28,.51),.66,loose(.49))
  }
}

const kicks = [
  [0,1.75,2.5,3.75],[0,.75,2.5],[0,1.5,2.25,2.75],[0,1.75,2.5],
  [0,1.75,2.5,3.5],[0,.75,1.75,2.5],[0,1.5,2.75],[0,.75,2.25,3.75],
]
const heat = [0,0,.08,.47,1,.94,1,.98,1,.88,.38,.49,1,1,1,.79,.17,.11,.23,.52,.89,.86,.92,.93,.78,.74,.58,.8,1,1,.94,.33]

function beatbox(drums,hats) {
  for (let b=0;b<32;b++) {
    const go=heat[b], beatAt = t=>pocket(4*b+t)
    if (!go) continue
    const pattern = go<.4?[0,2.5]:kicks[b%8]
    for (const q of pattern) {
      const level = q===0?1:q%1===.75?.71:.86
      place(drums,beatAt(q)-.012,skin('kick',1+loose(.04)),level*go)
    }
    const rim = go<.81
    for(const q of [1,3]) {
      const at=beatAt(q)+.026+loose(.009)
      const v = (q===1?.89:1)*go
      place(drums,at,skin(rim?'rim':'snare',.94+loose(.047)),v*.84,.05)
      place(drums,at+.013,skin('rim',1.05+loose(.038)),v*.38,-.21)
      if (!rim) {
        place(drums,at-.018,palms(),v*.75,.32)
        place(drums,at+.009,palms(),v*.62,-.37)
      }
      if (b%3===1 || (b+q)%4===1)
        place(drums,beatAt(q-.25)+.008,skin('snare',1.03),v*.16,.21)
    }
    if (b%4===3) {
      const fill = b===15||b===31?[3.25]:[3.25,3.5,3.75]
      for (const [i,q] of fill.entries())
        place(drums,beatAt(q),skin(i===0?'snare':'tom',1.18-i*.16),go*(.23+i*.072),-.24+i*.22)
    }
    for (let j=0;j<8;j++) {
      const open = (j===7 && b%3===2) || (j===3 && b%5===1)
      const velocity = [1,.44,.68,.51,.88,.51,.7,.45][j] + loose(.081)
      place(hats,beatAt(j*.5),cymbal(open?.34:.13+loose(.031)),velocity*go,-.31+loose(.05))
      if (j%2 && random()<.51)
        place(hats,beatAt(j*.5+.25)-.027,cymbal(.119,true),velocity*go*.72,.47)
    }
    if ([4,8,12,20,28].includes(b)) {
      place(hats,beatAt(0),cymbal(2.82,false,true),.21,.39)
      if (b!==8)
        place(hats,beatAt(0)-1.43,cymbal(1.37,false,true).reverse(),.28,-.32)
    }
  }
}

// A little breathing in the downbeats, a single drifting capstan for
// the pitched voices, a late three-sixteenths repeat into the plate.
function balance(buses,levels,room) {
  const send=track(song), dry=track(song), kit=track(song)
  const size=dry[0].length
  buses.forEach((bus,j)=>{
    const power = Math.hypot(rms(bus[0]),rms(bus[1]))/Math.SQRT2
    const gain = 10**(levels[j]/20)/power
    const dest=j<3?kit:dry
    for (const c of [0,1]) {
      const ch=bus[c]
      const ny=filter('hp',j===1?32:j<3?29:106)
      const eq=filter('lp',j===2?9250:j===0?5600:j===1?4300:7600)
      for(let i=0;i<size;i++) {
        let v=ny(eq(ch[i]))*gain
        if (j===3) {
          const lag=Math.round(526+110*sin(1.37*i/rate+.5*c))
          v+=bus[1-c][(i+size-lag)%size]*gain*.31
          v*=.95+.115*sin(4.14*i/rate+.5*c)
        }
        if (j===4 || j===6) {
          const echo=bus[1-c][(i+size-27000)%size]*gain
          v+=echo*.13
        }
        send[c][i]+=v*room[j]
        dest[c][i]+=v
      }
    }
  })
  const wet=plate(send)
  for (const c of [0,1]) {
    const channel=kit[c]
    const air=filter('hp',2468), hiss=filter('lp',7856)
    let grit=0, pump=0
    for (let i=0;i<size;i++) {
      const t=i/rate
      const delay=205+46*sin(t*24/song)+11*sin(t*120/song)+2*sin(t*691/song)
      const index=i+size-delay, whole=Math.floor(index), blend=index-whole
      const voice=(1-blend)*dry[c][whole%size]+blend*dry[c][(whole+1)%size]
      if (random()<.00045) grit=(random()-.5)**3*.34
      grit*=.78
      const paper=.0031*hiss(air(random()-.5))+grit
      pump=Math.max(Math.abs(channel[i]),pump*.99983)
      const sum=channel[i]+(.96*wet[c][i]+voice)*(1-.29*pump)+paper
      channel[i]=.89*Math.tanh(1.53*sum)
    }
  }
  return kit
}

export function score() {
  reset()
  const drums=track(song),bass=track(song),hats=track(song),piano=track(song)
  const guitar=track(song),horn=track(song),bells=track(song),strings=track(song)
  band(piano,bass,strings)
  solo(guitar,horn,bells)
  beatbox(drums,hats)
  return balance(
    [drums,bass,hats,piano,guitar,horn,bells,strings],
    [-23,-21.7,-37.2,-23.7,-30.7,-31.5,-39,-32],
    [.113,.013,.13,.24,.34,.36,.39,.44],
  )
}

// A through-composed overdub, faded up by the speed of the swing.
export function lift() {
  reset()
  const length=song/2
  const string=track(length), drum=track(length), accent=track(length)
  const arc = [
    // The upper strings reach the top of each phrase just ahead of the
    // brass or guitar. Tied notes can survive the changes underneath.
    [0,80,3.7],[3.65,79,1.9],[5.72,80,3.4],[9.3,75,2.77],
    [11.84,77,3.1],[15.14,82,2.5],[18.35,80,2.17],[20.92,77,3.12],
    [24.06,75,1.9],[26.36,82,2.4],[28.4,77,1.22],[29.79,76,2.32],
    [32,75,3.2],[35.35,77,1.79],[36.95,80,1.4],[38.22,79,3.36],
    [41.7,80,2.7],[44.48,85,1.4],[45.83,84,2.2],[47.93,82,3.5],
    [51.64,79,1.9],[53.78,80,3.16],[57.2,77,2.71],[60,73,3.87],
  ]
  for (const [q,n,d] of arc)
    place(string,at(q)-.43,bow(n,beat*d,.78),1)
  for (const [i,[q,,,[low,mid,top]]] of changes.entries()) {
    const d = (changes[i+1]?.[0]??64)-q
    for (const key of [low+12,mid,top,top+12]) {
      const g=key>80?.21:.58
      place(string,at(q)-.31+loose(.13),bow(key,d*beat-.08,g),1)
    }
    for (let j=0;j<d;j++) {
      const k=q+j, turn=k%8
      const key=[low,mid,top,mid][(j+i)%4]
      if (turn!==7) place(accent,pocket(k+.5),pluck(key,.177,.5),1)
      if (!(j%2)) place(accent,pocket(k),vibes(top,.36,.36),.24)
      if (turn===1 || turn===6) place(accent,pocket(k+.75),pluck(top,.11,.31),.71)
      if (turn%3) place(drum,pocket(k)-.045,cymbal(.15,true),.39+loose(.12))
      if (turn!==7) place(drum,pocket(k+.5)-.045,cymbal(.12,true),.51+loose(.09))
      if (!(j%2)) place(drum,pocket(k+.75),skin('tom',.86),.58+loose(.057))
      if (turn===7) {
        place(drum,pocket(k+.25),skin('tom',1.11),.36)
        place(drum,pocket(k+.75),skin('tom',.77),.43)
      }
      if (j%2) place(drum,pocket(k)+.008,skin('snare',1.09),.35+loose(.061))
    }
    if (q%16===0) place(drum,at(q),cymbal(2.8,false,true),.21)
  }
  const out=signal(length), tail=plate(string)
  for(const [part,db] of [[string,-23],[tail,-30],[drum,-27.3],[accent,-29.1]]) {
    const gain=10**(db/20)/rms(part[0])
    for(let i=0;i<out.length;i++) out[i]+=part[0][i]*gain
  }
  for(let i=0;i<out.length;i++) out[i]=.87*Math.tanh(out[i]*1.57)
  return out
}
