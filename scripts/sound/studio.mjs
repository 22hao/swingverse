// Offline instruments and a little eight-line stereo plate.
export const rate = 48000, tau = Math.PI*2
const size = 32768
const sine = Float64Array.from({length:size},(_,i)=>Math.sin(i*tau/size))
export const sin = phase => sine[(phase*size)&(size-1)]
export const hz = midi => 440*2**((midi-69)/12)
let seed
export function reset() { seed = 9182317 }
export function random() {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return (seed>>>0)/4294967296
}
const noise = () => 2*random()-1
export const clamp = x => Math.max(0,Math.min(x,1))
export const rise = x => { x=clamp(x); return x*x*(3-2*x) }
export const signal = seconds => new Float32Array(Math.round(seconds*rate))
export function track(length) { return [signal(length),signal(length)] }

export function rms(data) {
  let sum = 0
  for (let i=0; i<data.length; i++) sum+=data[i]*data[i]
  return Math.sqrt(sum/data.length)
}

// Stereo placement with a wrapped write head. Pickup notes and reverb
// tails can cross the splice point in either direction.
export function place(bus,t,data,gain,pan=0) {
  const n = bus[0].length
  let head = (Math.round(t*rate)+n)%n
  const l = gain*Math.cos((pan+1)*tau/8), r = gain*Math.sin((pan+1)*tau/8)
  for (let i=0; i<data.length; i++) {
    bus[0][head]+=l*data[i]
    bus[1][head]+=r*data[i]
    if (++head===n) head=0
  }
}

// Biquad, constant peak gain.
export function filter(mode,hz,q=.707) {
  const w = tau*hz/rate, c = Math.cos(w), a = Math.sin(w)/(2*q)
  const b = (mode==='bp'?a:(mode==='hp'?1+c:1-c)*.5)/(1+a)
  const b1 = mode==='bp'?0:(mode==='hp'?-2:2)*b
  const b2 = mode==='bp'?-b:b
  const a1 = -2*c/(1+a), a2 = (1-a)/(1+a)
  let m=0, n=0
  return x=>{
    const y=b*x+m
    m=b1*x-a1*y+n
    n=b2*x-a2*y
    return y
  }
}

export function vibrato(pitch,slide=0) {
  const f = hz(pitch+.035*noise())/rate, v = 4.86+.56*noise(), p = random()
  let phase = p
  return (t,width)=>{
    const bend = slide*Math.exp(-t*24)
    const drift = sin(v*t+p)*rise((t-.12)*4)*width + .019*sin(1.82*t+p)
    phase += f*(1+.05776*(drift+bend))
    return phase
  }
}

// A struck tine against a magnetic pickup. First and second flexural
// modes ring through a velocity-dependent, asymmetric pickup curve.
export function keys(note,length,touch) {
  const data = signal(length+.41)
  const f = hz(note+.033*noise()), heel = random()
  const hammer = filter('bp',1600+f*2,1.3)
  const tau1 = .71+f*.001, tau2 = 5+f*.008
  for (let i=0; i<data.length; i++) {
    const t = i/rate, p = f*t+.009*sin(t*2.18+heel)
    const env = rise(t*178)*rise((length+.41-t)/.41)
    const tine = sin(p+.013*(1-Math.exp(-8*t))) * Math.exp(-tau1*t)
    const bar = .18*sin(p*1.0029+.137)*Math.exp(-.55*t)
    const ring = touch*(.215*sin(p*6.265)*Math.exp(-tau2*t)+.071*sin(p*17.54)*Math.exp(-29*t))
    const tap = .37*hammer(noise())*Math.exp(-95*t)
    const x = (tine+ring)*touch
    const pickup = (x+.38*x*x-.17*x*x*x) + (bar+tap)*touch
    data[i] = env*pickup
  }
  return data
}

export function vibes(note,length,touch) {
  const data = signal(length+.72)
  const f = hz(note+.016*noise())
  const mallet = filter('bp',2600+f,1.6)
  for (let i=0; i<data.length; i++) {
    const t = i/rate, p=f*t
    const env = rise(240*t)*rise((length+.72-t)/.69)
    const bell = sin(p)*Math.exp(-1.06*t)+.35*sin(p*4.002)*Math.exp(-3.35*t)
    const click = (.42*mallet(noise())+.32*sin(p*9.96))*Math.exp(-42*t)
    data[i] = touch*(bell+click*touch)*env*(.93+.07*sin(t*4.13))
  }
  return data
}

// String modes. A fretted bass speaks slightly sharp just after the
// pluck. Its short, damped upper modes leave a soft sustained round tone.
export function pluck(note,length,touch,bass=false,bend=0) {
  const tail = bass?.135:.295
  const data = signal(length+tail)
  const phase = vibrato(note,bend), pick = .21+.053*noise()
  const count = bass?18:24
  const modes = new Float64Array(count), loss = new Float64Array(count)
  const stretch = new Float64Array(count)
  for (let n=1;n<count;n++) {
    const pickup = Math.sin(Math.PI*(bass?.24:.167)*n)
    modes[n] = pickup*Math.sin(Math.PI*pick*n)/(n**(bass?1.69:1.61))*(touch**(n*.06))
    loss[n] = Math.exp(-((bass?.94:1.23)+n*.19+n*n*(bass?.048:.024))/rate)
    stretch[n] = n*Math.sqrt(1+.000057*n*n)
  }
  const ping = filter('bp',bass?610:1850,1.7)
  const finger = filter('bp',bass?246:923,1.3)
  const cabinet = filter('lp',bass?1410:2100)
  for (let i=0; i<data.length; i++) {
    const t=i/rate
    const p=phase(t,bass?.035:.118)+(bass?.008:.023)*(1-Math.exp(-66*t))*touch
    const env = rise(t*340)*rise((length+tail-t)/tail)
    let x = 0
    for (let n=1;n<count;n++) {
      modes[n] *= loss[n]
      x += modes[n]*sin(p*stretch[n])
    }
    const pluck = (.33*ping(noise())+.41*finger(noise()))*Math.exp(-96*t)
    const fret = .11*finger(noise())*Math.exp(-Math.abs(t-length-.016)*46)
    const dry = cabinet(x+(pluck+fret)*touch)
    data[i] = touch*env*(dry+.15*dry*dry-.61*dry*dry*dry)
  }
  return data
}

// Airy, cup-muted brass. A little slide into each note, a flutter of
// breath, changing proportions of lip buzz and bell resonance.
export function brass(note,length,touch,bend) {
  const data = signal(length+.22)
  const phase = vibrato(note,bend)
  const air = filter('bp',2550,1.1), throat = filter('bp',480,1.3)
  const bore = filter('lp',1510+510*touch)
  const p0 = random()
  for (let i=0; i<data.length; i++) {
    const t=i/rate
    const scatter = air(noise())
    const p = phase(t,.166)+.004*scatter
    const env = rise(t/.075)*rise((length+.22-t)/.26)
    const pressure = (.7+.27*sin(t*.98+p0)+.095*sin(t*3.31+p0))*env
    const lip = p + .17*touch*(.61+.69*pressure)*sin(p-.19)
    const voice = bore(sin(lip)+.51*sin(2*lip-.16)+.29*sin(3*p-.22)+.16*pressure*sin(4*p-.31))
    data[i] = touch*((.88+.18*pressure)*voice*env+
      (.186*scatter+.157*throat(noise()))*rise(t/.03)*rise((length+.22-t)/.15))
  }
  return data
}

// Divisi. Equal-length parts take slightly different bows and vibratos.
export function bow(note,length,gain) {
  const data = signal(length+.65)
  const phase = vibrato(note+.085*noise())
  const body = filter('bp',840,1.3), air = filter('bp',3200,1.1)
  const dark = filter('lp',2240)
  const p0=random()
  for (let i=0; i<data.length; i++) {
    const t=i/rate,p=phase(t,.14)+.0018*noise()
    const env=rise(t/.72)*rise((length+.65-t)/.82)
    const saw=2*(p-Math.floor(p)-.5)
    const raw=.46*sin(p+.5)+.68*saw
    const out=dark(raw+.48*body(raw))+.078*air(noise())
    data[i]=gain*env*out*(.83+.14*sin(t*.44+p0)+.067*sin(t*2.05+p0))
  }
  return data
}

export function skin(kind,size=1) {
  const bass=kind==='kick', tom=kind==='tom', side=kind==='rim'
  const data=signal(bass?.52:.37)
  const f=(bass?49:tom?124:side?334:161)*size
  const ring=filter('bp',side?984:2105,1.58)
  const snap=filter('bp',side?3246:5270,1.13)
  const knock=filter('bp',bass?769:411,1.62)
  let short=0,low=0
  for(let i=0;i<data.length;i++) {
    const t=i/rate
    const p=f*t+(bass?1.64:.75)*(1-Math.exp(-59*t))+.41*(1-Math.exp(-460*t))
    const wire=ring(noise()), crack=snap(noise())
    const slap=knock(noise())*6*Math.exp(-180*t)
    const skin=sin(p)+.24*sin(p*1.598+.08)*Math.exp(-47*t)
    const body=bass ? 1.62*skin*Math.exp(-10.4*t)+.28*slap+.35*wire*Math.exp(-267*t)
      : tom ? .82*skin*Math.exp(-14*t)+slap*.51+.57*wire*Math.exp(-39*t)
      : side ? .72*skin*Math.exp(-56*t)+.39*sin(p*2.76)*Math.exp(-143*t)+wire*Math.exp(-63*t)
      : skin*Math.exp(-29*t)+.42*slap+wire*(1.17*Math.exp(-18*t)+.21*Math.exp(-59*t))
        +crack*(.31*Math.exp(-20*t)+.54*Math.exp(-104*t))
    // A faint 12-bit sampler edge on the backbeat.
    if (i%2===0) short = Math.round(Math.tanh(1.53*body)*2048)/2048
    low += .61*(short-low)
    data[i] = rise(t/.0011)*rise((data.length-i)/1920)*low
  }
  return data
}

// Palm hits close to the snare, a few milliseconds apart. The little
// low-mid reflection behind them gives the backbeat some room.
export function palms() {
  const data=signal(.28)
  const hand=filter('bp',1134,1.1), wall=filter('bp',684,1.71)
  for (const strike of [0,.009,.013,.036]) {
    const level=.31+.22*random()
    for(let i=Math.round(rate*strike);i<data.length;i++) {
      const t=i/rate-strike
      data[i] += level*(hand(noise())*Math.exp(-68*t)+wall(noise())*Math.exp(-24*t))
    }
  }
  return data
}

export function cymbal(length,shake=false,ride=false) {
  const data=signal(length)
  const width=.96+.1*random()
  const hiss=filter('hp',(shake?5900:3600)*width)
  const sand=filter('bp',(shake?9700:6840)*width,1.11)
  const ring=filter('bp',3470*width,3.33)
  for(let i=0;i<data.length;i++) {
    const t=i/rate, a=t/length
    const env=rise(a/(shake?.31:.019))*rise((1-a)*3)
    const s=t*width
    const metal=sin(6793*s+sin(s*3351)*.7)+sin(4312*s)+sin(10176*s+.32*sin(2100*s))
    const x=noise()
    const hat=hiss(x)*.67+sand(x)*.71+(shake?0:.46*ring(x))
    data[i]=env*(hat*(shake?Math.exp(-a*1.84):Math.exp(-a*4.55))+
      (shake?0:metal*(ride?.145:.082)*Math.exp(-a*6)))
  }
  return data
}

export function plate(send) {
  const n = send[0].length
  const output = track(n/rate)
  const size = [1613,1867,2099,2357,2549,2927,3217,3433]
  const lines = size.map(x=>new Float32Array(x))
  const heads=new Int32Array(8), v=new Float64Array(8), lp=new Float64Array(8)
  const dark = [filter('hp',195),filter('hp',195)]
  // Pre-roll from the end for a seamless decaying tail.
  for(let i=-3*rate; i<n; i++) {
    const pos=(i+2*n-1307)%n
    const l=dark[0](send[0][pos]), r=dark[1](send[1][pos])
    for(let j=0;j<8;j++) v[j]=lines[j][heads[j]]
    if (i>=0) {
      output[0][i]=.35*(v[0]+v[2]-v[5]+v[7])
      output[1][i]=.35*(v[1]-v[3]+v[4]+v[6])
    }
    for(let h=1;h<8;h*=2) for(let j=0;j<8;j+=2*h) for(let k=j;k<j+h;k++) {
      const a=v[k], b=v[k+h]
      v[k]=a+b; v[k+h]=a-b
    }
    for(let j=0;j<8;j++) {
      lp[j]+=.42*(v[j]-lp[j])
      const input=(j%2?l:r)*(j>3?-1:1)
      lines[j][heads[j]]=input+.287*lp[j]
      if (++heads[j]===size[j]) heads[j]=0
    }
  }
  return output
}
