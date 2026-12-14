import { defineConfig } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

// How links to the game look when shared. Crawlers read only the static
// HTML and need absolute URLs, so the page head is written for one address:
// change `origin` in a fork.
const site={
  origin:'https://swing.earthtojake.com',
  title:'swing city',
  description:'Swing between towers through a painted city at sunset. Free in your browser: explore, or race the clock.',
  image:'share/card.jpg',
  imageAlt:'Rook swings on a line over a painted city at sunset, the sun low above the river and its bridge.',
  // share/icon-16.png, -32.png, -48.png and -512.jpg
  icon:'share/icon',
  color:'#18152f',
  // The X account credited on cards. Optional.
  handle:'@earthtojake',
  // A link to this page plays the game inside an X post, framed at this
  // size (the share image's shape). The main page shows a large image card.
  // Set it to null for no playable card.
  player:{path:'/x',width:1200,height:630}
}

const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const escape=text=>String(text).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')

// The tags of one page, for search results and link previews.
function head(path,version){
  const url=site.origin+path
  const image=site.origin+'/share.jpg?v='+version
  const player=path===site.player?.path&&site.player
  const tags=[
    ['name','description',site.description],
    ['property','og:type','website'],
    ['property','og:site_name',site.title],
    ['property','og:title',site.title],
    ['property','og:description',site.description],
    ['property','og:url',url],
    ['property','og:image',image],
    ['property','og:image:type','image/jpeg'],
    ['property','og:image:width',1200],
    ['property','og:image:height',630],
    ['property','og:image:alt',site.imageAlt],
    ['name','twitter:card',player?'player':'summary_large_image'],
    ...site.handle?[['name','twitter:site',site.handle],['name','twitter:creator',site.handle]]:[],
    ['name','twitter:title',site.title],
    ['name','twitter:description',site.description],
    ['name','twitter:image',image],
    ['name','twitter:image:alt',site.imageAlt],
    ...player?[
      ['name','twitter:player',url],
      ['name','twitter:player:width',player.width],
      ['name','twitter:player:height',player.height]
    ]:[]
  ]
  return [`<link rel="canonical" href="${url}">`,
    ...tags.map(([key,name,value])=>`<meta ${key}="${name}" content="${escape(value)}">`)].join('\n')
}

// The icon is Rook, rendered in the game. Each tab size has its own crop,
// tuned by hand so she still reads at 16 px; the large one serves the
// touch and app icons. favicon.ico holds PNGs, which every current browser
// reads. The icons are opaque: iOS shows black behind transparency.
async function icons(out){
  const sizes=[16,32,48]
  const images=sizes.map(size=>readFileSync(`${site.icon}-${size}.png`))
  const header=Buffer.alloc(6+16*sizes.length)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(sizes.length,4)
  let offset=header.length
  sizes.forEach((size,i)=>{
    const at=6+16*i
    header.writeUInt8(size,at)
    header.writeUInt8(size,at+1)
    header.writeUInt16LE(1,at+4)
    header.writeUInt16LE(32,at+6)
    header.writeUInt32LE(images[i].length,at+8)
    header.writeUInt32LE(offset,at+12)
    offset+=images[i].length
  })
  writeFileSync(out+'/favicon.ico',Buffer.concat([header,...images]))
  const large=readFileSync(`${site.icon}-512.jpg`)
  const draw=size=>sharp(large).resize(size,size,{kernel:'lanczos3'}).removeAlpha().png({compressionLevel:9,palette:true,quality:92,dither:.6}).toBuffer()
  writeFileSync(out+'/apple-touch-icon.png',await draw(180))
  for(const size of [192,512])writeFileSync(out+`/icon-${size}.png`,await draw(size))
  writeFileSync(out+'/manifest.webmanifest',JSON.stringify({
    name:site.title,short_name:'swing',start_url:'/',display:'standalone',
    background_color:site.color,theme_color:site.color,
    icons:[
      {src:'/icon-192.png',sizes:'192x192',type:'image/png'},
      {src:'/icon-512.png',sizes:'512x512',type:'image/png'}
    ]
  },null,2)+'\n')
}

// The playable card's page is the game page with its own head, and the game
// starts from a few lines at the end. In a frame, such as a post on X, they
// show the share image with a tap-to-play button first: the scene is several
// megabytes, so nothing else loads before the tap. Outside a frame they start
// the game at once, as a module script would. Sound stays off until asked
// for, framed or not. Pointer lock and fullscreen may be refused in a frame;
// the game then uses drag-to-look and hides its fullscreen option.
function cardPage(html,version){
  const entry=/<script type="module" crossorigin src="([^"]+)"><\/script>\s*/
  const src=html.match(entry)?.[1]
  if(!src||!html.includes(head('/',version)))throw Error('No module entry or page head in index.html')
  return html.replace(head('/',version),()=>head(site.player.path,version)).replace(entry,'').replace('</head>',`<style>
#poster{position:fixed;inset:0;z-index:20;display:grid;place-items:center;width:100%;border:0;padding:0;cursor:pointer;
  background:${site.color} url(./share.jpg?v=${version}) center/cover no-repeat}
#poster span{display:flex;align-items:center;gap:.5em;padding:.55em 1.2em .55em 1em;border-radius:2em;
  background:#ffce94;color:${site.color};font:700 clamp(16px,3.4vmin,24px)/1 system-ui,sans-serif;
  box-shadow:0 .2em 1.4em #18152f88}
#poster span::before{content:"";border-style:solid;border-width:.5em 0 .5em .8em;border-color:transparent ${site.color}}
#poster:hover span,#poster:focus-visible span{background:#ffe0a8}
</style>
</head>`).replace('</body>',`<script>
{
  const start=()=>{
    const game=document.createElement('script')
    game.type='module'
    game.src=${JSON.stringify(src)}
    document.head.append(game)
  }
  let framed=true
  try{framed=top!==self}catch{}
  if(!framed)start()
  else{
    const poster=document.createElement('button')
    poster.type='button'
    poster.id='poster'
    poster.innerHTML='<span>Tap to play</span>'
    poster.onclick=()=>{
      // A frame without its own origin cannot load the scene: play in a tab.
      if(self.origin==='null')return void open('/','_blank','noopener')
      poster.remove()
      start()
    }
    document.body.append(poster)
  }
}
</script>
</body>`)
}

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
  const slug=hash(pack).slice(0,16)
  const parts=[], step=4*1024*1024
  for(let offset=0;offset<pack.length;offset+=step){
    parts.push({url:'./scene/'+slug+'-'+parts.length,offset,length:Math.min(step,pack.length-offset)})
  }
  const card=readFileSync(site.image)
  const version=hash(card).slice(0,10)
  return {
    base:'./',
    envDir:false,
    publicDir:false,
    define:{
      __SCENE_PARTS__:JSON.stringify(parts),__CAPTURE__:capture,__EDGE__:!capture,
      // Where the game lives and what it is called, for the race's share card.
      __SITE__:JSON.stringify({origin:site.origin,title:site.title}),
      // Origin allowed to report play counts, e.g. https://example.com. Empty disables it.
      __PLAY_ORIGIN__:JSON.stringify(mode==='edge'?process.env.PLAY_ORIGIN||'':'')
    },
    build:{target:'es2022',outDir:'out/'+target,chunkSizeWarningLimit:6000},
    plugins:[{
      name:'share',
      transformIndexHtml:html=>html.replace(/<title>[^<]*<\/title>/,
        `<title>${escape(site.title)}</title>\n${head('/',version)}`),
      async writeBundle({dir:out}){
        writeFileSync(out+'/share.jpg',card)
        // Served at the player's path, e.g. x.html for /x.
        if(site.player)writeFileSync(out+site.player.path+'.html',cardPage(readFileSync(out+'/index.html','utf8'),version))
        await icons(out)
      }
    },{
      name:'scene-blocks',
      async writeBundle({dir:out}){
        mkdirSync(out+'/scene',{recursive:true})
        for(const {url,offset,length} of parts){
          writeFileSync(out+'/'+url,pack.subarray(offset,offset+length))
        }
      }
    }]
  }
})
