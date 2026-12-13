// Serve a build from out/ through the same Worker handler as the deployment.
// node scripts/serve.mjs [--build build|test|capture|edge] [--port 4173]
import {once} from 'node:events'
import {createServer} from 'node:http'
import {access,readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {parseArgs} from 'node:util'
import worker from '../worker/index.js'

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.woff2':'font/woff2','.woff':'font/woff','.mp3':'audio/mpeg'}

export async function serve(build,port,host='127.0.0.1'){
  const home=new URL('../out/'+build+'/',import.meta.url)
  await access(new URL('index.html',home))
  const ASSETS={
    async fetch(input){
      const {pathname}=new URL(input.url||input)
      const file=new URL(pathname==='/'?'index.html':'.'+pathname,home)
      if(!file.href.startsWith(home.href))return new Response(null,{status:404})
      try{
        const data=await readFile(file)
        const type=types[extname(file.pathname)]||'application/octet-stream'
        return new Response(data,{headers:{'Content-Type':type}})
      }catch{return new Response(null,{status:404})}
    }
  }

  const server=createServer(async(req,res)=>{
    try{
      const host=req.headers.host
      const protocol=/^(localhost|127\.0\.0\.1)(:|$)/.test(host)?'http':'https'
      const headers={}
      for(const key of ['origin','content-length'])if(req.headers[key])headers[key]=req.headers[key]
      const init={method:req.method,headers}
      if(req.method==='POST'&&headers['content-length']==='65'){
        const chunks=[]
        for await(const part of req)chunks.push(part)
        init.body=Buffer.concat(chunks)
      }
      const request=new Request(protocol+'://'+host+req.url,init)
      const result=await worker.fetch(request,{ASSETS})
      res.writeHead(result.status,Object.fromEntries(result.headers))
      res.end(req.method==='HEAD'?undefined:Buffer.from(await result.arrayBuffer()))
    }catch{
      if(!res.headersSent)res.writeHead(400)
      res.end()
    }
  })
  server.listen(port,host)
  await once(server,'listening')
  return server
}

if(import.meta.main){
  const {values:{build,port}}=parseArgs({options:{build:{type:'string',default:'build'},port:{type:'string'}}})
  const host=process.env.HOST||'127.0.0.1'
  const server=await serve(build,Number(port||process.env.PORT||4173),host)
  console.log('Serving out/'+build+' on http://'+host+':'+server.address().port+'/')
}
