import { createScene, durations, lengths, starts, song } from './sound/scene.js'

async function decode(ctx,url,seconds) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Audio unavailable ('+response.status+')')
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
  // Decoders without gapless MP3 support leave the encoder/decoder delay.
  const delay = buffer.duration-seconds>.022 ? 1105/48000 : 0
  return {buffer,delay}
}

async function load(ctx) {
  const [music,city] = await Promise.all([
    decode(ctx,new URL('../out/sound/rooftops.mp3',import.meta.url),lengths.music),
    decode(ctx,new URL('../out/sound/crossings.mp3',import.meta.url),lengths.city),
  ])
  return {music,city}
}

// Call toggle synchronously inside a user gesture. Before then there is
// no AudioContext, sound download or per-frame audio work.
export function createSound() {
  const cue = createScene()
  const playing = new Map()
  let ctx, master, stereo, bank, loading, last, generation=0
  let enabled = false, audible = false
  function stop() {
    if (!audible) return
    audible = false
    const end = ctx.currentTime+.075
    master.gain.setTargetAtTime(0,ctx.currentTime,.011)
    for (const {source} of playing.values()) source.stop(end)
    playing.clear()
    const fading = master
    setTimeout(()=>fading.disconnect(),130)
  }
  function toggle() {
    if (enabled) {
      enabled = false
      stop()
      setTimeout(()=>{ if (!enabled) ctx.suspend() },160)
      return enabled
    }
    if (!globalThis.AudioContext) return false
    ctx ??= new AudioContext({latencyHint:'interactive'})
    enabled = true
    ctx.resume().catch(() => { enabled = false; stop() })
    loading ??= load(ctx).then(data=>{
      bank = data
    }).catch(error=>{
      loading = null
      enabled = false
      ctx.suspend()
      console.warn('Could not load sound',error)
    })
    return enabled
  }

  function submit(id,name,at,rate,loop,left,right) {
    const now = ctx.currentTime
    let voice = playing.get(id)
    if (!voice) {
      const music = name==='music'
      const {buffer,delay} = music?bank.music:bank.city
      const start = starts[name]+delay
      const duration = music?song:durations[name]
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate
      const gain = ctx.createGain()
      gain.gain.value = left
      source.connect(gain)
      let other
      if (music) gain.connect(master)
      else {
        other = ctx.createGain()
        other.gain.value = right
        gain.connect(stereo,0,0)
        source.connect(other).connect(stereo,0,1)
      }
      if (loop) {
        source.loopStart = start
        source.loopEnd = start+duration
        source.loop = true
        source.start(now,start+at)
      } else {
        if (at<.05) at=0
        source.start(now,start+at)
        source.stop(now+(duration-at)/rate)
      }
      voice = {source,gain,other,left,right,rate}
      playing.set(id,voice)
    } else {
      if (Math.abs(voice.left-left)>.0004) {
        voice.gain.gain.setTargetAtTime(left,now,.016)
        voice.left = left
      }
      if (voice.other && Math.abs(voice.right-right)>.0004) {
        voice.other.gain.setTargetAtTime(right,now,.016)
        voice.right = right
      }
      if (Math.abs(voice.rate-rate)>.0002) {
        voice.source.playbackRate.setTargetAtTime(rate,now,.026)
        voice.rate = rate
      }
    }
    voice.tick = generation
  }

  function update(state) {
    if (!enabled || !bank) return
    if (state.paused || document.hidden) { stop(); return }
    const now = ctx.currentTime
    if (audible && (state.t<last || state.t-last>.55)) stop()
    if (!audible) {
      master = ctx.createGain()
      master.gain.value = 0
      master.gain.setTargetAtTime(1,now,.068)
      master.connect(ctx.destination)
      stereo = ctx.createChannelMerger(2)
      stereo.connect(master)
      audible = true
    }
    last = state.t
    generation++
    cue(state,submit)
    for (const [id,voice] of playing) {
      if (voice.tick!==generation) {
        if (voice.source.loop) voice.source.stop()
        playing.delete(id)
      }
    }
  }
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop() })
  return { toggle, update, get enabled(){return enabled} }
}
