import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {configuration, ask, publicConfig} from '../src/providers.mjs'
import {Queue} from '../src/queue.mjs'
import {dayUTC} from '../src/ledger.mjs'
import {createMarus} from '../src/server.mjs'
import {defaultTeam,providers} from '../web/flow.js'
import {normalizeUsage,priceUsage,parseBudget,forecast,USD,usd} from '../web/costs.js'

const model=id=>providers[id].model
const config=(extra={})=>configuration({
  OPENAI_API_KEY:'test-only-a', ANTHROPIC_API_KEY:'test-only-b', GEMINI_API_KEY:'test-only-c',...extra
})
const create=(q,task='Escreva uma missão.')=>({
  task,team:[...defaultTeam],mode:'api',confirm:true,...q.snapshot(defaultTeam)
})
function memory(t,send,options={}){
  const queue=new Queue(':memory:',config(options),send)
  t.after(()=>queue.db.close())
  return queue
}
const complete=async()=>({text:'exemplo',usage:{input:1000,output:100,cached:0}})

test('unidades de orçamento são inteiras, aceitam vírgula e zero',()=>{
  assert.equal(parseBudget('0,10'),USD/10)
  assert.equal(parseBudget('0.000001'),1000)
  assert.equal(parseBudget('0'),0)
  assert.equal(usd(null),'Sem tarifa')
  for(const value of ['-1','0.0000001','1x','NaN','1e8','10000',' '])assert.throws(()=>parseBudget(value))
})
test('preço de OpenAI desconta cache sem duplicar tokens de raciocínio',()=>{
  const u=normalizeUsage('openai',{usage:{input_tokens:1000,input_tokens_details:{cached_tokens:100},output_tokens:250,output_tokens_details:{reasoning_tokens:200}}})
  assert.deepEqual(u,{input:1000,output:250,cached:100})
  assert.equal(priceUsage('openai',model('openai'),u),900*750+100*75+250*4500)
})
test('Claude soma leituras e gravações de cache com a faixa por comprimento',()=>{
  const u=normalizeUsage('anthropic',{usage:{input_tokens:100,output_tokens:40,cache_read_input_tokens:50,cache_creation_input_tokens:200,cache_creation:{ephemeral_1h_input_tokens:70,ephemeral_5m_input_tokens:130}}})
  assert.deepEqual(u,{input:350,output:40,cached:50,short:130,long:70})
  assert.equal(priceUsage('anthropic',model('anthropic'),u),100*100+40*500+50*10+130*125+70*200)
  assert.equal(priceUsage('anthropic',model('anthropic'),{input:100000,output:1}),10000500)
  assert.equal(priceUsage('anthropic',model('anthropic'),{input:100001,output:1}),50003000)
})
test('Gemini inclui raciocínio na saída e cache dentro da entrada',()=>{
  const u=normalizeUsage('google',{usageMetadata:{promptTokenCount:500,cachedContentTokenCount:20,candidatesTokenCount:52,thoughtsTokenCount:48}})
  assert.deepEqual(u,{input:500,output:100,cached:20})
  assert.equal(priceUsage('google',model('google'),u),480*300+20*30+100*2500)
})
test('metadados inválidos e modelos sem tarifa não viram custo zero',()=>{
  assert.equal(priceUsage('google','outro',{input:10,output:20}),null)
  assert.equal(normalizeUsage('google',{}),null)
  assert.equal(normalizeUsage('openai',{usage:{input_tokens:4,output_tokens:-1}}),null)
  assert.equal(normalizeUsage('anthropic',{usage:{input_tokens:10,output_tokens:20,cache_creation_input_tokens:1,cache_creation:{ephemeral_1h_input_tokens:2}}}),null)
  assert.equal(normalizeUsage('google',{usageMetadata:{promptTokenCount:10,cachedContentTokenCount:15,candidatesTokenCount:5}}),null)
})
test('simulação reflete a equipe e aumenta com a quantidade de tokens',()=>{
  const team=defaultTeam, models=team.map(model)
  const x=forecast('abc',team,models,256),y=forecast('abc',team,models,2400)
  assert.ok(x.total<y.total)
  assert.equal(y.total,y.steps.reduce((a,b)=>a+b.cost,0))
  assert.equal(forecast('abc',team,['outro',...models.slice(1)],2400).total,null)
})
test('a fila não inicia com preço desconhecido, orçamento zerado ou confirmação obsoleta',t=>{
  const unknown=memory(t,complete,{OPENAI_MODEL:'outro'})
  assert.throws(()=>unknown.add(create(unknown)),/tarifa/)
  const zero=memory(t,complete,{MARUS_FLOW_USD:'0'})
  assert.throws(()=>zero.add(create(zero)),/orçamento/)
  const q=memory(t,complete)
  assert.throws(()=>q.add({...create(q),budget:{daily:1,perFlow:1}}),/mudou/)
  assert.throws(()=>q.add({...create(q),ratesDate:'antiga'}),/mudou/)
  assert.equal(q.list().length,0)
})
test('o servidor confere o orçamento novamente quando chega a hora',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return complete()})
  const j=q.add(create(q))
  q.config.budget.daily=0
  await q.cycle()
  assert.equal(calls,0)
  assert.match(q.get(j.id).error,/alterada/)
})
test('a reserva é substituída pelo valor calculado, sem guardar textos no extrato',async t=>{
  const q=memory(t,complete)
  const j=q.add(create(q,'texto fictício 918'))
  await q.cycle()
  const summary=q.ledger.summary()
  assert.equal(summary.spent,1000*(750+100+300)+100*(4500+500+2500))
  assert.equal(summary.held,0)
  assert.equal(q.detail(j.id).charges.length,3)
  assert.doesNotMatch(JSON.stringify(summary),/918|exemplo|test-only/)
  q.remove(j.id)
  assert.equal(q.ledger.summary().spent,summary.spent)
})
test('a reserva bloqueia a próxima etapa se a resposta consome o saldo do fluxo',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return {text:'resposta',usage:{input:30000,output:100}}},{MARUS_FLOW_USD:'0.023'})
  const j=q.add(create(q));await q.cycle()
  assert.equal(calls,1)
  assert.match(q.get(j.id).error,/Limite por fluxo/)
  assert.equal(q.get(j.id).replies.length,1)
})
test('duas tarefas concorrentes não gastam o mesmo saldo diário',async t=>{
  let calls=0
  const q=memory(t,async()=>{calls++;return complete()},{MARUS_DAILY_USD:'0.021'})
  const a=q.add(create(q),Date.now()-50)
  const b=q.add(create(q))
  await q.cycle();await q.cycle()
  assert.equal(q.get(a.id).status,'done')
  assert.equal(q.get(b.id).status,'error')
  assert.match(q.get(b.id).error,/saldo diário/)
  assert.equal(calls,3)
  assert.throws(()=>q.add(create(q)),/saldo do dia/)
  assert.equal(q.ledger.summary(dayUTC(Date.now()+86400000)).spent,0)
})
test('a queda de rede preserva a reserva após exclusão e reinício',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'marus-custos-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const path=join(folder,'dados.sqlite')
  let q=new Queue(path,config(),async()=>{throw Error('Falha de teste')})
  const j=q.add(create(q));await q.cycle()
  const held=q.ledger.summary().held
  assert.ok(held>0)
  q.remove(j.id);q.db.close()
  q=new Queue(path,config())
  assert.equal(q.ledger.summary().spent,held)
  assert.equal(q.ledger.summary().held,held)
  q.db.close()
})
test('resposta incompleta ainda registra o consumo informado',async t=>{
  const send=(id,prompt,cfg,signal)=>ask(id,prompt,cfg,signal,async()=>Response.json({
    status:'incomplete',usage:{input_tokens:500,output_tokens:10},output:[]
  }))
  const q=memory(t,send)
  const j=q.add(create(q));await q.cycle()
  assert.equal(q.get(j.id).status,'error')
  assert.equal(q.ledger.summary().spent,500*750+10*4500)
  assert.equal(q.ledger.summary().held,0)
})
test('endpoint de saúde e resumo diário não expõem a tarefa ou chave',async t=>{
  const q=memory(t,complete)
  const srv=createMarus(()=>q)
  srv.listen(0,'127.0.0.1');await once(srv,'listening')
  t.after(()=>srv.close())
  const host='http://127.0.0.1:'+srv.address().port
  assert.deepEqual(await (await fetch(host+'/healthz')).json(),{ready:true})
  assert.equal((await fetch(host+'/api/costs')).status,403)
  const req=create(q)
  q.add(req);await q.cycle()
  const response=await fetch(host+'/api/costs',{headers:{'X-Marus':'1'}})
  const body=await response.json()
  assert.equal(body.rows.length,3)
  assert.doesNotMatch(JSON.stringify(body),/missão|test-only/)
  assert.deepEqual(publicConfig(q.config).budget,req.budget)
})
