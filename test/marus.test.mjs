import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {defaultTeam,validateTask,promptFor,MAX_REPLY,example} from '../web/flow.js'
import {configuration,ask,publicConfig} from '../src/providers.mjs'
import {Queue} from '../src/queue.mjs'
import {createMarus} from '../src/server.mjs'

const config=()=>configuration({OPENAI_API_KEY:'test-only-a',ANTHROPIC_API_KEY:'test-only-b',GEMINI_API_KEY:'test-only-c'})
const base=()=>({mode:'api',ratesDate:config().ratesDate,budget:config().budget,task:'Planeje o encontro.',team:[...defaultTeam],confirm:true,limit:2400,models:defaultTeam.map(id=>config().providers[id].model)})
const results=[
  {status:'completed',output:[{type:'reasoning'},{type:'message',role:'assistant',content:[{type:'output_text',text:'Plano.'}]}]},
  {stop_reason:'end_turn',content:[{type:'thinking',thinking:'privado'},{type:'text',text:'Texto.'}]},
  {candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'privado'},{text:'Revisão.'}]}}]}
]
const mock=body=>async()=>Response.json(body)
const memory=(t,send,cfg=config())=>{
  const q=new Queue(':memory:',cfg,send)
  t.after(()=>q.db.close())
  return q
}
const file=t=>{
  const dir=mkdtempSync(join(tmpdir(),'marus-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return join(dir,'jobs.sqlite')
}
test('limites de tarefa, equipes e respostas',()=>{
  validateTask('x'.repeat(6000),['google','google','google'])
  for(const task of ['',null,'   ','x'.repeat(6001)]) assert.throws(()=>validateTask(task,defaultTeam))
  for(const team of [null,['openai'],['openai','google','outro']]) assert.throws(()=>validateTask('x',team))
  for(const replies of [[' '],['x'.repeat(MAX_REPLY+1)],['a','b','c']]) assert.throws(()=>promptFor('x',replies))
})
test('o objetivo aparece nos três pedidos e só as etapas anteriores são usadas',()=>{
  const first=promptFor('conto',[]),second=promptFor('conto',['abc1']),third=promptFor('conto',['abc1','abc2'])
  for(const p of [first,second,third]) assert.match(p,/conto/)
  assert.doesNotMatch(first,/abc1/)
  assert.match(second,/abc1/)
  assert.doesNotMatch(second,/abc2/)
  assert.match(third,/abc1[\s\S]*abc2/)
})
test('aceita limites válidos e recusa configuração malformada',()=>{
  assert.equal(configuration({MARUS_OUTPUT_TOKENS:'256'}).limit,256)
  for(const n of ['255','1.1','nan','8193']) assert.throws(()=>configuration({MARUS_OUTPUT_TOKENS:n}))
  assert.throws(()=>configuration({GEMINI_MODEL:'modelo/incorreto'}))
  assert.throws(()=>configuration({GEMINI_MODEL:'test-only',ANTHROPIC_API_KEY:'test-only'}))
  assert.throws(()=>configuration({OPENAI_MODEL:'sk-curta'}))
  assert.doesNotMatch(JSON.stringify(publicConfig(config())),/test-only/)
})
test('3 adaptadores HTTP simulados entregam a saída à etapa seguinte',async t=>{
  const calls=[]
  const q=memory(t,(id,prompt,cfg,signal)=>ask(id,prompt,cfg,signal,async(url,opts)=>{
    const i=calls.length
    const body=JSON.parse(opts.body)
    assert.equal(opts.method,'POST')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.headers['Content-Type'],'application/json')
    assert.doesNotMatch(opts.body,/test-only/)
    if(i===0){
      assert.equal(url,'https://api.openai.com/v1/responses')
      assert.equal(opts.headers.Authorization,'Bearer test-only-a')
      assert.equal(body.input,prompt)
      assert.equal(body.max_output_tokens,2400)
      assert.equal(body.store,false)
    }else if(i===1){
      assert.equal(url,'https://api.anthropic.com/v1/messages')
      assert.equal(opts.headers['x-api-key'],'test-only-b')
      assert.equal(body.max_tokens,2400)
      assert.equal(body.messages[0].content,prompt)
      assert.match(prompt,/Plano\./)
    }else{
      assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/'+cfg.providers.google.model+':generateContent')
      assert.equal(opts.headers['x-goog-api-key'],'test-only-c')
      assert.equal(body.generationConfig.maxOutputTokens,2400)
      assert.equal(body.contents[0].parts[0].text,prompt)
      assert.match(prompt,/Plano\.[\s\S]*Texto\./)
    }
    calls.push(id)
    return Response.json(results[i])
  }))
  const j=q.add(base());await q.cycle()
  const saved=q.get(j.id)
  assert.deepEqual(calls,defaultTeam)
  assert.equal(saved.status,'done')
  assert.deepEqual(saved.replies,['Plano.','Texto.','Revisão.'])
  assert.doesNotMatch(JSON.stringify(saved),/test-only|privado/)
})
test('respostas incompletas, filtradas e vazias não seguem para outra IA',async()=>{
  for(const [i,id] of defaultTeam.entries()){
    for(const data of [{},[{...results[0],status:'incomplete'},{...results[1],stop_reason:'max_tokens'},{candidates:[{...results[2].candidates[0],finishReason:'SAFETY'}]}][i]]){
      await assert.rejects(ask(id,'x',config(),new AbortController().signal,mock(data)),/incompleta/)
    }
  }
})
test('erro HTTP e exceção de rede não repassam corpo nem chaves',async()=>{
  const invoke=fn=>ask('openai','x',config(),new AbortController().signal,fn)
  for(const code of [400,401,403,404,429,500]){
    await assert.rejects(invoke(async()=>new Response('informação sensível',{status:code})),err=>err.message.includes('HTTP '+code)&&!err.message.includes('sensível'))
  }
  await assert.rejects(invoke(async()=>{throw Error('test-only-a')}),err=>!err.message.includes('test-only-a'))
  const c=new AbortController();c.abort()
  await assert.rejects(ask('openai','x',config(),c.signal,async()=>{throw Error()}),/cancelada/)
})
test('requer autorização explícita, modelos válidos e chaves só para a equipe usada',t=>{
  const q=memory(t,undefined,configuration({OPENAI_API_KEY:'test-only-a'}))
  assert.throws(()=>q.add(base()),/chave/)
  const task={...base(),team:Array(3).fill('openai'),models:Array(3).fill(q.config.providers.openai.model)}
  for(const flag of [{confirm:false},{limit:500},{models:[]},{mode:'manual'},{due:-10000},{due:1e14}]){
    assert.throws(()=>q.add({...task,...flag}))
  }
  assert.equal(q.add(task).status,'pending')
})
test('a fila aguarda a hora marcada e não duplica chamadas simultâneas',async t=>{
  const calls=[]
  const q=memory(t,async id=>{calls.push(id);return 'ok'})
  const j=q.add({...base(),due:9000},1000)
  await q.cycle(8500);assert.equal(calls.length,0)
  await Promise.all([q.cycle(9000),q.cycle(9000),q.cycle(9000)])
  await q.cycle(10000)
  assert.deepEqual(calls,defaultTeam)
  assert.equal(q.get(j.id).status,'done')
})
test('falha no segundo serviço preserva a primeira resposta sem repetição',async t=>{
  let calls=0
  const q=memory(t,async()=>{if(++calls===2)throw Error('interrupção de teste');return 'plano'})
  const j=q.add(base());await q.cycle();await q.cycle()
  assert.equal(calls,2)
  assert.deepEqual(q.get(j.id).replies,['plano'])
  assert.equal(q.get(j.id).status,'error')
  assert.match(q.get(j.id).error,/Execução/)
})
test('recusa tarefas atrasadas e alteração de modelo após confirmação',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return 'ok'})
  const old=q.add(base(),0);await q.cycle(901000)
  assert.match(q.get(old.id).error,/atrasou/)
  const altered=q.add(base())
  q.config.providers.google.model='outro'
  await q.cycle()
  assert.match(q.get(altered.id).error,/alterada/)
  assert.equal(calls,0)
})
test('cancelamento durante uma requisição interrompe as próximas etapas',async t=>{
  let calls=0
  const q=memory(t,(_id,_p,_cfg,signal)=>new Promise(resolve=>{calls++;signal.addEventListener('abort',()=>resolve('resposta atrasada'))}))
  const j=q.add(base())
  const running=q.cycle()
  assert.equal(q.get(j.id).status,'running')
  assert.throws(()=>q.remove(j.id))
  q.cancel(j.id);await running
  assert.equal(q.get(j.id).status,'cancelled')
  assert.equal(calls,1)
  assert.equal(q.get(j.id).replies.length,0)
  q.remove(j.id);assert.equal(q.get(j.id),null)
})
test('a demonstração agendada ignora dados fornecidos e não usa rede',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return 'x'},configuration({}))
  const j=q.add({mode:'sample',task:'outro'})
  await q.cycle()
  assert.equal(calls,0)
  assert.equal(q.get(j.id).status,'done')
  assert.deepEqual(q.get(j.id).replies,example)
})
test('reinício preserva a fila e interrompe etapas com cobrança incerta',async t=>{
  const db=file(t)
  let q=new Queue(db,config())
  const a=q.add(base(),1000),b=q.add({...base(),due:7000},2000)
  q.save({...a,status:'running',replies:['pronto']});q.db.close()
  let calls=0
  q=new Queue(db,config(),async()=>{calls++;return 'x'})
  assert.equal(q.get(a.id).status,'error')
  assert.equal(q.get(a.id).replies[0],'pronto')
  assert.equal(q.get(b.id).status,'pending')
  await q.cycle(3000);assert.equal(calls,0)
  await q.cycle(7100);assert.equal(calls,3)
  q.db.close()
})
test('limita a fila e respeita cancelamentos antes do horário',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return 'x'})
  for(let i=0;i<20;i++)q.add(base())
  assert.throws(()=>q.add(base()),/20 fluxos/)
  for(const job of q.list())q.cancel(job.id)
  await q.cycle();assert.equal(calls,0)
})
async function serve(t){
  const q=memory(t,async()=> 'ok')
  const server=createMarus(()=>q)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port
  const raw=(path,opt)=>fetch(origin+path,opt)
  const send=(path,method='GET',data)=>raw(path,{method,body:JSON.stringify(data),headers:{Origin:origin,'Content-Type':'application/json','X-Marus':'1'}})
  return {raw,send,q,origin}
}
test('servidor só entrega os arquivos públicos esperados e omite os segredos',async t=>{
  const {raw,send}=await serve(t)
  for (const file of ['','flow.js','style.css','app.js','icons.js','mark.png','openai.png','anthropic.png','google.png','NOTICE.txt']){
    const r=await raw('/'+file)
    assert.equal(r.status,200)
    assert.equal(r.headers.get('x-content-type-options'),'nosniff')
    if(!file)assert.match(await r.text(),/data-local="yes"/)
  }
  for (const path of ['/.env','/.env.example','/src/providers.mjs','/.marus/jobs.sqlite','/.git/config'])assert.equal((await raw(path)).status,404)
  const cfg=await send('/api/config')
  assert.equal(cfg.status,200)
  assert.doesNotMatch(await cfg.text(),/test-only/)
})
test('requisições externas e dados incorretos não criam tarefas',async t=>{
  const {raw,send,q,origin}=await serve(t)
  const path='/api/jobs'
  for (const headers of [{},{'X-Marus':'1'},{origin:'https://example.org','X-Marus':'1'}]){
    const r=await raw(path,{method:'POST',headers,body:'{}'})
    assert.equal(r.status,403)
  }
  assert.equal((await raw(path,{method:'POST',headers:{origin,'X-Marus':'1'},body:'bad'})).status,400)
  assert.equal((await send(path,'POST',{task:'a'.repeat(50000)})).status,400)
  assert.equal((await send(path,'POST',{mode:'api'})).status,400)
  assert.equal(q.list().length,0)
})
test('API local cria, consulta, cancela e remove uma tarefa',async t=>{
  const {send}=await serve(t)
  const path='/api/jobs'
  const res=await send(path,'POST',base())
  assert.equal(res.status,201)
  const j=await res.json(),loc=path+'/'+j.id
  assert.equal((await (await send(path)).json())[0].id,j.id)
  assert.equal((await (await send(loc)).json()).status,'pending')
  assert.equal((await send(loc,'DELETE')).status,400)
  assert.equal((await (await send(loc+'/cancel','POST')).json()).status,'cancelled')
  assert.equal((await send(loc,'DELETE')).status,200)
  assert.equal((await send(loc)).status,404)
})
test('a base da fila é exclusiva durante uma execução do servidor',t=>{
  const db=file(t)
  const q=new Queue(db,config())
  assert.throws(()=>new Queue(db,config()),/locked/)
  q.db.close()
})
test('o aplicativo interrompe um fluxo que perdeu as credenciais',async t=>{
  let attempts=0
  const q=memory(t,async()=>{attempts++;return 'ok'})
  const j=q.add(base())
  q.config.providers.openai.key=''
  await q.cycle()
  assert.equal(q.get(j.id).status,'error')
  assert.match(q.get(j.id).error,/chave/)
  assert.equal(attempts,0)
})
test('tarefa com texto literal mantém caracteres e quebras de linha',async t=>{
  const {send,q}=await serve(t)
  const task='Café — revisão\nTexto <exemplo> & "citação"'
  const {id}=await(await send('/api/jobs','POST',{...base(),task})).json()
  await q.cycle()
  const j=await(await send('/api/jobs/'+id)).json()
  assert.equal(j.task,task)
  assert.equal(j.replies.length,3)
  assert.equal(j.status,'done')
})
