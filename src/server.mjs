import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {publicConfig} from './providers.mjs'
import {InputError} from './queue.mjs'

const files={'/':'index.html','/app.js':'app.js','/costs.js':'costs.js','/flow.js':'flow.js','/style.css':'style.css','/icons.js':'icons.js','/mark.png':'mark.png','/openai.png':'openai.png','/anthropic.png':'anthropic.png','/google.png':'google.png','/NOTICE.txt':'NOTICE.txt'}
const types={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',txt:'text/plain'}
async function readJson(req) {
  if(req.headers['content-type']?.split(';')[0]!=='application/json') throw new InputError('Use apenas JSON.')
  const chunks=[]
  let size=0
  for await(const c of req){
    size+=c.length
    if(size>48000) throw new InputError('Pedido muito longo.')
    chunks.push(c)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()) }
  catch { throw new InputError('JSON inválido.') }
}
export function createMarus(getQueue){
  return createServer(async (req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort
    const finish=(status,body,mime='application/json')=>{
      res.writeHead(status,{'Content-Type':mime+(mime==='image/png'?'':'; charset=utf-8'),
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"})
      res.end(mime==='application/json'?JSON.stringify(body):body)
    }
    try {
      const {url,method,headers}=req
      if(headers.host!==host || (headers.origin && headers.origin!=='http://'+host)) return finish(403,{error:'Origem recusada.'})
      if(method==='GET' && url==='/healthz'){
        const ready=getQueue().db.prepare('SELECT 1 AS ok').get().ok===1
        return finish(ready?200:503,{ready})
      }
      if (method==='GET' && Object.hasOwn(files,url)){
        const file=files[url]
        let content=readFileSync(new URL('../web/'+file,import.meta.url))
        if(file==='index.html') content=content.toString().replace('data-local="no"','data-local="yes"')
        return finish(200,content,types[file.split('.').at(-1)])
      }
      if(!url.startsWith('/api/')) return finish(404,{error:'Recurso não encontrado.'})
      if(headers['x-marus']!=='1' || (method!=='GET' && headers.origin!=='http://'+host)) return finish(403,{error:'Use o painel local.'})
      const queue=getQueue()
      if(method==='GET'&&url==='/api/config') return finish(200,publicConfig(queue.config))
      if(method==='GET'&&url==='/api/costs') return finish(200,queue.ledger.summary())
      if(url==='/api/jobs'){
        if(method==='GET') return finish(200,queue.list())
        if(method==='POST') return finish(201,queue.add(await readJson(req)))
      }
      const match=url.match(/^\/api\/jobs\/([a-f0-9-]{36})(\/cancel)?$/)
      if(match && queue.get(match[1])){
        const id=match[1]
        if(method==='POST' && match[2]) return finish(200,queue.cancel(id))
        if(method==='GET'&&!match[2]) return finish(200,queue.detail(id))
        if(method==='DELETE'&&!match[2]){queue.remove(id);return finish(200,{removed:true})}
      }
      return finish(404,{error:'Fluxo ou ação não encontrados.'})
    }catch(e){
      if(!res.headersSent) finish(e instanceof InputError?400:500,{error:e instanceof InputError?e.message:'Falha local. Verifique se há espaço em disco.'})
    }
  })
}
