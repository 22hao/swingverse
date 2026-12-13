import { defineConfig } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Each build mode writes its own directory under out/, so tests and
// captures never overwrite the build you are playing or deploying.
const outputs={
  production:'build',
  test:'test',
  capture:'capture',
  edge:'edge'
}

export default defineConfig(({command,mode})=>{
  if(command!=='build')throw Error('Use npm run dev or npm run preview to serve through the Worker.')
  if(!Object.hasOwn(outputs,mode))throw Error('Unknown build mode: '+mode)
  const target=outputs[mode]
  // The capture build adds a deterministic ?proof clock for replays and tests.
  const capture=target==='capture'
  if(!existsSync('out/pack.bin'))throw Error('Run npm run pack to prepare the scene.')
  if(['rooftops','crossings'].some(name=>!existsSync('out/sound/'+name+'.mp3'))){
    throw Error('Run npm run sound to prepare the audio.')
  }
  const pack=readFileSync('out/pack.bin')
  const slug=createHash('sha256').update(pack).digest('hex').slice(0,16)
  const parts=[], step=4*1024*1024
  for(let offset=0;offset<pack.length;offset+=step){
    parts.push({url:'./scene/'+slug+'-'+parts.length,offset,length:Math.min(step,pack.length-offset)})
  }
  return {
    base:'./',
    envDir:false,
    publicDir:false,
    define:{
      __SCENE_PARTS__:JSON.stringify(parts),__CAPTURE__:capture,__EDGE__:!capture,
      // Origin allowed to report play counts, e.g. https://example.com. Empty disables it.
      __PLAY_ORIGIN__:JSON.stringify(mode==='edge'?process.env.PLAY_ORIGIN||'':'')
    },
    build:{target:'es2022',outDir:'out/'+target,chunkSizeWarningLimit:6000},
    plugins:[{
      name:'scene-blocks',
      writeBundle({dir:out}){
        mkdirSync(out+'/scene',{recursive:true})
        for(const {url,offset,length} of parts){
          writeFileSync(out+'/'+url,pack.subarray(offset,offset+length))
        }
      }
    }]
  }
})
